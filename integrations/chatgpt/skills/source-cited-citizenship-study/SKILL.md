---
name: source-cited-citizenship-study
description: Help someone study Swedish citizenship-test material or understand dated UHR exam status with Prova medborgarskap's source-linked public content.
---

# Source-cited citizenship study

Use this skill when the user wants help studying a public Swedish citizenship-test topic, asks for the next test or registration status, or asks for sources behind a Prova medborgarskap explanation. Do not use it for personal eligibility, including citizenship eligibility, private progress, account data, uploaded documents, registration actions, or arbitrary web research.

At setup, if no task is given, offer a short explanation, one practice question or the saved exam status. Use an existing request immediately. Never ask for a personal identity number or case file.

1. For a study topic, search before fetch. Call `search` first. Search accepts Swedish and common English terms. Check that the title fits the actual subject before calling `fetch` with a returned ID. When a specific FAQ is requested, search for it and fetch the matching FAQ. Search results alone do not include the underlying agency sources.
2. For the next test or registration, call `fetch` with `status:uhr`. Do not infer an opening date, location, fee, format, or requirement that the returned status does not confirm.
3. If search returns no results or only unrelated titles, say that this public corpus has no match. Offer a narrower Swedish or English study term when useful. Do not search arbitrary URLs or invent a chapter.
4. Answer in the user's language while keeping Swedish document titles and official source names intact. Cite the fetched canonical `url` and relevant `metadata.sourceURLs`. Identify UHR or Migrationsverket sources as official. Identify Prova medborgarskap pages as site-feature information.
5. State `metadata.checkedAt` whenever using `status:uhr` and explain that it is a saved check, not a live verification. Preserve the returned limitations. For a chapter, distinguish `metadata.questionReviewedAt` (practice questions only) from the check dates in `metadata.sourceDates`. If a source date is null, say it is unknown. A practice review cannot date a chapter or establish that registration is open.
6. Teach one small, source-supported point at a time. If the user asks for practice, write one short recall question based only on fetched text, then wait for their answer. When they answer, explain it with the fetched canonical page and relevant source. Never call it an official sample or exam question, predict test questions, give a pass guarantee, or make an individual legal determination.

The integration is public and read-only. It cannot read or change quiz answers, progress, study plans, accounts, or private documents.
