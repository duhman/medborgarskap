# Prova medborgarskap ChatGPT package

This is the portable Agent Plugins package for Prova medborgarskap's public, read-only study-material service. It is separate from the MCP implementation so the submitted archive contains no repository code, credentials or user data.

## Guided setup

Adds a choice of study, practice or exam status. Filters unrelated search hits and distinguishes practice-question review dates from agency checks. The listing uses English base text and a Swedish translation in the package. Check setup in a new conversation and with an existing question. The latter should go straight to the requested task. The hosted tools and their access permissions are unchanged.

## Included files

- `plugin.json` is the portable plugin manifest and OpenAI presentation metadata.
- `mcp.json` configures one public, unauthenticated Streamable HTTP endpoint: `https://provamedborgarskap.se/api/mcp`.
- `assets/icon.png` is the public site icon.
- `skills/source-cited-citizenship-study/SKILL.md` guides source-cited study help.
- `skills/source-cited-citizenship-study/agents/openai.yaml` declares that skill's public MCP dependency.

The service exposes two read-only tools:

- `search({ query })` searches public chapter summaries, FAQs and the dated UHR exam status from Swedish or common English study terms, then returns no more than ten document IDs, titles and canonical URLs.
- `fetch({ id })` returns one allowlisted public chapter, FAQ or status record with its text, canonical URL, source URLs and publishers, source check dates where present, and limitations. Exam guidance cites UHR or Migrationsverket; feature help cites Prova medborgarskap.

`fetch` never accepts URLs. The service has no accounts, quiz answers, progress, private documents, or write tools. It cannot decide whether a person qualifies for citizenship or must take the test. Dates and requirements can change, so users must check the linked official UHR or Migrationsverket source before acting.

For questions about the next exam or registration, fetch `status:uhr` and include `metadata.checkedAt`. The date records when the site checked the linked sources. Direct readers to UHR for changes since that check. The bundled skill tells ChatGPT to search before fetching a study topic, provide the answer in the user's language, cite the canonical page and official sources, and keep personal eligibility outside the workflow.

## Privacy

The published [privacy policy](https://provamedborgarskap.se/integritet#chatgpt) describes the actual tool inputs and outputs, processing purposes, recipients, retention and controls. Vercel processes requests; public results return to the calling assistant provider. Query and result content is not written to an application database or analytics. In-memory abuse-protection records expire after one minute. Vercel's Hobby runtime-log window is one hour; this does not promise deletion of all separate provider security/legal records. Disconnecting the app stops future calls; chat deletion is controlled separately by the assistant provider. Website study data stays browser-local. MCP calls do not use website analytics.

## Review evidence

The [walkthrough](https://provamedborgarskap.se/integrations/chatgpt/review-1.0.0.html) shows the original ChatGPT tool workflow. To verify version 1.3.0, search for `human rights` and fetch the first result, then search `free practice without an account` and fetch the relevant practice page, then search `next citizenship test` and fetch `status:uhr`. Check that the results retain the canonical page, UHR sources, saved check date and limitations. The original recording predates the bundled skill.

## Local checks

Run the structural package gate:

```sh
npm run check:chatgpt-package
```

Run the deployed MCP protocol smoke after deployment:

```sh
npm run check:mcp -- https://provamedborgarskap.se
```

The first command validates the local manifest, package inventory, icon, endpoint declaration, review coverage, and absence of credential-like fields. The second checks JSON-RPC initialization, both tools, structured data, source metadata, invalid input, write-tool rejection, hostile-origin rejection, and the POST-only boundary. Neither command claims that ChatGPT has approved, published, or listed the plugin.

## Build the upload archive

```sh
npm run package:chatgpt
```

The archive is built under ignored `dist/chatgpt/` from an explicit allowlist. It never uses `zip -r` on the repository. The archive contains only:

```text
plugin.json
mcp.json
README.md
assets/icon.png
skills/source-cited-citizenship-study/SKILL.md
skills/source-cited-citizenship-study/agents/openai.yaml
```

## Submission sequence

1. Run every positive and negative review case against the deployed MCP endpoint and retain the real outputs.
2. Follow the current ChatGPT publisher flow for any domain verification. Publish only the exact public challenge requested by the provider.
3. Create a developer-mode plugin with `https://provamedborgarskap.se/api/mcp`, choose no authentication, and verify both tools in a new chat.
4. Upload the generated archive through the current ChatGPT plugin submission flow. Submission, approval and directory listing are separate outcomes.
