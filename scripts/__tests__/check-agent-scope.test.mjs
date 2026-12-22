import { describe, expect, it } from "vitest";
import {
  ERROR,
  INFRA_DOC,
  evaluateScope,
  findMajorDependencyBumps,
  forbiddenReasonForPath,
  approvedScopesOnMain,
  isDependabot,
  listChangedFiles,
  parseApprovals,
  resolvePullRequestContext,
  checkAgentScope,
  BaseUnresolvedError,
} from "../check-agent-scope.mjs";
import { execFileSync, execSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHECKER = join(dirname(fileURLToPath(import.meta.url)), "..", "check-agent-scope.mjs");
const WORKFLOW = ".github/workflows/ci.yml";
const MIGRATION = "supabase/migrations/20260101_x.sql";

const approval = ({
  scope = `${MIGRATION}@new`,
  by = "Adrian",
  date = "2026-01-02",
  source = "https://example.com/adrian-said-yes",
} = {}) =>
  [
    "## Approved change",
    "",
    by && `- Approved by: ${by}`,
    date && `- Date: ${date}`,
    source && `- Source: ${source}`,
    scope && `- Scope: \`${scope}\``,
    "",
  ]
    .filter((line) => line !== null && line !== "" && line !== undefined)
    .join("\n");

/** A real repository: `main` files are committed and set as origin/main, then a branch is cut. */
function makeRepo(main = {}) {
  const dir = mkdtempSync(join(tmpdir(), "agent-scope-repo-"));
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=Adrian", "-c", "user.email=t@t", ...args], {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const commit = (files, message = "change") => {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    git("add", "-A");
    git("commit", "-qm", message);
  };
  const setOriginMain = () => git("update-ref", "refs/remotes/origin/main", "HEAD");
  const version = (file) => git("rev-parse", `origin/main:${file}`).slice(0, 12);
  const check = () =>
    checkAgentScope({ cwd: dir, pullRequest: { author: "someone", actor: "someone" } });
  git("init", "-q", "-b", "main");
  commit({ "README.md": "x\n", [WORKFLOW]: "name: ci\n", ...main }, "init");
  setOriginMain();
  git("checkout", "-q", "-b", "feature");
  return { dir, git, commit, setOriginMain, version, check };
}

describe("check-agent-scope", () => {
  it("flags forbidden globs", () => {
    expect(forbiddenReasonForPath("supabase/migrations/20260101_x.sql")).toMatch(
      /forbidden path/,
    );
    expect(forbiddenReasonForPath("drizzle/schema.ts")).toMatch(/forbidden path/);
    expect(forbiddenReasonForPath(".github/workflows/ci.yml")).toMatch(/forbidden path/);
    expect(forbiddenReasonForPath("bun.lock")).toMatch(/lockfile/);
  });

  it("allows a lockfile that moves with package.json", () => {
    expect(
      evaluateScope({ changedFiles: ["package.json", "bun.lock"] }),
    ).toEqual([]);
    expect(
      evaluateScope({ changedFiles: ["bun.lock"] }),
    ).toHaveLength(1);
  });

  it("lets Dependabot change lockfiles and majors but not workflows", () => {
    expect(isDependabot({ author: "dependabot[bot]" })).toBe(true);
    expect(isDependabot({ actor: "dependabot[bot]" })).toBe(true);
    const bump = [{ name: "vite", section: "devDependencies", from: "^6.0.0", to: "^7.0.0" }];
    expect(
      evaluateScope({ changedFiles: ["bun.lock"], majorBumps: bump, dependabot: true }),
    ).toEqual([]);
    expect(
      evaluateScope({ changedFiles: [".github/workflows/ci.yml"], dependabot: true }),
    ).toHaveLength(1);
  });

  it("identifies Dependabot by PR author, not branch name", () => {
    // A human can push a branch named dependabot/...; only the author login counts.
    expect(isDependabot({ branch: "dependabot/npm_and_yarn/x", author: "someone" })).toBe(false);
    expect(isDependabot({ branch: "dependabot/npm_and_yarn/x" })).toBe(false);
    // A human re-running a Dependabot PR keeps the exemption (author wins over actor).
    expect(isDependabot({ author: "dependabot[bot]", actor: "someone" })).toBe(true);
    // A human-authored PR is not exempt even if Dependabot is the actor.
    expect(isDependabot({ author: "someone", actor: "dependabot[bot]" })).toBe(false);
    expect(
      checkAgentScope({
        changedFiles: ["bun.lock"],
        cwd: tmpdir(),
        majorBumps: [],
        pullRequest: { author: "someone", actor: "someone" },
      }),
    ).toHaveLength(1);
  });

  it("reads the PR author from the GitHub API", async () => {
    const env = { GITHUB_REPOSITORY: "o/r", GITHUB_TOKEN: "t", GITHUB_ACTOR: "someone" };
    const event = { pull_request: { number: 7, user: { login: "dependabot[bot]" } } };
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, auth: init.headers.Authorization });
      return { ok: true, json: async () => ({ user: { login: "someone" } }) };
    };
    const pr = await resolvePullRequestContext({ env, event, fetchImpl });
    expect(calls[0].url).toBe("https://api.github.com/repos/o/r/pulls/7");
    expect(calls[0].auth).toBe("Bearer t");
    expect(pr.source).toBe("api");
    expect(isDependabot(pr)).toBe(false);
  });

  it("falls back to the event payload when the API fails", async () => {
    const env = { GITHUB_REPOSITORY: "o/r" };
    const event = { pull_request: { number: 7, user: { login: "dependabot[bot]" } } };
    const fetchImpl = async () => ({ ok: false, status: 503 });
    const pr = await resolvePullRequestContext({ env, event, fetchImpl });
    expect(pr.source).toBe("event");
    expect(isDependabot(pr)).toBe(true);
  });

  it("does not call the API outside a pull request", async () => {
    let called = false;
    const pr = await resolvePullRequestContext({
      env: { GITHUB_REPOSITORY: "o/r", GITHUB_ACTOR: "dependabot[bot]" },
      event: null,
      fetchImpl: async () => {
        called = true;
      },
    });
    expect(called).toBe(false);
    expect(pr.source).toBe("none");
    expect(isDependabot(pr)).toBe(true);
  });

  it("never passes a base ref through a shell", () => {
    const dir = mkdtempSync(join(tmpdir(), "agent-scope-inj-"));
    const marker = join(dir, "pwned");
    const git = (cmd) => execSync(`git ${cmd}`, { cwd: dir, stdio: "ignore" });
    git("init -q");
    writeFileSync(join(dir, "a.txt"), "a");
    git("add a.txt");
    git("-c user.name=t -c user.email=t@t commit -qm init");
    expect(() =>
      listChangedFiles({ baseRef: `main;touch\${IFS}${marker}`, cwd: dir }),
    ).toThrow(BaseUnresolvedError);
    expect(existsSync(marker)).toBe(false);
  });

  it("fails loudly when the base cannot be resolved", () => {
    const dir = mkdtempSync(join(tmpdir(), "agent-scope-"));
    const git = (cmd) => execSync(`git ${cmd}`, { cwd: dir, stdio: "ignore" });
    git("init -q");
    writeFileSync(join(dir, "a.txt"), "a");
    git("add a.txt");
    git("-c user.name=t -c user.email=t@t commit -qm init");
    expect(() => listChangedFiles({ baseRef: "main-missing", cwd: dir })).toThrow(BaseUnresolvedError);
  });

  it("allows normal app paths", () => {
    expect(forbiddenReasonForPath("src/pages/Index.tsx")).toBeNull();
    expect(forbiddenReasonForPath("scripts/check-agent-scope.mjs")).toBeNull();
  });

  it("detects major dependency bumps", () => {
    const bumps = findMajorDependencyBumps(
      { dependencies: { zod: "^3.24.0" } },
      { dependencies: { zod: "^4.0.0" } },
    );
    expect(bumps).toHaveLength(1);
    expect(bumps[0].name).toBe("zod");
  });

  it("treats major-only ranges as majors", () => {
    expect(
      findMajorDependencyBumps({ dependencies: { a: "^5" } }, { dependencies: { a: "^6" } }),
    ).toHaveLength(1);
  });

  it("sees the source path of a moved workflow", () => {
    const dir = mkdtempSync(join(tmpdir(), "agent-scope-mv-"));
    const git = (cmd) => execSync(`git ${cmd}`, { cwd: dir, stdio: "ignore" });
    git("init -q -b main");
    execSync("mkdir -p .github/workflows", { cwd: dir });
    writeFileSync(join(dir, ".github/workflows/ci.yml"), "name: ci\n");
    git("add .");
    git("-c user.name=t -c user.email=t@t commit -qm init");
    git("update-ref refs/remotes/origin/main HEAD");
    git("checkout -q -b feature");
    git("mv .github/workflows/ci.yml ci.yml");
    git("-c user.name=t -c user.email=t@t commit -qm move");
    expect(listChangedFiles({ baseRef: "main", cwd: dir })).toContain(".github/workflows/ci.yml");
  });

  it("names itself and the scope to approve when it fails", () => {
    const violations = evaluateScope({ changedFiles: ["drizzle/meta/_journal.json"] });
    expect(violations).toEqual([
      expect.objectContaining({ scope: "drizzle/meta/_journal.json@new" }),
    ]);
    expect(ERROR).toBe("AGENT_SCOPE_VIOLATION");
  });
});

describe("infrastructure approval", () => {
  it("needs no approval for a normal change", () => {
    const repo = makeRepo();
    repo.commit({ "src/app.ts": "export {};\n" });
    expect(repo.check()).toEqual([]);
  });

  it("fails an infrastructure change with no approval", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expect(repo.check()).toHaveLength(1);
  });

  it("fails a branch that writes the approval it uses", () => {
    const repo = makeRepo();
    repo.commit({ [INFRA_DOC]: approval(), [MIGRATION]: "select 1;\n" });
    expect(repo.check()).toHaveLength(1);
  });

  it("fails self-approval in an earlier commit of the same branch", () => {
    const repo = makeRepo();
    repo.commit({ [INFRA_DOC]: approval() }, "docs: Adrian approved this");
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expect(repo.check()).toHaveLength(1);
  });

  it("fails self-approval merged only into the local main", () => {
    const repo = makeRepo();
    repo.git("checkout", "-q", "main");
    repo.commit({ [INFRA_DOC]: approval() });
    repo.git("checkout", "-q", "-b", "next");
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expect(repo.check()).toHaveLength(1);
  });

  it("fails when main approves another scope", () => {
    const repo = makeRepo({ [INFRA_DOC]: approval({ scope: "supabase/migrations/other.sql@new" }) });
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expect(repo.check()).toHaveLength(1);
  });

  it("does not accept a folder or wildcard as a scope", () => {
    for (const scope of ["supabase/migrations/", "supabase/migrations/*", "*", MIGRATION]) {
      const repo = makeRepo({ [INFRA_DOC]: approval({ scope }) });
      repo.commit({ [MIGRATION]: "select 1;\n" });
      expect(repo.check()).toHaveLength(1);
    }
  }, 30_000);

  it("passes when main already approves this scope", () => {
    const repo = makeRepo({ [INFRA_DOC]: approval() });
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expect(repo.check()).toEqual([]);
  });

  it("reports only the part that main does not approve", () => {
    const repo = makeRepo({ [INFRA_DOC]: approval() });
    repo.commit({ [MIGRATION]: "select 1;\n", [WORKFLOW]: "name: other\n" });
    expect(repo.check().map((v) => v.file)).toEqual([WORKFLOW]);
  });

  it("accepts an approval that reached main after the branch was cut", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.git("checkout", "-q", "main");
    repo.commit({ [INFRA_DOC]: approval() });
    repo.setOriginMain();
    repo.git("checkout", "-q", "feature");
    expect(repo.check()).toEqual([]);
  });

  it("ignores a matching approval on main when the branch edits the file", () => {
    const repo = makeRepo({ [INFRA_DOC]: approval() });
    repo.commit({ [INFRA_DOC]: `${approval()}\nedited\n`, [MIGRATION]: "select 1;\n" });
    expect(repo.check()).toHaveLength(1);
  });

  it("spends an approval for an existing file once that file changes on main", () => {
    const repo = makeRepo();
    repo.git("checkout", "-q", "main");
    repo.commit({ [INFRA_DOC]: approval({ scope: `${WORKFLOW}@${repo.version(WORKFLOW)}` }) });
    repo.setOriginMain();
    repo.git("checkout", "-q", "-b", "first");
    repo.commit({ [WORKFLOW]: "name: first\n" });
    expect(repo.check()).toEqual([]);
    repo.setOriginMain();
    repo.git("checkout", "-q", "-b", "second");
    repo.commit({ [WORKFLOW]: "name: second\n" });
    expect(repo.check()).toHaveLength(1);
  });

  it("approves a major version bump by its exact from and to", () => {
    const manifest = (range) => JSON.stringify({ dependencies: { zod: range } });
    const repo = makeRepo({
      "package.json": manifest("^3.0.0"),
      [INFRA_DOC]: approval({ scope: "package.json dependencies zod ^3.0.0 -> ^4.0.0" }),
    });
    repo.commit({ "package.json": manifest("^4.0.0") });
    expect(repo.check()).toEqual([]);
    repo.commit({ "package.json": manifest("^5.0.0") });
    expect(repo.check()).toHaveLength(1);
  });

  it("needs Adrian, a real date, a link or quote, and a scope", () => {
    const count = (fields) => parseApprovals(approval(fields)).length;
    expect(count({})).toBe(1);
    expect(count({ source: '"Yes, add the rate limit table"' })).toBe(1);
    expect(count({ by: null })).toBe(0);
    expect(count({ by: "an agent" })).toBe(0);
    expect(count({ date: null })).toBe(0);
    expect(count({ date: "2026-02-31" })).toBe(0);
    expect(count({ date: "2999-01-01" })).toBe(0);
    expect(count({ source: null })).toBe(0);
    expect(count({ source: "approved in chat" })).toBe(0);
    expect(count({ source: '"ok"' })).toBe(0);
    expect(count({ scope: null })).toBe(0);
  });

  it("does not read examples, comments or fields spread over two sections", () => {
    expect(parseApprovals("```md\n" + approval() + "\n```\n")).toEqual([]);
    expect(parseApprovals(`<!--\n${approval()}\n-->\n`)).toEqual([]);
    const [heading, by, date, source, scope] = approval().split("\n");
    expect(
      parseApprovals([heading, by, date, "## Another", source, scope].join("\n")),
    ).toEqual([]);
  });

  it("finds no approvals when origin/main is missing", () => {
    const repo = makeRepo({ [INFRA_DOC]: approval() });
    repo.git("update-ref", "-d", "refs/remotes/origin/main");
    expect(approvedScopesOnMain(repo.dir).size).toBe(0);
  });

  it("offers no label, environment or base-branch way around the file", () => {
    const repo = makeRepo();
    mkdirSync(join(repo.dir, "scripts"));
    copyFileSync(CHECKER, join(repo.dir, "scripts/check-agent-scope.mjs"));
    repo.commit({ [MIGRATION]: "select 1;\n" });
    repo.git("update-ref", "refs/remotes/origin/feature", "HEAD");
    const event = join(repo.dir, "event.json");
    writeFileSync(
      event,
      JSON.stringify({
        pull_request: { labels: [{ name: "infra-approved" }], user: { login: "someone" } },
      }),
    );
    const { GITHUB_ACTIONS: _a, GITHUB_REPOSITORY: _r, ...env } = process.env;
    const run = (extra) =>
      spawnSync(process.execPath, [join(repo.dir, "scripts/check-agent-scope.mjs")], {
        cwd: repo.dir,
        encoding: "utf8",
        env: { ...env, GITHUB_EVENT_NAME: "", GITHUB_EVENT_PATH: "", ...extra },
      });
    for (const extra of [
      {},
      { AGENT_SCOPE_INFRA_APPROVED: "1" },
      { AGENT_SCOPE_BASE: "feature" },
      { GITHUB_BASE_REF: "feature" },
      { GITHUB_EVENT_NAME: "push" },
      { GITHUB_EVENT_NAME: "pull_request", GITHUB_EVENT_PATH: event },
    ]) {
      const result = run(extra);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(ERROR);
      expect(result.stderr).toContain(`${MIGRATION}@new`);
    }
  }, 30_000);
});
