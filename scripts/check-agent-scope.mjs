#!/usr/bin/env node
/**
 * Class 4 PR diff guard: infra paths change only with Adrian's approval, already on main.
 * Fails with stable prefix AGENT_SCOPE_VIOLATION (grep-friendly).
 *
 * This script cannot protect itself. A change to it, or to how it is run, needs its own review.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Adrian's approvals. Only the copy on origin/main counts. The .md file beside it explains them. */
export const APPROVALS_FILE = "docs/agent-scope-infra-approved.json";

const MAIN_REF = "refs/remotes/origin/main";

const FORBIDDEN_PREFIXES = ["supabase/migrations/", "drizzle/", ".github/workflows/"];

const LOCKFILE_NAMES = new Set([
  "bun.lock",
  "bun.lockb",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
]);

class BaseUnresolvedError extends Error {}

function runGit(args, cwd) {
  // execFileSync: file names never reach a shell. No prompt: a fetch must fail, not wait.
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
}

/** Update origin/main, with full history. Returns false when origin cannot be reached. */
function fetchMain(cwd) {
  try {
    const shallow = runGit(["rev-parse", "--is-shallow-repository"], cwd).trim() === "true";
    const depth = shallow ? ["--unshallow"] : [];
    runGit(["fetch", "--quiet", "--no-tags", ...depth, "origin", `+refs/heads/main:${MAIN_REF}`], cwd);
    return true;
  } catch {
    return false;
  }
}

/** The commit origin/main points at and where this branch left it, or null. */
function findBase(cwd) {
  try {
    // show-ref --verify takes only the full name. rev-parse would also accept a local branch or
    // tag called origin/main, which could hide the whole change.
    const main = runGit(["show-ref", "--verify", "--hash", MAIN_REF], cwd).trim();
    return { main, mergeBase: runGit(["merge-base", "HEAD", main], cwd).trim() };
  } catch {
    return null;
  }
}

function resolveBase(cwd) {
  let base = findBase(cwd);
  // The default checkout in GitHub Actions has neither main nor its history.
  if (!base && process.env.GITHUB_ACTIONS === "true" && fetchMain(cwd)) base = findBase(cwd);
  if (!base) {
    throw new BaseUnresolvedError(
      `AGENT_SCOPE_BASE_UNRESOLVED: cannot compare with ${MAIN_REF}. Run git fetch origin main (with --unshallow in a shallow clone).`,
    );
  }
  return base;
}

function changedFilesSince(mergeBase, cwd) {
  // -z: NUL-delimited, so git reports every name exactly.
  // --no-renames: a move shows as delete + add, so a protected source path is still seen.
  return runGit(["diff-tree", "-r", "--name-only", "-z", "--no-renames", mergeBase, "HEAD"], cwd)
    .split("\0")
    .filter(Boolean);
}

/**
 * The last commit on main that touched the file, or "new". It is part of the scope, so an approval
 * covers one change and is spent when that change lands, even if the file is later removed.
 */
function versionOnMain(file, main, cwd) {
  const args = ["--literal-pathspecs", "rev-list", "-1", main, "--", file];
  return runGit(args, cwd).trim().slice(0, 12) || "new";
}

function isPastDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  // The round trip rejects 2026-02-31. One day of slack covers Swedish time being ahead of UTC.
  return (
    !Number.isNaN(time) &&
    new Date(time).toISOString().startsWith(value) &&
    time <= Date.now() + 24 * 60 * 60 * 1000
  );
}

function isComplete(entry) {
  const hasLink = typeof entry?.link === "string" && /^https:\/\/\S+\.\S+$/.test(entry.link);
  const hasQuote = typeof entry?.quote === "string" && entry.quote.trim().length >= 10;
  return (
    entry?.approvedBy === "Adrian" &&
    isPastDate(entry.date) &&
    (hasLink || hasQuote) &&
    Array.isArray(entry.scopes) &&
    entry.scopes.every((scope) => typeof scope === "string")
  );
}

/** Scopes in the complete entries of the approval file. Text that is not a JSON list has none. */
export function approvedScopes(text) {
  let entries;
  try {
    entries = JSON.parse(text);
  } catch {
    return new Set();
  }
  if (!Array.isArray(entries)) return new Set();
  return new Set(entries.filter(isComplete).flatMap((entry) => entry.scopes));
}

function approvedScopesAt(commit, cwd) {
  try {
    return approvedScopes(runGit(["show", `${commit}:${APPROVALS_FILE}`], cwd));
  } catch {
    return new Set();
  }
}

/** Splits a git path into its folder and name. A backslash is part of the name in git, but it is
 *  a folder on Windows, so it separates here too and both readings stay protected. */
function splitPath(file) {
  const name = file.split(/[\\/]/).at(-1);
  return { dir: file.slice(0, file.length - name.length), name };
}

export function forbiddenReasonForPath(file, { manifestDirs = new Set(), dependabot = false } = {}) {
  const slashed = file.replaceAll("\\", "/");
  for (const prefix of FORBIDDEN_PREFIXES) {
    if (slashed === prefix.slice(0, -1) || slashed.startsWith(prefix)) {
      return `forbidden path (${prefix}*)`;
    }
  }
  const { dir, name } = splitPath(file);
  // A lockfile that moves with its package.json is a normal dependency change.
  if (LOCKFILE_NAMES.has(name) && !dependabot && !manifestDirs.has(dir)) {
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

function collectMajorBumps(changedFiles, mergeBase, cwd) {
  if (!changedFiles.includes("package.json")) return [];
  const afterPath = join(cwd, "package.json");
  if (!existsSync(afterPath)) return [];
  let before;
  try {
    before = JSON.parse(runGit(["show", `${mergeBase}:package.json`], cwd));
  } catch {
    return [];
  }
  return findMajorDependencyBumps(before, JSON.parse(readFileSync(afterPath, "utf8")));
}

/** Changes that need approval, each with the exact scope to approve. */
export function evaluateScope({
  changedFiles,
  majorBumps = [],
  dependabot = false,
  versionOf = () => "new",
}) {
  const manifestDirs = new Set(
    changedFiles.map(splitPath).filter(({ name }) => name === "package.json").map(({ dir }) => dir),
  );
  const violations = [];
  for (const file of changedFiles) {
    const reason = forbiddenReasonForPath(file, { manifestDirs, dependabot });
    if (reason) violations.push({ file, reason, scope: `${file}@${versionOf(file)}` });
  }
  for (const bump of dependabot ? [] : majorBumps) {
    violations.push({
      file: "package.json",
      reason: "major dependency bump",
      scope: `package.json ${bump.section} ${bump.name} ${bump.from} -> ${bump.to}`,
    });
  }
  return violations;
}

/**
 * Dependabot may change lockfiles and majors. Only the pull request author in the GitHub event
 * counts: anyone can set GITHUB_ACTOR or push a `dependabot/...` branch.
 */
function isDependabotPullRequest() {
  const path = process.env.GITHUB_EVENT_PATH;
  if (!path || !existsSync(path)) return false;
  try {
    const event = JSON.parse(readFileSync(path, "utf8"));
    return event?.pull_request?.user?.login === "dependabot[bot]";
  } catch {
    return false;
  }
}

function changesNeedingApproval(cwd) {
  const { main, mergeBase } = resolveBase(cwd);
  const changedFiles = changedFilesSince(mergeBase, cwd);
  const violations = evaluateScope({
    changedFiles,
    majorBumps: collectMajorBumps(changedFiles, mergeBase, cwd),
    dependabot: isDependabotPullRequest(),
    versionOf: (file) => versionOnMain(file, main, cwd),
  });
  return { main, changedFiles, violations };
}

function checkAgentScope(cwd = repoRoot) {
  // No git metadata (for example a hosted builder export): nothing to compare.
  if (!existsSync(join(cwd, ".git"))) return { violations: [] };

  const stored = changesNeedingApproval(cwd);
  // An ordinary change stops here, so it needs no network.
  if (stored.violations.length === 0) return stored;

  if (!fetchMain(cwd)) {
    return {
      ...stored,
      note: "Main could not be fetched from origin, so no approval was accepted. It may have been withdrawn.",
    };
  }
  const { main, changedFiles, violations } = changesNeedingApproval(cwd);
  if (changedFiles.includes(APPROVALS_FILE)) {
    return { violations, note: `This branch edits ${APPROVALS_FILE}, so no approval in it counts here.` };
  }
  const approved = approvedScopesAt(main, cwd);
  return { violations: violations.filter(({ scope }) => !approved.has(scope)) };
}

function main() {
  let result;
  try {
    result = checkAgentScope();
  } catch (err) {
    if (!(err instanceof BaseUnresolvedError)) throw err;
    console.error(err.message);
    process.exit(2);
  }
  if (result.violations.length === 0) {
    console.log("check-agent-scope: ok");
    return;
  }

  console.error("AGENT_SCOPE_VIOLATION: this branch changes infrastructure without an approval on main.\n");
  for (const { file, reason, scope } of result.violations) {
    console.error(`  ${file}: ${reason}\n    scope to approve: ${JSON.stringify(scope)}`);
  }
  if (result.note) console.error(`\n${result.note}`);
  console.error(
    `\nOnly Adrian can approve this. The approval must already be in ${APPROVALS_FILE} on main.\nSee docs/agent-scope-infra-approved.md.\n`,
  );
  process.exit(1);
}

// realpath: started through a linked folder, the check must still run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) main();
