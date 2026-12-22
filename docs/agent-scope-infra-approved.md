# Infrastructure approvals

Only Adrian can approve an infrastructure change. Approvals are kept in [`agent-scope-infra-approved.json`](./agent-scope-infra-approved.json). `npm run check:agent-scope` reads that file from `main` on GitHub, so an approval counts once it is merged there and stops counting when it is removed. A branch that edits, renames or deletes the file cannot use any approval in it.

Get Adrian's answer first. Then add an entry in a pull request of its own:

```json
[
  {
    "approvedBy": "Adrian",
    "date": "2026-12-22",
    "link": "https://example.com/where-adrian-approved-it",
    "scopes": ["supabase/migrations/20261222100000_example.sql@new"]
  }
]
```

Every entry needs `approvedBy`, `date`, `scopes` and either `link` or `quote` with Adrian's exact words. When the check fails, it prints the exact scopes to use. The part after `@` is the last commit on main that touched the file, or `new` for a file main has never had. An approval is therefore spent when its change lands.

The check cannot tell who wrote or merged an approval, because agents commit under Adrian's name. Never add one that Adrian did not give. The reviewer opens the link, or finds the quoted words, and checks that Adrian approved this change there.

The script also cannot protect itself. A change to `scripts/check-agent-scope.mjs`, or to how it is run, needs its own review.

## Older records

The text below predates these rules. It is kept as history and approves nothing.

# Infra change approved: GitHub Actions turned off

2026-10-25: Adrian asked that nothing runs on GitHub Actions (no budget for CI minutes). `ci.yml` and
`source-check.yml` now only run when started by hand (`workflow_dispatch`). Every check runs locally
before merge with `npm run check:all`.

## 2026-10-30: weekly source check back on

Adrian asked for the weekly official-source check to run again. `source-check.yml` now runs every
Monday at 05:17 UTC and still by hand. The repository is public, so the minutes are free. `ci.yml`
stays manual; `npm run check:all` remains the gate before merge.
