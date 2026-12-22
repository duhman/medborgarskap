# Infrastructure approvals

Only Adrian can approve an infrastructure change. `npm run check:agent-scope` reads this file from `origin/main`, so an approval counts once it is merged there. A branch that edits this file cannot use any approval in it.

Get Adrian's answer first. Then add a section like this one in a pull request of its own:

```md
## What changes and why

- Approved by: Adrian
- Date: 2026-12-22
- Source: an https:// link to where Adrian said it, or "Adrian's exact words in quotes"
- Scope: `supabase/migrations/20261222100000_example.sql@new`
```

All four fields are needed. Repeat the `Scope` line for each file. When the check fails it prints the exact scope lines to use. The part after `@` is the file's version on main, or `new` for a file main does not have, so an approval for an existing file is spent when the change lands.

The check cannot tell who wrote or merged an approval, because agents commit under Adrian's name. Never add one that Adrian did not give. Whoever reviews the approval opens the source and confirms it.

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
