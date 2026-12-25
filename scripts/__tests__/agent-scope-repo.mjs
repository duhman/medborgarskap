/**
 * Real git repositories for the agent scope guard tests. Each case starts git and node many times,
 * so the cases are spread over several check-agent-scope*.test.mjs files that Vitest runs side by side.
 */
import { expect } from "vitest";
import { APPROVALS_FILE } from "../check-agent-scope.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const CHECKER = join(dirname(fileURLToPath(import.meta.url)), "..", "check-agent-scope.mjs");
export const WORKFLOW = ".github/workflows/ci.yml";
export const MIGRATION = "supabase/migrations/20260101_x.sql";
export const MANIFEST = JSON.stringify({ dependencies: { zod: "^3.0.0" } });
export const DEPENDABOT = "dependabot[bot]";
/** Each case runs many git commands, which is slow on a busy machine. */
export const SLOW = 60_000;

export const entry = (fields = {}) => ({
  approvedBy: "Adrian",
  date: "2026-01-02",
  link: "https://example.com/adrian-said-yes",
  scopes: [`${MIGRATION}@new`],
  ...fields,
});
export const approvalFile = (text) => ({ [APPROVALS_FILE]: text });
export const approvals = (...entries) => approvalFile(JSON.stringify(entries, null, 2));
export const approve = (...scopes) => approvals(entry({ scopes }));

// The caller's own CI and git settings must not leak into the cases.
export const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^(GITHUB_|GIT_|AGENT_SCOPE_)/.test(name)),
);

export function git(cwd, ...args) {
  return execFileSync(
    "git",
    ["-c", "user.name=Adrian", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args],
    { cwd, encoding: "utf8", env: cleanEnv, stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
}

function commitFiles(cwd, files) {
  for (const [file, text] of Object.entries(files)) {
    if (text === null) {
      rmSync(join(cwd, file));
    } else {
      mkdirSync(dirname(join(cwd, file)), { recursive: true });
      writeFileSync(join(cwd, file), text);
    }
  }
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", "change");
}

/**
 * A real clone on branch `feature` with a real origin. `run` starts the checker the way
 * package.json does.
 */
export function makeRepo(mainFiles = {}) {
  const root = mkdtempSync(join(tmpdir(), "agent-scope-"));
  const origin = join(root, "origin.git");
  const dir = join(root, "clone");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "init", "-q", "-b", "main", dir);
  git(dir, "remote", "add", "origin", origin);
  mkdirSync(join(dir, "scripts"));
  copyFileSync(CHECKER, join(dir, "scripts/check-agent-scope.mjs"));
  commitFiles(dir, {
    "package.json": MANIFEST,
    "bun.lock": "one\n",
    [WORKFLOW]: "name: ci\n",
    ...mainFiles,
  });
  git(dir, "push", "-q", "origin", "main");
  git(dir, "fetch", "-q", "origin");
  git(dir, "checkout", "-q", "-b", "feature");

  const runIn = (cwd, env = {}) => {
    const result = spawnSync("node", ["scripts/check-agent-scope.mjs"], {
      cwd,
      encoding: "utf8",
      env: { ...cleanEnv, ...env },
    });
    return { code: result.status, out: `${result.stdout}${result.stderr}` };
  };
  return {
    root,
    dir,
    origin,
    runIn,
    git: (...args) => git(dir, ...args),
    commit: (files) => commitFiles(dir, files),
    run: (env) => runIn(dir, env),
    /** Change main on origin from another clone, so this clone's origin/main goes stale. */
    changeMain(files) {
      const other = mkdtempSync(join(root, "other-"));
      git(root, "clone", "-q", origin, other);
      commitFiles(other, files);
      git(other, "push", "-q", "origin", "main");
    },
    landFeature: () => git(dir, "push", "-q", "origin", "HEAD:main"),
    /** Approve on main exactly what the check prints now, then bring main into this branch. */
    approvePrinted() {
      const printed = runIn(dir).out.matchAll(/scope to approve: (.*)/g);
      const scopes = [...printed].map(([, scope]) => JSON.parse(scope));
      this.changeMain(approve(...scopes));
      git(dir, "pull", "-q", "--no-rebase", "--no-edit", "origin", "main");
      return scopes;
    },
    goOffline: () => rmSync(origin, { recursive: true }),
    event(login) {
      const file = join(root, "event.json");
      writeFileSync(file, JSON.stringify({ pull_request: { user: { login }, labels: [{ name: "infra-approved" }] } }));
      return { GITHUB_EVENT_NAME: "pull_request", GITHUB_EVENT_PATH: file };
    },
  };
}

export function expectPass(result) {
  expect(result).toEqual({ code: 0, out: "check-agent-scope: ok\n" });
}
export function expectViolation(result, ...texts) {
  expect(result.out).toContain("AGENT_SCOPE_VIOLATION");
  for (const text of texts) expect(result.out).toContain(text);
  expect(result.code).toBe(1);
}
export function expectUnresolved(result) {
  expect(result.out).toContain("AGENT_SCOPE_BASE_UNRESOLVED");
  expect(result.code).toBe(2);
}

/** On main, every one of these files must cancel an approval that counted a moment before. */
export function expectRejectedFiles(cases) {
  const repo = makeRepo(approvalFile(JSON.stringify([entry()])));
  repo.commit({ [MIGRATION]: "select 1;\n" });
  expectPass(repo.run());
  for (const [text, problem] of cases) {
    repo.changeMain(approvalFile(text));
    expectViolation(repo.run(), `${APPROVALS_FILE} on main is not valid`, problem);
  }
}
