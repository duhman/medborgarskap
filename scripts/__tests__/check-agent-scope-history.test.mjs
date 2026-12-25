import { describe, expect, it } from "vitest";
import { APPROVALS_FILE } from "../check-agent-scope.mjs";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  approvals,
  approve,
  expectPass,
  expectViolation,
  makeRepo,
  MANIFEST,
  MIGRATION,
  SLOW,
  WORKFLOW,
} from "./agent-scope-repo.mjs";

describe("check-agent-scope as main and the branch change", () => {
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
