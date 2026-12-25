# Agent notes (Medborgarskap)

Public study app using Splice 84 and prerendered SEO routes. Vault SoT for pdfme checklists and ops live in obsidian-memory; link out instead of copying long ops prose here.

## Verify before merge

Canonical local gate. `verify` runs the whole chain in `package.json`: typecheck (app and api), the MCP and tutor runtime checks, lint with the agent-scope guard, route meta, the benchmark corpus check, unit tests, the ChatGPT package check, build, then the tutor-client, client-bundle, cascade and og-preview checks. `package-lock.json` is the only tracked lockfile today, and the one Dependabot and `ci.yml` read; `bun.lock` is not tracked.

```bash
npm ci
bun run verify
```

| Step | Script |
| ---- | ------ |
| Typecheck | `bun run tsc`, `bun run tsc:api` |
| Lint | `bun run lint:ci` |
| Unit tests | `bun run test` |
| Production build | `bun run build` |

**Local preview:** `bun run preview` serves `dist/` for a quick look, but it answers every route with the home HTML, so it is not Vercel-shaped; the browser checks start their own static server (`scripts/run-browser-checks.mjs`). `check:all` builds with the tutor flag and a placeholder analytics key, so rebuild before judging the production bundle.

**Accessibility:** Playwright axe on all routes, part of `npm run check:all`. The browser checks launch the installed Google Chrome, or the binary in `CHROMIUM_PATH` (`scripts/playwright-launch.mjs`); a Chromium downloaded by `playwright install` is not used.

**GitHub Actions:** CI (`ci.yml`) only runs when started by hand. The official-source check (`source-check.yml`) runs every Monday and opens or updates one issue when UHR, Migrationsverket or the PDF changes; read and close that issue. Before every merge run `npm run check:all` locally: verify, quotes against the PDF, then `scripts/run-browser-checks.mjs` (axe light/dark, Splice contrast, e2e) against a Vercel-like static server.

**End to end:** `npm run test:e2e` with `BASE_URL` set (add `CHROMIUM_PATH=...` to use a preinstalled Chromium); `check:all` does this for you. Do not point it at `vite preview`, which serves the home HTML for every route. It loads every sitemap route on a phone and a desktop viewport (console errors, hydration mismatches, horizontal scroll) and walks the study flows, including resume and offline.

**Hydration and chapter loading:** `src/main.tsx` hydrates the prerendered HTML, so a page's first client render must match the prerender. Read localStorage only through `useSyncExternalStore` with an empty server snapshot (`useProgressState()` in src/lib/progress.ts). Chapter questions load per chapter from `src/content/chapters/load.ts` (`useChapter`, `useAllQuestions`); `chapterMetaList` holds what lists and SEO need and must not import chapter files (content.test.ts checks intro and question counts stay in sync). `routeChapters` in the same file is the one list of chapters a page needs to hydrate; the prerender writes preload links from it. `npm run check:client-bundle` fails when those links, the lazy structured data or the tutor flag regress. `public/sw.js` keeps visited pages readable offline.

**Splice 84:** The release and edition are pinned in `.splice-84.json`. Read [docs/splice-84.md](./docs/splice-84.md) before changing typography, the shared controls or the preview. Keep the order `@layer theme, base, grundform, s84, site, components, utilities;`. The legacy layer is an empty ordering slot. The vendored Splice CSS declares its own layer. Put local CSS under `layer(site)`. `npm run check:cascade` checks the compiled order and rejects unlayered rules. Keep the existing contrast command `bun run test:grundform-contrast` for changes to the theme or chrome. It checks the ink action on both schemes and fails with `GRUNDFORM_CTA_CONTRAST`.

**Routes and sharing:** `src/routes/paths.ts` drives both routing and the module preload links generated in `scripts/prerender.mjs`. Give the page's named export, its file and the route id the same name. Import it in `src/routes/server.ts` for prerendering. Only the home page advertises an Open Graph video. All routes have a still image and an X large-image card. When source hashes change, review the photographic composition and rerender with `bun run record:og-preview`. Keep published immutable asset paths stable and give changed assets new names.

## Dual writers (Lovable and coding agents)

- This repo may receive commits from **Lovable** and coding agents (Claude Code, Codex, Antigravity) on shared branches. Merge `main` into the PR branch before push; never rebase or amend commits already on the remote PR head.
- Agents change app code via PR; do not edit `supabase/migrations/`, `drizzle/`, lockfiles, or `.github/workflows/` unless Adrian's approval is already in `docs/agent-scope-infra-approved.json` on `main` (format in `docs/agent-scope-infra-approved.md`), with the exact scope, the date and a link or quote of where Adrian gave it. Record it in its own PR first: a branch that edits that file cannot use it, and labels and environment variables approve nothing. Never write one Adrian did not give. The check cannot see who wrote it. The script cannot protect itself: a change to it, or to how it is run, needs its own review. The reviewer opens the link and checks that Adrian approved this change there.
- `npm run check:agent-scope` (also in `lint:ci`) fails with `AGENT_SCOPE_VIOLATION` when those paths change without an approval on `main`.
- Lockfile changes pass when the same PR changes the matching `package.json`; Dependabot PRs (identified by PR author `dependabot[bot]`, never by branch name) may change lockfiles and majors (not workflows or migrations). Guard tests live in `scripts/__tests__/check-agent-scope*.test.mjs` and run with the unit tests. If the PR base cannot be resolved, the guard fails with `AGENT_SCOPE_BASE_UNRESOLVED`; fetch `origin/main` (with `--unshallow` in a shallow clone) and run it again.

## House rules

- No em/en dash in user-facing copy (ASCII hyphen only).
- Never invent UHR exam dates; edit `src/config/status.ts` from official sources only.
- Not affiliated with UHR / Skolverket / Migrationsverket; keep disclaimer visible.

## Splice 84 link previews

Use `splice-84` and `real-object-media` for OG work. Keep the brand and short status on the left, the play button clear and one photographic object on the right. Show one physical action with a synchronized readout. The poster is frame zero of a silent five-second loop.

Set `SPLICE_84_ROOT` to the current Splice 84 checkout (normally `$HOME/projects/splice-84`). Read its `docs/link-preview-video.md`. Run `node "$SPLICE_84_ROOT/consumer/og.mjs"` against `splice-84.gate.json`. After reviewing changed media with `splice-84-critic`, run `node "$SPLICE_84_ROOT/consumer/og.mjs" --install` to refresh the generated build check. Commit it with the reviewed files. Verify served metadata and bytes with `node "$SPLICE_84_ROOT/consumer/previews.mjs" --profile splice-84.gate.json`.
