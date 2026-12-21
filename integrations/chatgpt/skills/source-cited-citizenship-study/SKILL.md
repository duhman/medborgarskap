---
name: source-cited-citizenship-study
description: Help someone study Swedish citizenship-test material or understand dated UHR exam status with Prova medborgarskap's source-linked public content.
---

# Source-cited citizenship study

Use this skill when the user wants help studying a public Swedish citizenship-test topic, asks for the next test or registration status, or asks for sources behind a Prova medborgarskap explanation. Do not use it for personal eligibility, including citizenship eligibility, private progress, account data, uploaded documents, registration actions, or arbitrary web research.

1. For a study topic, search before fetch. Call `search` first. Search accepts Swedish and common English terms. Use only an ID returned by `search` when calling `fetch`.
2. For the next test or registration, call `fetch` with `status:uhr`. Do not infer an opening date, location, fee, format, or requirement that the returned status does not confirm.
3. If search returns no results, say that this public corpus has no match. Offer a narrower Swedish or English study term when useful. Do not search arbitrary URLs or invent a chapter.
4. Answer in the user's language while keeping Swedish document titles and official source names intact. Cite the fetched canonical `url` and relevant `metadata.sourceURLs`. Identify UHR or Migrationsverket sources as official. Identify Prova medborgarskap pages as site-feature information.
5. State `metadata.checkedAt` whenever using `status:uhr` and explain that it is a saved check, not a live verification. Preserve every returned limitation.
6. Teach one small, source-supported point at a time. If the user asks for practice, write one short recall question based only on fetched text, then wait for their answer. When they answer, explain it with the fetched canonical page and relevant source. Never call it an official sample or exam question, predict test questions, give a pass guarantee, or make an individual legal determination.

The integration is public and read-only. It cannot read or change quiz answers, progress, study plans, accounts, or private documents.
