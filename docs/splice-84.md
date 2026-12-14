# Splice 84 for Medborgarskap

The study pages use the [Splice 84 v3.1.0 release](https://github.com/duhman/splice-84/releases/tag/v3.1.0) with the stock `svenska-vardag` edition in reading mode. The scope is the root HTML element. It follows the device colour scheme. The pin and rendered checks live in [the release declaration](../.splice-84.json) and [the consumer profile](../splice-84.gate.json).

## Interface

The chapter text and real links are available in the prerendered document. Keep questions, radio groups, checkboxes, ranges, disclosure elements and navigation on their native HTML semantics. The project already uses these controls and Tailwind 4. Adding a separate component registry would duplicate them. Reference the release's native parts, keep application rules in the site layer, and leave the vendored CSS unchanged. See [the cascade instructions](../AGENTS.md).

The audio element fetches the UHR recording on demand. A native player remains available without scripts or when playback fails. The service worker saves same-origin assets and visited pages. It never stores the external audio or PDF.

## Assets

Set `SPLICE_84_ROOT` to an installed checkout of the matching design system. Compare the release, then restore the application dependencies with `npm ci`. The two shared style sheets and Archivo italic are direct copies. The upright variable Archivo has a Latin subset for the Swedish and English text. Keep its axis range, layout features and licence. Plex Mono uses the Latin files from the locked Fontsource dependency. Font-face metrics live in [fonts.css](../src/styles/fonts.css).

```sh
cmp "$SPLICE_84_ROOT/dist/core.css" src/styles/splice-84/core.css
cmp "$SPLICE_84_ROOT/dist/editions/svenska-vardag.css" src/styles/splice-84/svenska-vardag.css
cmp "$SPLICE_84_ROOT/dist/fonts/archivo-italic.woff2" src/styles/splice-84/fonts/archivo-italic.woff2
uv run --with 'fonttools==4.69.1' --with 'brotli==1.2.1' pyftsubset \
  "$SPLICE_84_ROOT/dist/fonts/archivo.woff2" --flavor=woff2 \
  --output-file=src/styles/splice-84/fonts/archivo.woff2 \
  --unicodes='U+0000-00FF,U+0131,U+0152-0153,U+0178,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2190-2199,U+2212,U+2215,U+FEFF,U+FFFD' \
  --layout-features='*' --name-IDs='*' --name-legacy --name-languages='*'
```

## Verification

Run the repository checks in [AGENTS.md](../AGENTS.md). Rebuild without the test flags before capturing screens or measuring performance. Point the consumer gate at a server that returns the correct HTML for each route. For production set `BASE_URL=https://provamedborgarskap.se`. The preload below selects installed Chrome with sandboxing. The other engines require the release's Playwright Firefox and WebKit.

```sh
npm run build
node "$SPLICE_84_ROOT/consumer/lint.mjs" src
node --import ./scripts/splice-chrome.mjs "$SPLICE_84_ROOT/consumer/gate.mjs" \
  --profile "$PWD/splice-84.gate.json" --base-url "$BASE_URL" --engines chromium,firefox,webkit
```

Check the first viewport and full page on a phone and desktop, both colour schemes, keyboard focus, both quiz outcomes, playback and an offline reload. Give the screenshots and the release rubric to a fresh independent reviewer. Keep its verdict separate from the automated results.

## Link previews

The home page advertises a five-second silent H.264 recording of the interactive sample question. Other pages use the still. All X cards use the still. The recorder opens the production build in Chrome, frames the live component with [capture-only styles](../scripts/og-preview/capture.css), chooses an answer, and resets it. Only the recorder needs FFmpeg with the zscale filter. It checks the rendered cap heights and stores the source hashes beside the video.

```sh
npm run build
npm run record:og-preview
npm run check:og-preview
npm run check:og-preview-gates
npm run build
```

Keep existing immutable paths available to old links. When the pixels change, choose a new versioned filename for the poster and video and update the metadata, tests, recorder and profile together. Check the actual public URL after publishing. On macOS, the current Splice preview checker also exercises LinkPresentation.

```sh
node "$SPLICE_84_ROOT/consumer/previews.mjs" --profile "$PWD/splice-84.gate.json" --native
```

The native check is a macOS result. Message clients can choose a static card and cache older previews independently.
