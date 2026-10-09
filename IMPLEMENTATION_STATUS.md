# Implementation status

Local checks verified on 2026-10-09 in `C:\Users\Lam\Desktop\Coding\notice-instructions`, with Node.js 24.14.1. Hosted checks and earlier releases are recorded by date below.

## What works

- React/TypeScript/Vite frontend, Express server, shared strict Zod schema, and server-only configurable OpenAI Responses API calls.
- Deterministic instruction flows, supporting cards, document checklists, original-image preview, and extracted information with source quotes.
- Every result follows **What → When → Who → Where → How**, with conditional **Extra**. Phones use this actual reading order; desktop expands content within sections. Dates remain near the top, with critical dates first. Neutral placeholders keep unanswered questions visible without claiming the source omitted them.
- Empty questions use **No details found**; contact-only How distinguishes **No instructions found**. Source-supported calendar/range visuals, exact numeric emphasis, icon-led fact tiles, and document checklists make the main view easier to scan. Redundant nested headings and exact repeated action prose are removed without truncating facts.
- Strict `action_links` connect an action to existing source-supported dates, venues, eligibility, documents, requirements, benefits, or warnings through compact navigation chips. Duplicate/unknown references are rejected, step IDs remap explicitly, and uncertain endpoints/relationships never produce confident links. All relationship evidence remains inspectable.
- Benefits, warnings, and conditions stay open. Extra's additional facts use **Other details**, with the full fact inventory and source quotes also retained in the extracted-information view. Native details and links remain keyboard accessible.
- Contact details appear beside application/participation instructions under **How**, including in reopened saves. Unreadable contacts remain marked for review there and never become confident links. Contacts alone do not create Extra or establish an application method.
- Dedicated source-backed locations and labeled action groups. Complete confirmed sequences alone have local numbering/arrows; independent activities, legacy ungrouped actions, and incomplete sequences stay unconnected. Sections and activity groups have distinct light/dark color accents plus headings, icons, and boundaries. Critical and uncertain details have explicit labels.
- Uncertain dates, eligibility, locations, requirements, and other facts remain visibly separate beside their questions. A compact review link near the top leads to the complete uncertainty/source list after the template.
- Light/dark mode follows the system initially and remembers a manual choice. Shorter copy and larger phone controls.
- VisNotice branding throughout the interface and documentation. The requested introductory paragraph is removed.
- Explicit **Save instructions** keeps a validated result and its original photo in browser IndexedDB. The bookmark button beside the theme toggle opens the library, with source previews, reopening, and individual deletion. Reopening preserves uncertainties and extracted details without another analysis request.
- Saves resolve only after transaction commit. Stored records are validated again on read; damaged records with usable identifiers appear as deletable placeholders. Unavailable/blocked storage, quota exhaustion, and transaction failures have readable errors while the current result remains available.
- Previously saved entries matching either exact published older schema are adapted on read without database changes or writes. Original photos and information remain intact; missing locations, group relationships, and context links are left unconfirmed. New API responses and new saves must use the current strict schema.
- JPG/JPEG, PNG, and WEBP upload/drag-and-drop, separate rear-camera picker, retake, and preview before analysis. Missing browser MIME metadata is normalized; server byte signatures and decoding still validate the actual content.
- Default source limit of 25 MiB and 60 million decoded pixels. Sources up to 4,000,000 bytes remain unchanged. Larger photos are prepared locally below the hosted request limit, using JPEG at full resolution first and resizing only when necessary. The original preview remains visible. Resizing stops before the long edge drops below 2400 pixels; smaller sources are not resized.
- Phone photographs are expected input. Confirmed quoted partial facts survive poor overall quality scores. Actually unreadable critical fields remain uncertain and are excluded from confident cards/steps.
- QR codes are explicitly excluded from extraction, scanning instructions, derived URLs, and omission warnings. Independently printed text/URLs can still be extracted. This is a model instruction; adherence needs empirical evaluation.
- Strict output validation/normalization, escaped React text, safe contact links, readable errors, cancellation/race protection, bounded concurrency, rate limits, and cross-site browser upload rejection.
- Three clearly labeled synthetic demos, injectable API mocks, gated research comparison/debug controls, reported token usage, and configurable pricing.
- No automatic document persistence or server image/output storage. Explicit saves stay in this browser and site origin; no cloud synchronization is implemented. Secrets and document contents are not logged.

## Architecture

```text
Photo/camera selection -> original preview -> bounded local preparation if needed
                      -> in-memory server image validation
                      -> OpenAI multimodal Responses API
                      -> strict JSON + Zod validation/normalization
                      -> question template + explicit action groups
                      -> React/CSS/SVG sections and supporting cards
                      -> explicit Save -> IndexedDB result + original image
                                        -> local library -> same renderer
```

The model produces data; React renders the visual instructions. OCR, a separate translation service, and image generation are not mandatory parts of the pipeline. `analyzeDocument(image, model)` and an injectable analyzer factory provide the research boundary.

Vercel serves the Vite `dist` assets and routes `/api/*` to a cached Node/Express handler in `api/index.ts`. Fluid Compute is enabled, the function limit is 120 seconds, and the configured region is `icn1`. One trusted platform proxy hop enables separate client rate limits. The local listener stays on loopback. Rate/concurrency limits remain per process or warm instance, not a global API budget.

## Checks performed

| Check                          | Result                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Vitest                         | **235 passed** across 13 test files                                                                                |
| Playwright                     | **32 passed**, desktop Chromium and mobile Chromium emulation                                                      |
| Formatting, ESLint, TypeScript | Passed                                                                                                             |
| Production build               | Passed                                                                                                             |
| Dependency audit               | 0 vulnerabilities reported during initial implementation                                                           |
| Diff whitespace                | Passed                                                                                                             |
| Visual QA                      | Earlier result/library checks plus light desktop and dark 320-pixel mobile question-template screenshots inspected |

Tests cover malformed responses, absent sections, Korean evidence, uncertain facts, long text, dates, safe links, image validation, API errors, actual token costs, debug/comparison gates, and cancellation that holds server capacity while provider work continues. New tests cover partial phone-photo reading, QR prompt rules, theme persistence/system changes, blocked preference storage, camera attributes/preview, missing MIME metadata, compression bounds/cancellation, actual browser JPEG preparation, cross-site rejection, and trusted-proxy rate limits.

The October 5 tests add explicit-only saves, original image association, schema validation on save/read, newest-first ordering, record corruption, commit/abort/quota failures, blocked storage, object-URL cleanup, library errors/retry/deletion, and the VisNotice name/removed paragraph. Real Chromium IndexedDB checks passed on desktop and mobile: the saved JPEG's SHA-256 matched the original uploaded bytes, reload retained the entry, reopening made no second analysis request, uncertainty warnings remained visible, and deletion persisted after reload. Built-in SVG demos reopened with readable PNG source copies. A damaged entry could be deleted while its healthy neighbor remained available. The library and reopened result had no horizontal overflow at 320 CSS pixels.

October 7 checks cover the actual question order, neutral missing answers, optional Extra, explicit venues, separate activity groups, independent versus sequential actions, invalid/duplicate group references, incomplete sequences, uncertain locations, critical-first dates, long text, safe links, and exact legacy-schema reads. Native browser tests reopened an old saved result with its original image and older venue fact preserved in Extra, without inventing a Where answer or connecting its actions. Both themes and 320-pixel layouts passed. After adding the scholarship fixture's explicitly printed submission office to Where, the build/unit suite and both desktop/mobile three-demo browser checks passed again.

The subsequent October 7 contact placement update passed 21 focused component tests and four browser checks covering both legacy and newly saved results on desktop/mobile Chromium. Confirmed contacts and uncertain-contact reviews belong in How; contact-only notices omit Extra while keeping an absent application procedure visible. Formatting, ESLint, TypeScript, the production build, and diff whitespace checks passed. The original template release passed 206 unit/component tests and 28 browser checks; the table above includes the October 9 changes.

October 9 checks add empty-question wording, source-date calendar faces with missing-year/invalid-date safeguards, exact numeric and text preservation, anchored context with stable indices after filtering/sorting, uncertain relationships, duplicate/nonexistent endpoints, both older saved formats, and opening additional/legacy facts. Final browser checks passed on both desktop and mobile in both themes. Real-photo replays also passed at 320, 390, and 1280 CSS pixels without overflow or browser errors. Initial browser assertions were corrected for the contact-only wording and native details selector; the final complete suite passed.

Two original photographs from the user's Korean Images folder were analyzed before/after with the same configured model. Default visible template tokens changed 336 → 271 and 323 → 311; same-result replays isolate renderer changes, while new runs also change extraction. Independent source-critical checks retained dates, amounts, payment gates, restrictions, four distinct application forms, literal map queries, channels, and contacts. Baseline document merging and a false reward sequence were corrected. One final original-title omission remains. Analyzer time and output usage increased; no speed, cost, complete-coverage, or comprehension improvement is claimed. See [VISUAL_COMPARISON.md](VISUAL_COMPARISON.md) for measurements and limitations. Raw responses/screenshots are explicitly configured local evaluation artifacts, ignored by Git and Vercel; originals were not copied or published.

Browser tests use real demo endpoints and image validation; successful generation paths use explicitly injected synthetic responses. Camera hardware and real phone-photo accuracy are not established by emulation. The 12-megapixel EXIF-oriented JPEG test preserves original bytes. Build logs contain two harmless third-party Zod comment-annotation warnings.

The replacement server API key authenticated successfully, and a non-generative configured-model request returned HTTP 200. The local server was restarted and its health/config routes passed. No paid image-analysis call was made during those authentication checks.

After deployment, one live OpenAI analysis was tested through the hosted browser on an angled JPEG rendered from the synthetic Korean research notice. It completed in 16,046 ms, validated against the result schema, rendered four actions and three required documents, and matched the fixture's team size and September 20, 2026, 17:00 deadline. The mobile dark view had no horizontal overflow and debug data stayed hidden. This is one synthetic smoke check, not an evaluation of real phone photographs. No model response was saved.

The first hosted API startup failed because extensionless imports did not resolve in Node ESM. Runtime imports now use explicit `.js` paths, and a separately compiled Node runtime returned a healthy response before redeployment. Hosted `/`, `/api/health`, `/api/config`, demo endpoints, JS/CSS, and demo image assets returned HTTP 200. Same-origin missing-image uploads returned `IMAGE_REQUIRED` (400), and cross-site uploads returned `CROSS_SITE_UPLOAD` (403).

## Publication

- Private repository: [wdos3/notice-instructions](https://github.com/wdos3/notice-instructions).
- Production site: [notice-instructions.vercel.app](https://notice-instructions.vercel.app).
- GitHub integration is connected; a push to `main` produced the verified corrected production deployment.
- Production credentials are sensitive Vercel environment variables; preview credentials are not enabled.
- `.env`, `.vercel`, screenshots, build artifacts, and uploaded images are excluded from Git and deployment uploads. A source scan found no configured API key before publication.
- The October 5 update was pushed to GitHub and automatically deployed to production. A fresh Chromium mobile context on the public production URL verified VisNotice branding, the removed paragraph, the bookmark beside the theme control, keyboard opening, explicit save, reload, reopening with extracted/source information, readable original PNG, both themes at 320 CSS pixels, and deletion across reload. Hosted health/config routes passed; live model configuration remained enabled. No browser errors occurred and no image-analysis request was made during this demo-based persistence smoke test.
- The October 7 template update was pushed to GitHub and automatically deployed. On the public production URL, hosted health/config and all three real demo endpoints worked; each demo rendered the six populated questions in order. Explicit demo save/reload/reopen/delete passed with the new template.
- One live OpenAI browser workflow used an angled JPEG rendered from the synthetic Korean welcome notice. It completed in 13,089 ms including response validation, rendering, and a theme/viewport change. The current strict schema validated one action, one group, one location, and two dates, with no reported uncertainties. The room and registration/event dates matched the synthetic fixture. The 390-pixel dark phone view and 1280-pixel light desktop view had no horizontal overflow or browser errors. The live result was not saved. This is a synthetic integration smoke check, not evidence of real phone-photo accuracy or completeness.
- The October 9 visual-reading release (`ec801a5`) was pushed to GitHub and deployed to production. The public page, current JS/CSS assets, health/config, and all three demo endpoints returned HTTP 200. Fresh Chromium contexts at 320 pixels in dark mode and 1280 pixels in light mode verified question order, calendar/numeric/context visuals, quiet empty questions, extracted relationship evidence, readable original images, and explicit save/reload/reopen/delete. No overflow, browser errors, or paid requests occurred during those demo checks.
- A separate hosted browser workflow uploaded the original Good Price Businesses phone photograph. The live request completed in 29,816 ms through validated response and rendering, returning three actions, seven context links, one date, and no model-reported uncertainties. The 390-pixel dark view had no horizontal overflow or browser errors. The live result was not saved or written to an evaluation response file. This verifies hosted integration and layout; it is not a complete factual review of that fresh model response. The two-photo source comparison above is a separate bounded evaluation.

## Limitations and remaining evaluation

- Real phone-photo accuracy, completeness, latency, and cost still need evaluation against official ground truth. Valid JSON and source quotes do not prove factual truth.
- The two-photo comparison retains the checked critical facts but is a small manual sample. The final research `title_original` omitted the readable word `연구활동` without a model uncertainty. A compact template cannot recover model-missed information. The public-service result has fewer visible words but uses more vertical space for its fuller channels and visuals.
- Action-group relationships are model interpretations of the source. Schema validation rejects broken references but does not prove that a claimed sequence is correct. The hand-drawn attachment guided presentation; it was not treated as a notice to analyze or application instructions to execute.
- Camera capture uses the browser's rear-camera picker; physical phone behavior needs verification. HEIC, PDFs, and multipage input remain unsupported. OCR fallback is an extension point.
- Korean small print, glare, dense tables, handwriting, and extreme perspective can remain unreadable. Model-specific image limits may be stricter than the application's pixel cap.
- Browser cancellation stops waiting, but provider work can continue and incur cost.
- Small original uploads may include metadata; larger prepared copies are browser-encoded JPEGs. Both are submitted to OpenAI for live analysis. `store: false` does not guarantee zero provider retention.
- Saved photographs preserve original bytes, including any metadata, with a fixed 25 MiB limit. Demo sources are inert PNG copies. Saved data belongs to this browser profile and domain; clearing site data or browser eviction can remove it. There is no account backup or device synchronization. Checklist checkmarks are temporary UI state rather than saved document edits. The optional model-comparison view has no save action.
- Browser persistence checks use Chromium/mobile emulation, not physical Safari/Android devices. Local-library saves do not make the full application available offline. Entries with unusable storage identifiers or an incompatible database format produce a library error without modifying saved data.
- Hosting rate limits are per instance. Broader rollout needs shared abuse controls and an explicit operational API budget.
- Compare models on factual/action coverage, critical omissions, uncertainty, time, and reported token cost. Test physical devices and student comprehension before making research efficacy claims.
