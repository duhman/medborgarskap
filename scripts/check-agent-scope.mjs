#!/usr/bin/env node
/**
 * Class 4 PR diff guard: infra paths change only with Adrian's approval, already on main.
 * Fails with stable prefix AGENT_SCOPE_VIOLATION (grep-friendly).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, basename, normalize } from "node:path";
import { fileURLToPath } from "node:url";

export const ERROR = "AGENT_SCOPE_VIOLATION";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const FORBIDDEN_PREFIXES = [
  "supabase/migrations/",
  "drizzle/",
  ".github/workflows/",
];

const LOCKFILE_NAMES = new Set([
  "bun.lock",
  "bun.lockb",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
]);

export const SHALLOW_ERROR = "AGENT_SCOPE_BASE_UNRESOLVED";

/** Where approvals are recorded. Only the copy on MAIN_REF counts, never the branch's own. */
export const INFRA_DOC = "docs/agent-scope-infra-approved.md";

/**
 * Fixed on purpose. A ref, label or environment variable that a branch can choose would let the
 * branch approve itself.
 */
const MAIN_REF = "refs/remotes/origin/main";

function readGithubEvent() {
  const path = process.env.GITHUB_EVENT_PATH;
  if (!path || !existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

export const DEPENDABOT_LOGIN = "dependabot[bot]";

/**
 * Dependabot PRs legitimately bump manifests, lockfiles and majors.
 * Identity is the PR author login (from the GitHub API or event payload), falling back to
 * GITHUB_ACTOR when there is no PR author. Branch names are never trusted: anyone can push
 * a `dependabot/...` branch.
 */
export function isDependabot({ author = "", actor = "" } = {}) {
  if (author) return author === DEPENDABOT_LOGIN;
  return actor === DEPENDABOT_LOGIN;
}

/**
 * Read the PR's author from the GitHub API. Falls back to the event payload (with a warning)
 * when the API is unreachable. PR labels are not read: anyone who can push can add one.
 */
export async function resolvePullRequestContext({
  env = process.env,
  event = readGithubEvent(),
  fetchImpl = globalThis.fetch,
} = {}) {
  const pr = event?.pull_request;
  const payload = {
    author: pr?.user?.login ?? "",
    actor: env.GITHUB_ACTOR ?? "",
    source: pr ? "event" : "none",
  };
  const repo = env.GITHUB_REPOSITORY;
  if (!pr?.number || !repo || typeof fetchImpl !== "function") return payload;
  const api = (env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  // AbortController + timer rather than AbortSignal.timeout(): test DOM environments (jsdom) lack it.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetchImpl(`${api}/repos/${repo}/pulls/${pr.number}`, {
      headers,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const fresh = await res.json();
    return {
      author: fresh.user?.login ?? payload.author,
      actor: payload.actor,
      source: "api",
    };
  } catch (err) {
    console.warn(
      `check-agent-scope: could not read PR #${pr.number} from the GitHub API (${err?.message ?? err}); using the event payload`,
    );
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

/** The one value of a `- Name: value` line, or null when it is missing or repeated. */
function field(section, name) {
  const values = [...section.matchAll(new RegExp(`^[-*] ${name}:[ \\t]*(.+)$`, "gm"))];
  return values.length === 1 ? values[0][1].trim() : null;
}

function isPastDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return false;
  const time = Date.parse(value);
  // The round trip rejects 2026-02-31. One day of slack covers Swedish time being ahead of UTC.
  return (
    !Number.isNaN(time) &&
    new Date(time).toISOString().startsWith(value) &&
    time <= Date.now() + 24 * 60 * 60 * 1000
  );
}

/**
 * Read complete approvals. Each `## ` section is one approval and needs all four fields:
 * `Approved by: Adrian`, `Date`, `Source` (a link, or Adrian's words in quotes) and `Scope`.
 * Anything else in the file, including older prose records, approves nothing.
 */
export function parseApprovals(markdown) {
  const text = markdown.replace(/<!--[\s\S]*?-->/g, "").replace(/^```[\s\S]*?^```/gm, "");
  return text
    .split(/^## /m)
    .slice(1)
    .flatMap((section) => {
      const date = field(section, "Date");
      const source = field(section, "Source") ?? "";
      const scopes = [...section.matchAll(/^[-*] Scope:[ \t]*`([^`]+)`[ \t]*$/gm)].map((m) => m[1]);
      const complete =
        field(section, "Approved by") === "Adrian" &&
        isPastDate(date) &&
        /https:\/\/\S+\.\S+|["\u201c][^"\u201c\u201d]{10,}["\u201d]/.test(source) &&
        scopes.length > 0;
      return complete ? [{ date, source, scopes }] : [];
    });
}

/** Scopes approved in main's copy of the file. No main, or no file there, means no approvals. */
export function approvedScopesOnMain(cwd = repoRoot) {
  let markdown;
  try {
    markdown = runGit(["show", `${MAIN_REF}:${INFRA_DOC}`], cwd);
  } catch {
    return new Set();
  }
  return new Set(parseApprovals(markdown).flatMap((approval) => approval.scopes));
}

/**
 * The file's version on main, or "new". It is part of the scope, so an approval covers one change
 * to an existing file and is spent when that change lands.
 */
function versionOnMain(file, cwd) {
  try {
    return runGit(["rev-parse", "--verify", "--quiet", `${MAIN_REF}:${file}`], cwd).slice(0, 12);
  } catch {
    return "new";
  }
}

function normalizeRepoPath(file) {
  return normalize(file).replace(/\\/g, "/").replace(/^\.\//, "");
}

export function forbiddenReasonForPath(file, { manifestChanged = false, dependabot = false } = {}) {
  const p = normalizeRepoPath(file);
  for (const prefix of FORBIDDEN_PREFIXES) {
    if (p === prefix.slice(0, -1) || p.startsWith(prefix)) {
      return `forbidden path (${prefix}*)`;
    }
  }
  const base = basename(p);
  if (LOCKFILE_NAMES.has(base)) {
    // A lockfile that moves with its package.json is a normal dependency change.
    const dir = p.slice(0, p.length - base.length);
    if (dependabot || manifestChanged === true || (manifestChanged instanceof Set && manifestChanged.has(dir))) {
      return null;
    }
    return "lockfile change without package.json change";
  }
  return null;
}

function parseSemver(version) {
  const cleaned = String(version).trim().replace(/^[\^~>=<]+/, "");
  const m = cleaned.match(/^(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?/);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]) || 0, patch: Number(m[3]) || 0 };
}

function depSections(pkg) {
  const sections = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
  const out = [];
  for (const key of sections) {
    const block = pkg[key];
    if (block && typeof block === "object") {
      for (const [name, range] of Object.entries(block)) {
        out.push({ name, range: String(range), section: key });
      }
    }
  }
  return out;
}

export function findMajorDependencyBumps(beforePkg, afterPkg) {
  const before = depSections(beforePkg);
  const after = depSections(afterPkg);
  const beforeMap = new Map(before.map((d) => [`${d.section}:${d.name}`, d]));
  const bumps = [];
  for (const next of after) {
    const prev = beforeMap.get(`${next.section}:${next.name}`);
    if (!prev) continue;
    const oldV = parseSemver(prev.range);
    const newV = parseSemver(next.range);
    if (!oldV || !newV) continue;
    if (newV.major > oldV.major) {
      bumps.push({
        name: next.name,
        section: next.section,
        from: prev.range,
        to: next.range,
      });
    }
  }
  return bumps;
}

function manifestDirs(changedFiles) {
  const dirs = new Set();
  for (const file of changedFiles) {
    const p = normalizeRepoPath(file);
    if (basename(p) === "package.json") dirs.add(p.slice(0, p.length - "package.json".length));
  }
  return dirs;
}

/** Infra changes that `approvedScopes` does not cover, each with the exact scope to approve. */
export function evaluateScope({
  changedFiles,
  majorBumps = [],
  dependabot = false,
  approvedScopes = new Set(),
  versionOf = () => "new",
}) {
  const violations = [];
  const manifestChanged = manifestDirs(changedFiles);
  for (const file of changedFiles) {
    const reason = forbiddenReasonForPath(file, { manifestChanged, dependabot });
    if (reason) {
      const path = normalizeRepoPath(file);
      violations.push({ file, reason, scope: `${path}@${versionOf(path)}` });
    }
  }
  for (const bump of dependabot ? [] : majorBumps) {
    violations.push({
      file: "package.json",
      reason: `major dependency bump (${bump.section} ${bump.name}: ${bump.from} → ${bump.to})`,
      scope: `package.json ${bump.section} ${bump.name} ${bump.from} -> ${bump.to}`,
    });
  }
  return violations.filter((violation) => !approvedScopes.has(violation.scope));
}

function runGit(args, cwd = repoRoot) {
  // execFileSync: refs and file names never reach a shell.
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

export class BaseUnresolvedError extends Error {}

function isShallow(cwd) {
  try {
    return runGit(["rev-parse", "--is-shallow-repository"], cwd) === "true";
  } catch {
    return false;
  }
}

function tryMergeBase(baseRef, cwd) {
  for (const ref of [`origin/${baseRef}`, baseRef]) {
    try {
      return runGit(["merge-base", "HEAD", ref], cwd);
    } catch {
      // try next candidate
    }
  }
  return null;
}

/**
 * Resolve the PR merge base. In GitHub Actions the default checkout is shallow
 * (fetch-depth 1), so fetch the base branch with full history first. Never fall
 * back to "no diff": an unresolved base throws BaseUnresolvedError.
 */
export function resolveMergeBase({ baseRef = "main", cwd = repoRoot } = {}) {
  let mergeBase = tryMergeBase(baseRef, cwd);
  if (!mergeBase && process.env.GITHUB_ACTIONS === "true") {
    const refspec = `+refs/heads/${baseRef}:refs/remotes/origin/${baseRef}`;
    try {
      const unshallow = isShallow(cwd) ? ["--unshallow"] : [];
      runGit(["fetch", "--no-tags", "--quiet", ...unshallow, "origin", refspec], cwd);
    } catch {
      // reported below
    }
    mergeBase = tryMergeBase(baseRef, cwd);
  }
  if (!mergeBase) {
    const hint = isShallow(cwd)
      ? "shallow checkout; use actions/checkout fetch-depth: 0 or git fetch --unshallow origin"
      : `base origin/${baseRef} not found; run git fetch origin ${baseRef}`;
    throw new BaseUnresolvedError(`${SHALLOW_ERROR}: cannot compute PR diff (${hint}).`);
  }
  return mergeBase;
}

function hasGit(cwd) {
  try {
    runGit(["rev-parse", "--git-dir"], cwd);
    return true;
  } catch {
    return false;
  }
}

function diffNames(mergeBase, cwd) {
  // -z: NUL-delimited so unusual file names cannot split or merge entries.
  // --no-renames: a move shows as delete + add, so a protected source path is still seen.
  const out = execFileSync(
    "git",
    ["diff", "--name-only", "-z", "--no-renames", `${mergeBase}...HEAD`],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  return out.split("\0").filter(Boolean);
}

export function listChangedFiles({ baseRef = "main", cwd = repoRoot } = {}) {
  // No git metadata (for example a hosted builder export): nothing to diff.
  if (!hasGit(cwd)) return [];
  return diffNames(resolveMergeBase({ baseRef, cwd }), cwd);
}

function readPackageJsonAtRef(ref, cwd) {
  try {
    const raw = runGit(["show", `${ref}:package.json`], cwd);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function collectMajorBumps(changedFiles, { baseRef = "main", cwd = repoRoot } = {}) {
  if (!changedFiles.includes("package.json")) return [];
  const before = readPackageJsonAtRef(resolveMergeBase({ baseRef, cwd }), cwd);
  const afterPath = join(cwd, "package.json");
  if (!before || !existsSync(afterPath)) return [];
  const after = JSON.parse(readFileSync(afterPath, "utf8"));
  return findMajorDependencyBumps(before, after);
}

export function checkAgentScope(options = {}) {
  // Always main: a base branch taken from the environment could hide the change from the diff.
  const baseRef = options.baseRef ?? "main";
  const cwd = options.cwd ?? repoRoot;
  const changedFiles = options.changedFiles ?? listChangedFiles({ baseRef, cwd });
  const pr = options.pullRequest ?? { author: "", actor: process.env.GITHUB_ACTOR ?? "" };
  const majorBumps =
    options.majorBumps ??
    collectMajorBumps(changedFiles, { baseRef, cwd });

  const dependabot = options.dependabot ?? isDependabot(pr);

  // A branch that edits the approvals cannot use any of them, even one main already has.
  const approvedScopes = changedFiles.includes(INFRA_DOC) ? new Set() : approvedScopesOnMain(cwd);

  return evaluateScope({
    changedFiles,
    majorBumps,
    dependabot,
    approvedScopes,
    versionOf: (file) => versionOnMain(file, cwd),
  });
}

function formatViolation(v) {
  return `  ${v.file}: ${v.reason}\n    needs: - Scope: \`${v.scope}\``;
}

async function main() {
  const pullRequest = await resolvePullRequestContext();
  let violations;
  try {
    violations = checkAgentScope({ pullRequest });
  } catch (err) {
    if (err instanceof BaseUnresolvedError) {
      console.error(err.message);
      process.exit(2);
    }
    throw err;
  }
  if (violations.length === 0) {
    console.log("check-agent-scope: ok");
    return;
  }

  console.error(`${ERROR}: this branch changes infrastructure without an approval on main.\n`);
  for (const v of violations) {
    console.error(formatViolation(v));
  }
  console.error(
    `\nOnly Adrian can approve this. The approval must already be in ${INFRA_DOC} on origin/main,`,
  );
  console.error("with the scope shown above. The file explains the format. A branch that edits that");
  console.error("file cannot use it. If the approval has just been merged, run git fetch origin main.\n");
  process.exit(1);
}

const isMain =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
