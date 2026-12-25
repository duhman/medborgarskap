import { describe, expect, it } from "vitest";
import {
  APPROVALS_FILE,
  evaluateScope,
  findMajorDependencyBumps,
  forbiddenReasonForPath,
  readApprovals,
} from "../check-agent-scope.mjs";
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  approve,
  CHECKER,
  entry,
  expectPass,
  expectViolation,
  makeRepo,
  MANIFEST,
  MIGRATION,
  SLOW,
  WORKFLOW,
} from "./agent-scope-repo.mjs";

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
});

describe("this repository", () => {
  it("has a valid approval file", () => {
    const text = readFileSync(join(dirname(CHECKER), "..", APPROVALS_FILE), "utf8");
    const listed = JSON.parse(text).flatMap((item) => item.scopes);
    expect(readApprovals(text)).toEqual({ scopes: listed, problem: null });
  });
});
