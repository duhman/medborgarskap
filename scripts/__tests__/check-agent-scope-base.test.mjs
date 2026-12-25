import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  cleanEnv,
  DEPENDABOT,
  expectPass,
  expectUnresolved,
  expectViolation,
  git,
  makeRepo,
  MANIFEST,
  MIGRATION,
  SLOW,
  WORKFLOW,
} from "./agent-scope-repo.mjs";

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
