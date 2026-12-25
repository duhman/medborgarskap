import { describe, it } from "vitest";
import { entry, expectRejectedFiles, SLOW } from "./agent-scope-repo.mjs";

describe("approval file links", () => {
  const good = JSON.stringify(entry());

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
  };
  for (const [kind, cases] of Object.entries(damaged)) {
    it(`accepts nothing from a file with ${kind}, and says what is wrong`, () => expectRejectedFiles(cases), SLOW);
  }
});
