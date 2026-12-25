import { describe, expect, it } from "vitest";
import { APPROVALS_FILE, readApprovals } from "../check-agent-scope.mjs";
import {
  approvals,
  entry,
  expectRejectedFiles,
  expectViolation,
  makeRepo,
  MIGRATION,
  SLOW,
} from "./agent-scope-repo.mjs";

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
  const damaged = {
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
    it(`accepts nothing from a file with ${kind}, and says what is wrong`, () => expectRejectedFiles(cases), SLOW);
  }

  it("says so when main has no approval file", () => {
    const repo = makeRepo();
    repo.commit({ [MIGRATION]: "select 1;\n" });
    expectViolation(repo.run(), "cannot be read");
  }, SLOW);
});
