import { describe, expect, it } from "vitest";
import {
  APPROVALS_FILE,
  evaluateScope,
  findMajorDependencyBumps,
  forbiddenReasonForPath,
  readApprovals,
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
const approvalFile = (text) => ({ [APPROVALS_FILE]: text });
const approvals = (...entries) => approvalFile(JSON.stringify(entries, null, 2));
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

describe("approval file", () => {
  const good = JSON.stringify(entry());
  const scope = `${MIGRATION}@new`;

  it("accepts a complete file, with a link or a quote", () => {
    const quoted = entry({ link: undefined, scopes: ["drizzle/a.sql@0123456789ab"] });
    const { scopes, ...rest } = quoted;
    const file = approvals(entry(), { ...rest, quote: 'Yes, "add" the table på main', scopes });
    expect(readApprovals(file[APPROVALS_FILE])).toEqual({ scopes: [scope, ...scopes], problem: null });
    expect(readApprovals("[]\n")).toEqual({ scopes: [], problem: null });
    for (const link of ["https://example.com:8443/a?b=c#d", "https://100.64.0.1:3773/å"]) {
      expect(readApprovals(JSON.stringify([entry({ link })])).problem).toBeNull();
    }
  });

  // One mistake anywhere in the file on main, and the good entry beside it does not count either.
  const bad = (fields) => JSON.stringify([entry(fields)]);
  const brokenLinks = [
    "https://github.com:duhman/beredskapguide/issues/64", // no valid port
    "https://github.com:99999/a",
    "https://github.com:0/a",
    "https:///github.com/a", // no host
    "https://?a.b",
    "https://:443/a.b",
    "https://localhost/a.b",
    "https://github..com/a",
    "https://[github.com/a",
    "https://git hub.com/a",
    "https://github.com/a b",
    " https://github.com/a",
    "https://github.com\\a",
    "https://adrian@github.com/a", // user name or password
    "https://adrian:secret@github.com/a",
    "https://@github.com/a",
    "http://github.com/a",
    "//github.com/a",
    "github.com/a",
  ];
  const damaged = {
    "a link that cannot be opened": brokenLinks.map((link) => [bad({ link }), "entry 1: link must be"]),
    "such a link beside a good entry": brokenLinks.map((link) => [
      `[${good},${JSON.stringify(entry({ link, scopes: ["other.sql@new"] }))}]`,
      "entry 2: link must be",
    ]),
    "broken text": [
      ["", "not JSON"],
      [`[${good}`, "not JSON"],
      [`[${good},]`, "not JSON"],
      [`~~~json\n[${good}]\n~~~`, "not JSON"],
      ["null", "not a list"],
      [good, "not a list"],
      [`{"approvals":[${good}]}`, "not a list"],
      [Buffer.from(`[${good.replace("adrian", "\xff")}]`, "latin1"), "not valid text"],
      [`[${good.replace("Adrian", "\\u0041drian")}]`, "unneeded escape"],
    ],
    "anything repeated": [
      [`[${good.replace("{", '{"approvedBy":"an agent",')}]`, "key is repeated"],
      [`[${good.replace("{", '{"approvedBy":"Adrian",')}]`, "key is repeated"],
      [`[${good.replace('"scopes"', '"scopes":["other.sql@new"],"scopes"')}]`, "key is repeated"],
      [`[${good},${good}]`, "listed twice"],
      [bad({ scopes: [scope, scope] }), "listed twice"],
    ],
    "one bad entry beside a good one": [
      [`[null,${good}]`, "entry 1: needs exactly"],
      [`[${good},[]]`, "entry 2: needs exactly"],
      [`[${good},{}]`, "entry 2: needs exactly"],
      [`[${good},{"approvedBy":"Adrian"}]`, "entry 2: needs exactly"],
    ],
    "a wrong set of keys": [
      [bad({ status: "withdrawn" }), "needs exactly"],
      [bad({ approvedBy: undefined }), "needs exactly"],
      [bad({ quote: "Yes, add the table" }), "needs exactly"],
      [bad({ link: undefined }), "needs exactly"],
      [bad({ date: undefined }), "needs exactly"],
      [bad({ scopes: undefined }), "needs exactly"],
    ],
    "a wrong value": [
      [bad({ approvedBy: "an agent" }), "approvedBy must be"],
      [bad({ approvedBy: ["Adrian"] }), "approvedBy must be"],
      [bad({ date: "2026-02-31" }), "date must be"],
      [bad({ date: "2999-01-01" }), "date must be"],
      [bad({ link: "approved in chat" }), "link must be"],
      [bad({ link: "http://example.com" }), "link must be"],
      [bad({ link: ["https://example.com"] }), "link must be"],
      [`[${good.replace(/"link":"[^"]*"/, '"quote":"ok"')}]`, "quote must hold"],
      [bad({ scopes: [] }), "scopes must be"],
      [bad({ scopes: scope }), "scopes must be"],
      [bad({ scopes: [scope, 1] }), "scopes must be"],
      [bad({ scopes: [scope, MIGRATION] }), "scopes must be"],
      [bad({ scopes: [scope, "supabase/migrations/@new"] }), "scopes must be"],
    ],
  };
  for (const [kind, cases] of Object.entries(damaged)) {
    it(`accepts nothing from a file with ${kind}, and says what is wrong`, () => {
      const repo = makeRepo(approvalFile(`[${good}]`));
      repo.commit({ [MIGRATION]: "select 1;\n" });
      expectPass(repo.run());
      for (const [text, problem] of cases) {
        repo.changeMain(approvalFile(text));
        expectViolation(repo.run(), `${APPROVALS_FILE} on main is not valid`, problem);
      }
    }, SLOW);
  }

  it("says so when main has no approval file", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expectViolation(repo.run(), "cannot be read");
  }, SLOW);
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

  it("lets a lockfile through only with a package.json change", () => {
    const repo = makeRepo();
    repo.commit({ "bun.lock": "two\n" });
    expectViolation(repo.run(), "lockfile change without package.json change");
    repo.commit({ "package.json": MANIFEST.replace("^3.0.0", "^3.1.0") });
    expectPass(repo.run());
  }, SLOW);

  it("has nothing to compare in a copy without git metadata", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    rmSync(join(repo.dir, ".git"), { recursive: true });
    expectPass(repo.run());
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
    for (const scope of ["supabase/migrations/other.sql@new", "supabase/migrations/", "supabase/migrations/*@new", "*@new", MIGRATION]) {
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

  it("ignores an approval that is only on a local main", () => {
    const repo = makeRepo();
    repo.git("checkout", "-q", "main");
    repo.commit(approve(`${MIGRATION}@new`));
    // From origin's main, the local approval is not seen. From the local main, it is an own edit.
    for (const start of ["origin/main", "main"]) {
      repo.git("checkout", "-q", "-B", "feature", start);
      repo.commit({ [MIGRATION]: "select 1;\n" });
      expectViolation(repo.run());
    }
  }, SLOW);

  it("ignores a local stand-in for the approval file on main", () => {
    const repo = makeRepo(approvals());
    repo.commit({ [MIGRATION]: "select 1;\n" });
    writeFileSync(join(repo.root, "fake.json"), approve(`${MIGRATION}@new`)[APPROVALS_FILE]);
    const fake = repo.git("hash-object", "-w", join(repo.root, "fake.json"));
    repo.git("replace", repo.git("rev-parse", `origin/main:${APPROVALS_FILE}`), fake);
    expectViolation(repo.run());
  }, SLOW);

  it("spends an approval once the file has changed on main", () => {
    const repo = makeRepo();
    repo.commit({ [WORKFLOW]: "name: first\n" });
    repo.approvePrinted();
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

  it("keeps an approval spent when a merge restores the old text", () => {
    const repo = makeRepo();
    repo.git("branch", "old");
    repo.commit({ [WORKFLOW]: "name: first\n" });
    repo.approvePrinted();
    repo.landFeature();
    repo.git("checkout", "-q", "old");
    repo.commit({ "src/app.ts": "export {};\n" });
    repo.git("fetch", "-q", "origin");
    repo.git("merge", "-q", "--no-commit", "-s", "ours", "origin/main");
    repo.git("checkout", "origin/main", "--", APPROVALS_FILE);
    repo.git("commit", "-qm", "merge main, keep the old workflow");
    repo.landFeature();
    expect(repo.git("show", `origin/main:${WORKFLOW}`)).toBe("name: ci");
    repo.commit({ [WORKFLOW]: "name: second\n" });
    expectViolation(repo.run(), WORKFLOW);
  }, SLOW);

  it("keeps an approval when main merges something unrelated", () => {
    const repo = makeRepo();
    repo.commit({ [WORKFLOW]: "name: first\n" });
    repo.approvePrinted();
    repo.git("checkout", "-q", "-B", "other", "origin/main");
    repo.commit({ "src/app.ts": "export {};\n" });
    repo.git("checkout", "-q", "-B", "merged", "origin/main");
    repo.git("merge", "-q", "--no-ff", "-m", "merge", "other");
    repo.landFeature();
    repo.git("checkout", "-q", "feature");
    expectPass(repo.run());
  }, SLOW);

  it("refuses a second branch that uses the same approval after the first has landed", () => {
    const repo = makeRepo();
    repo.commit({ [WORKFLOW]: "name: first\n" });
    repo.approvePrinted();
    repo.git("checkout", "-q", "-b", "second", "origin/main");
    repo.commit({ [WORKFLOW]: "name: second\n" });
    expectPass(repo.run());
    repo.git("checkout", "-q", "feature");
    repo.landFeature();
    repo.git("checkout", "-q", "second");
    expectViolation(repo.run(), WORKFLOW);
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

  it("approves a major version bump only by its exact section, name, from and to", () => {
    const manifest = (section, name, range) => ({ "package.json": JSON.stringify({ [section]: { [name]: range } }) });
    const main = { dependencies: { zod: "^3.0.0", next: "^3.0.0" }, devDependencies: { zod: "^3.0.0" } };
    const repo = makeRepo({ "package.json": JSON.stringify(main) });
    repo.commit(manifest("dependencies", "zod", "^4.0.0"));
    const [scope] = repo.approvePrinted();
    expect(scope).toMatch(/^package\.json dependencies zod \^3\.0\.0 -> \^4\.0\.0@[0-9a-f]{12}$/);
    expectPass(repo.run());
    for (const [other, problem] of [
      [manifest("dependencies", "zod", "^5.0.0"), "package.json dependencies zod ^3.0.0 -> ^5.0.0@"],
      [manifest("dependencies", "next", "^4.0.0"), "package.json dependencies next ^3.0.0 -> ^4.0.0@"],
      [manifest("devDependencies", "zod", "^4.0.0"), "package.json devDependencies zod ^3.0.0 -> ^4.0.0@"],
    ]) {
      repo.commit(other);
      expectViolation(repo.run(), "major dependency bump", problem);
    }
  }, SLOW);

  it("spends a major version approval when it lands, also after a rollback", () => {
    const repo = makeRepo();
    const upgrade = { "package.json": MANIFEST.replace("^3", "^4") };
    repo.commit(upgrade);
    const [first] = repo.approvePrinted();
    expectPass(repo.run());
    repo.landFeature();
    repo.commit({ "package.json": MANIFEST });
    repo.landFeature();
    repo.commit(upgrade);
    expectViolation(repo.run(), "zod ^3.0.0 -> ^4.0.0");
    const [second] = repo.approvePrinted();
    expect(second).not.toBe(first);
    expectPass(repo.run());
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
  it("has a valid approval file", () => {
    const text = readFileSync(join(dirname(CHECKER), "..", APPROVALS_FILE), "utf8");
    const listed = JSON.parse(text).flatMap((item) => item.scopes);
    expect(readApprovals(text)).toEqual({ scopes: listed, problem: null });
  });
});
