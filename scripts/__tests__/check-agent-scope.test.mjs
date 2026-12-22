import { describe, expect, it } from "vitest";
import {
  APPROVALS_FILE,
  approvedScopes,
  evaluateScope,
  findMajorDependencyBumps,
  forbiddenReasonForPath,
} from "../check-agent-scope.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHECKER = join(dirname(fileURLToPath(import.meta.url)), "..", "check-agent-scope.mjs");
const WORKFLOW = ".github/workflows/ci.yml";
const MIGRATION = "supabase/migrations/20260101_x.sql";
const MANIFEST = JSON.stringify({ dependencies: { zod: "^3.0.0" } });
const DEPENDABOT = "dependabot[bot]";
/** Each case runs many git commands, which is slow on a busy machine. */
const SLOW = 60_000;

const entry = (fields = {}) => ({
  approvedBy: "Adrian",
  date: "2026-01-02",
  link: "https://example.com/adrian-said-yes",
  scopes: [`${MIGRATION}@new`],
  ...fields,
});
const approvals = (...entries) => ({ [APPROVALS_FILE]: JSON.stringify(entries, null, 2) });
const approve = (...scopes) => approvals(entry({ scopes }));

// The caller's own CI and git settings must not leak into the cases.
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^(GITHUB_|GIT_|AGENT_SCOPE_)/.test(name)),
);

function git(cwd, ...args) {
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
function makeRepo(mainFiles = {}) {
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
    versionOnMain: (file) => git(dir, "log", "-1", "--format=%H", "origin/main", "--", file).slice(0, 12),
    goOffline: () => rmSync(origin, { recursive: true }),
    event(login) {
      const file = join(root, "event.json");
      writeFileSync(file, JSON.stringify({ pull_request: { user: { login }, labels: [{ name: "infra-approved" }] } }));
      return { GITHUB_EVENT_NAME: "pull_request", GITHUB_EVENT_PATH: file };
    },
  };
}

function expectPass(result) {
  expect(result).toEqual({ code: 0, out: "check-agent-scope: ok\n" });
}
function expectViolation(result, ...texts) {
  expect(result.out).toContain("AGENT_SCOPE_VIOLATION");
  for (const text of texts) expect(result.out).toContain(text);
  expect(result.code).toBe(1);
}
function expectUnresolved(result) {
  expect(result.out).toContain("AGENT_SCOPE_BASE_UNRESOLVED");
  expect(result.code).toBe(2);
}

describe("what counts as infrastructure", () => {
  it("flags protected paths and leaves app paths alone", () => {
    expect(forbiddenReasonForPath(MIGRATION)).toMatch(/forbidden path/);
    expect(forbiddenReasonForPath("drizzle/schema.ts")).toMatch(/forbidden path/);
    expect(forbiddenReasonForPath(WORKFLOW)).toMatch(/forbidden path/);
    expect(forbiddenReasonForPath("bun.lock")).toMatch(/lockfile/);
    expect(forbiddenReasonForPath("src/pages/Index.tsx")).toBeNull();
    expect(forbiddenReasonForPath("scripts/check-agent-scope.mjs")).toBeNull();
  });

  it("allows a lockfile that moves with the package.json beside it", () => {
    expect(evaluateScope({ changedFiles: ["package.json", "bun.lock"] })).toEqual([]);
    expect(evaluateScope({ changedFiles: ["bun.lock"] })).toHaveLength(1);
    expect(evaluateScope({ changedFiles: ["package.json", "sub/bun.lock"] })).toHaveLength(1);
  });

  it("detects major version bumps, also in major-only ranges", () => {
    const bumps = (from, to) =>
      findMajorDependencyBumps({ dependencies: { a: from } }, { dependencies: { a: to } });
    expect(bumps("^3.24.0", "^4.0.0")).toHaveLength(1);
    expect(bumps("^5", "^6")).toHaveLength(1);
    expect(bumps("^3.1.0", "^3.2.0")).toEqual([]);
  });
});

describe("approval format", () => {
  const count = (fields) => approvedScopes(JSON.stringify([entry(fields)])).size;

  it("needs Adrian, a real date, a link or quote, and scopes", () => {
    expect(count({})).toBe(1);
    expect(count({ link: undefined, quote: "Yes, add the rate limit table" })).toBe(1);
    for (const bad of [
      { approvedBy: undefined },
      { approvedBy: "an agent" },
      { date: undefined },
      { date: "2026-02-31" },
      { date: "2999-01-01" },
      { link: undefined },
      { link: "approved in chat" },
      { link: "http://example.com" },
      { link: undefined, quote: "ok" },
      { scopes: undefined },
      { scopes: [] },
      { scopes: `${MIGRATION}@new` },
      { scopes: [`${MIGRATION}@new`, 1] },
    ]) {
      expect(count(bad)).toBe(0);
    }
  });

  it("approves nothing when the file is not a JSON list", () => {
    const text = JSON.stringify([entry()]);
    for (const bad of ["", "[", "null", "{}", JSON.stringify(entry()), `~~~json\n${text}\n~~~`]) {
      expect(approvedScopes(bad).size).toBe(0);
    }
  });
});

describe("check-agent-scope on the command line", () => {
  it("passes a normal change, also offline", () => {
    const repo = makeRepo();
    repo.commit({ "src/app.ts": "export {};\n" });
    expectPass(repo.run());
    repo.goOffline();
    expectPass(repo.run());
  }, SLOW);

  it("fails an infrastructure change without approval and prints the scope", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expectViolation(repo.run(), `"${MIGRATION}@new"`);
  }, SLOW);

  it("sees both sides of a moved workflow", () => {
    const repo = makeRepo();
    repo.git("mv", WORKFLOW, "ci.yml");
    repo.git("commit", "-qm", "move");
    expectViolation(repo.run(), WORKFLOW);
  }, SLOW);

  it("fails a branch that approves itself, in the same commit or an earlier one", () => {
    const same = makeRepo();
    same.commit({ ...approve(`${MIGRATION}@new`), [MIGRATION]: "select 1;\n" });
    expectViolation(same.run(), "This branch edits");
    const earlier = makeRepo();
    earlier.commit(approve(`${MIGRATION}@new`));
    earlier.commit({ [MIGRATION]: "select 1;\n" });
    expectViolation(earlier.run(), "This branch edits");
  }, SLOW);

  it("fails when main approves another scope, a folder, a wildcard or no version", () => {
    for (const scope of ["supabase/migrations/other.sql@new", "supabase/migrations/", "supabase/migrations/*", "*", MIGRATION]) {
      const repo = makeRepo(approve(scope));
      repo.commit({ [MIGRATION]: "select 1;\n" });
      expectViolation(repo.run());
    }
  }, SLOW);

  it("passes when main already approves the scope", () => {
    const repo = makeRepo(approve(`${MIGRATION}@new`));
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expectPass(repo.run());
  }, SLOW);

  it("reports only the part that main does not approve", () => {
    const repo = makeRepo(approve(`${MIGRATION}@new`));
    repo.commit({ [MIGRATION]: "select 1;\n", [WORKFLOW]: "name: other\n" });
    const result = repo.run();
    expectViolation(result, WORKFLOW);
    expect(result.out).not.toContain(MIGRATION);
  }, SLOW);

  it("ignores a matching approval when the branch edits, deletes or renames the file", () => {
    const main = approve(`${MIGRATION}@new`);
    const edited = makeRepo(main);
    edited.commit({ [APPROVALS_FILE]: `${main[APPROVALS_FILE]}\n`, [MIGRATION]: "select 1;\n" });
    expectViolation(edited.run(), "This branch edits");

    const deleted = makeRepo(main);
    deleted.commit({ [APPROVALS_FILE]: null, [MIGRATION]: "select 1;\n" });
    expectViolation(deleted.run(), "This branch edits");

    const renamed = makeRepo(main);
    renamed.git("mv", APPROVALS_FILE, "docs/renamed.json");
    renamed.commit({ [MIGRATION]: "select 1;\n" });
    expectViolation(renamed.run(), "This branch edits");
  }, SLOW);

  it("reads no approvals from documents", () => {
    const text = JSON.stringify([entry()], null, 2);
    const repo = makeRepo({
      "docs/agent-scope-infra-approved.md": `${text}\n\n~~~json\n${text}\n~~~\n\n  \`\`\`json\n${text}\n  \`\`\`\n`,
    });
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expectViolation(repo.run());
  }, SLOW);

  it("uses an approval that reached main after the last fetch", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.changeMain(approve(`${MIGRATION}@new`));
    expectPass(repo.run());
  }, SLOW);

  it("drops an approval that was withdrawn on main after the last fetch", () => {
    const repo = makeRepo(approve(`${MIGRATION}@new`));
    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.changeMain(approvals());
    expectViolation(repo.run());
  }, SLOW);

  it("does not trust the stored approval when main cannot be refreshed", () => {
    const repo = makeRepo(approve(`${MIGRATION}@new`));
    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.goOffline();
    expectViolation(repo.run(), "could not be fetched");
  }, SLOW);

  it("spends an approval once the file has changed on main", () => {
    const repo = makeRepo();
    repo.changeMain(approve(`${WORKFLOW}@${repo.versionOnMain(WORKFLOW)}`));
    repo.git("pull", "-q", "origin", "main");
    repo.commit({ [WORKFLOW]: "name: first\n" });
    expectPass(repo.run());
    repo.landFeature();
    repo.commit({ [WORKFLOW]: "name: second\n" });
    expectViolation(repo.run());
    // Restoring the old text on main does not revive the approval.
    repo.commit({ [WORKFLOW]: "name: ci\n" });
    repo.landFeature();
    repo.commit({ [WORKFLOW]: "name: third\n" });
    expectViolation(repo.run());
  }, SLOW);

  it("spends an approval for a new file even if main later deletes that file", () => {
    const repo = makeRepo(approve(`${MIGRATION}@new`));
    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.landFeature();
    repo.commit({ [MIGRATION]: null });
    repo.landFeature();
    repo.commit({ [MIGRATION]: "select 2;\n" });
    expectViolation(repo.run());
  }, SLOW);

  it("approves a major version bump by its exact from and to", () => {
    const repo = makeRepo(approve("package.json dependencies zod ^3.0.0 -> ^4.0.0"));
    repo.commit({ "package.json": MANIFEST.replace("^3", "^4") });
    expectPass(repo.run());
    repo.commit({ "package.json": MANIFEST.replace("^3", "^5") });
    expectViolation(repo.run(), "zod ^3.0.0 -> ^5.0.0");
  }, SLOW);

  it("compares the exact path git reports", () => {
    const odd = "supabase/migrations/sub\\test.sql";
    const other = makeRepo(approve("supabase/migrations/sub/test.sql@new"));
    other.commit({ [odd]: "select 1;\n" });
    expectViolation(other.run(), JSON.stringify(`${odd}@new`));
    const exact = makeRepo(approve(`${odd}@new`));
    exact.commit({ [odd]: "select 1;\n" });
    expectPass(exact.run());
  }, SLOW);

  it("never passes a file name through a shell", () => {
    const repo = makeRepo();
    const file = "supabase/migrations/$(touch pwned);`touch pwned`.sql";
    repo.commit({ [file]: "select 1;\n" });
    expectViolation(repo.run(), file);
    expect(existsSync(join(repo.dir, "pwned"))).toBe(false);
  }, SLOW);

  it("offers no label or environment way around the approval", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.git("push", "-q", "origin", "feature");
    for (const env of [
      { AGENT_SCOPE_INFRA_APPROVED: "1" },
      { AGENT_SCOPE_BASE: "feature" },
      { GITHUB_BASE_REF: "feature" },
      { GITHUB_EVENT_NAME: "push" },
      repo.event("someone"),
    ]) {
      expectViolation(repo.run(env));
    }
  }, SLOW);
});

describe("which main is used", () => {
  it("still checks when started through a linked folder", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    const link = join(repo.root, "link");
    symlinkSync(repo.dir, link);
    const script = join(link, "scripts/check-agent-scope.mjs");
    const result = spawnSync("node", [script], { cwd: link, encoding: "utf8", env: cleanEnv });
    expect(result.status).toBe(1);
  }, SLOW);

  it("fails without origin/main, whatever local branches exist", () => {
    for (const branch of [null, "origin/main", "refs/remotes/origin/main"]) {
      const repo = makeRepo();
      repo.commit({ [MIGRATION]: "select 1;\n" });
      repo.git("update-ref", "-d", "refs/remotes/origin/main");
      repo.git("branch", "-f", "main", "HEAD");
      if (branch) repo.git("update-ref", `refs/heads/${branch}`, "HEAD");
      expectUnresolved(repo.run());
      repo.goOffline();
      expectUnresolved(repo.run({ GITHUB_ACTIONS: "true" }));
    }
  }, SLOW);

  it("is not fooled by a local branch or tag named origin/main", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.git("branch", "-f", "main", "HEAD");
    repo.git("update-ref", "refs/heads/origin/main", "HEAD");
    repo.git("tag", "origin/main", "HEAD");
    expectViolation(repo.run());
    expectViolation(repo.run({ GITHUB_ACTIONS: "true" }));
  }, SLOW);

  it("fetches main in Actions when it is missing or the clone is shallow", () => {
    const repo = makeRepo();
    repo.commit({ "src/app.ts": "export {};\n" });
    repo.git("update-ref", "-d", "refs/remotes/origin/main");
    expectPass(repo.run({ GITHUB_ACTIONS: "true" }));

    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.git("push", "-q", "origin", "feature");
    const shallow = join(repo.root, "shallow");
    git(repo.root, "clone", "-q", "--depth", "1", "-b", "feature", `file://${repo.origin}`, shallow);
    expectUnresolved(repo.runIn(shallow));
    expectViolation(repo.runIn(shallow, { GITHUB_ACTIONS: "true" }), MIGRATION);
  }, SLOW);

  it("fails when git itself cannot read the repository", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    writeFileSync(join(repo.dir, ".git/HEAD"), "broken\n");
    expectUnresolved(repo.run());
  }, SLOW);
});

describe("Dependabot", () => {
  it("does not trust GITHUB_ACTOR or a branch name", () => {
    const repo = makeRepo();
    repo.git("checkout", "-q", "-b", "dependabot/npm_and_yarn/x");
    repo.commit({ "bun.lock": "two\n" });
    expectViolation(repo.run({ GITHUB_ACTOR: DEPENDABOT }), "bun.lock");
    expectViolation(repo.run({ GITHUB_ACTOR: DEPENDABOT, ...repo.event("someone") }), "bun.lock");
    repo.commit({ "package.json": MANIFEST.replace("^3", "^4") });
    expectViolation(repo.run({ GITHUB_ACTOR: DEPENDABOT }), "zod");
  }, SLOW);

  it("lets its own pull request change lockfiles and majors but not workflows", () => {
    const repo = makeRepo();
    repo.commit({ "bun.lock": "two\n" });
    expectPass(repo.run({ GITHUB_ACTOR: "someone", ...repo.event(DEPENDABOT) }));
    repo.commit({ "package.json": MANIFEST.replace("^3", "^4") });
    expectPass(repo.run(repo.event(DEPENDABOT)));
    repo.commit({ [WORKFLOW]: "name: other\n" });
    expectViolation(repo.run(repo.event(DEPENDABOT)), WORKFLOW);
  }, SLOW);
});

describe("this repository", () => {
  it("has a readable approval file in which every entry is complete", () => {
    const text = readFileSync(join(dirname(CHECKER), "..", APPROVALS_FILE), "utf8");
    const listed = JSON.parse(text).flatMap((item) => item.scopes);
    expect([...approvedScopes(text)].sort()).toEqual([...new Set(listed)].sort());
  });
});
