# VisNotice implementation plan

## November 19: local cropping and straightening

Prepare detector and overview uploads on-device before their model requests. Use bounded background edge analysis to crop/rectify a dominant light page only when all four boundaries and a uniform surround are clear. Reject outside captions, clipped pages and ambiguous boards. Correct camera tilt only when several independent long edges agree; trim only nearly uniform empty borders with a safety margin. Keep the original framing otherwise. Retain original files, map detector coordinates back to upright source pixels, and preserve the established full-reading/save/camera contracts. Use native canvas/worker processing without an extra service, library or model request.

Test known rotations, perspective corners, faint border marks, outside content, coordinate mapping, cancellation, retained originals and real browser uploads. Compare all eight supplied photos and their 32 retained crops locally. Use exactly four approved, non-retried model calls for paired board and overview checks, preserving raw outputs and inputs. Report geometry separately from extraction quality, including regressions and omissions; retain private photos and results only in the ignored evaluation directory.

## November 19: useful readings despite small overlaps

Base retake suggestions on consequential missing information, rather than complete paper edges or a boundary-confidence threshold. Keep the separate strictly-greater-than-95% rule for inferred readings. Let a closer reading explicitly clear a tentative detector warning, preserve legacy responses that omit this decision, and keep readable facts/details usable alongside any remaining suggestion. Align detection, overview and full-reading instructions; retain genuine unreadable-photo handling and targeted replacements.

Verify low-confidence boundaries, cleared/legacy/material-field warnings and readable/unreadable browser flows without new private-photo model calls. Explain the current pipeline accurately: orientation-aware original-pixel rectangular crops follow the initial model detector; automatic perspective straightening is not implemented. Conditional local edge detection and four-corner rectification merit a separate raw-versus-prepared comparison before adoption, particularly for overlapping or joined posters.

## November 19: photo-batch request allowance

Give poster detection and overview readings their own configurable 40-request minute allowance, sized for the supported three photos with twelve posters each. Keep the detail/profile allowance at ten, and retain shared concurrency, daily call and budget controls. Apply the same stage-specific limits to HTTP admission and local/shared provider guards. Preserve manual resumption after a genuine rate-limit pause and clear the stale pause message when the user resumes. Reproduce a full simulated batch, test limit boundaries and both guard backends, then verify existing flows and the hosted release without extra private-photo model calls.

## November 19: compact phone overview cards

Replace the large overview presentation with a small priority/topic header, poster thumbnail/title, at most three icon-led date/time/location facts, and a short inline explanation of the priority. Retain impact text for important notices and omit nonessential paragraphs where key facts suffice. Remove the dedicated “Why this level?” disclosure and repetitive filename/eligibility/participation boilerplate. Keep source images, quotations, reading warnings, retakes and explicitly labeled inferences accessible independently of the priority explanation. Preserve ranking, filtering, cached details and the collapsed skipped group; collapse filter controls initially to save phone space.

Use optional source-linked compact facts on the existing overview result, required for fresh model output and bounded to one date, time and location. Values reference existing quoted points; reject unsupported years, invalid references and mismatched date/time pairs. Existing readings retain an honest icon-led sentence fallback without guessing how to split their prose. Do not add requests or dependencies. Compare phone card dimensions and layouts with retained real readings, check date/time/location linking and absent/uncertain fields, then run focused and full checks plus desktop/mobile visual review. Publish to the existing GitHub/Vercel project and verify the hosted build and flow.

## November 19: multiple posters per photo

Accept at most three original photos (75 MiB total). Detect up to twelve distinct poster regions per photo with a bounded structured vision request sharing existing overview request, concurrency and spending controls. Crop from upright original pixels locally, then use the existing independent overview/ranking/detail workflow per crop. Retain source-photo association and visible crop previews. Group clearly continuous multi-sheet notices; keep repeated printed posters as separate regions. Disclose additional posters beyond the bound.

Keep useful results when a photo or region needs a retake. Provide replacement of just the affected poster, or replacement of a whole original photo with clear scope. Fail closed on invalid coordinates and detection failures; never send an unsplit board to the single-notice reader. Apply strict greater-than-95% estimated confidence to any explicitly labeled inferred readings; keep these separate from quoted facts and ranking evidence. Confidence is a model estimate, not a calibrated guarantee. Preserve independent personal relevance, eligibility and reading warnings.

Verify scene bounds, EXIF-aware crops, cancellation/removal/replacement, three-photo limits, independent failures and ranking, server guards and inference thresholds. Run existing checks and desktop/mobile browser tests on a frozen build. Evaluate the supplied real bulletin-board images privately, inspect actual crops, and report live-model limits separately from fixture tests.

## November 1: optional personal relevance

Add an initially blank profile in Settings: optional category preferences, study level, free text and editable goal rules. Save preferences on this device, with explicit storage errors and a clear action. Interpret text sends only the submitted note through a bounded server-side structured-output call; suggestions remain editable drafts until Apply. Manual goals and categories work without API access. Preserve the existing model, appearance preferences and saved notices.

Keep extraction independent of the profile. Add optional source-supported relevance metadata (topics, audience study levels/scope, other eligibility conditions, optional-opportunity scope and funding). The model request requires it; older results without it remain valid and conservative. Validate references and quotations against confirmed canonical evidence. Extend the existing classifier with a versioned, inspectable policy: confirmed priority matches can raise eligible opportunities; partial/unknown matches remain potential; green requires a reliable whole-notice exclusion or explicitly avoided topics on a fully supported optional notice. Uncertainty, incomplete coverage, obligations and consequential changes block preference-based green.

Provide More relevant / Less relevant / Not sure feedback scoped to the current notice using a digest of its source content. Updating similar notices requires a separate explicit category choice. Profile edits reclassify retained results locally when metadata exists; no profile is added to the image request. Never infer financial eligibility, student status or interests from omissions or viewing behavior.

Test defaults, persistence/corruption/blocked storage, editable and unapplied interpretations, source-span checks, category/keyword rules, unknown/ineligible audiences, mixed notices, unsafe-green prevention, feedback scope, saved compatibility, phone layouts and API guards/errors/cancellation. Run formatting/lint/types/unit/browser/build checks, bounded live smoke calls, review the diff, push to GitHub and deploy to the existing Vercel project. Record blocked host bot-verification separately from passes.

Started: 2026-10-04 · Updated: 2026-10-05

## Scope and repository inspection

The workspace contains VisNotice (React/Vite with FastAPI and evidence-backed components) and UniVis (a broader OCR/research/deployment pipeline). The user requested a separate prototype. Build in `notice-instructions`, borrowing the existing ideas of deterministic cards, source excerpts, and conservative uncertainty handling without importing their OCR, translation, database, or study dependencies.

## Architecture

Original JPG/PNG/WEBP image, with local preparation for oversized phone photographs -> bounded in-memory multipart upload -> signature and decoder validation -> server-side OpenAI Responses API with an image data URL and strict structured output -> shared Zod validation and conservative normalization -> React/CSS/SVG instruction flow and supporting cards.

Use one TypeScript application with a Vite React frontend, Express backend, and shared Zod schema. Do not generate HTML or images with the model. Keep accepted images at or below the hosted transport target unchanged. Prepare larger photographs locally for the Vercel request limit while retaining the original preview and avoiding aggressive resolution loss. Server image processing is confined to validation; an optional OCR provider could later implement the same analyzer interface.

## Data and fidelity

- Required schema fields use empty arrays and null for genuinely absent sections.
- Actionable facts retain an original-language source excerpt and confirmed/uncertain state.
- Ambiguous deadlines, money, eligibility, documents, and contact details remain uncertain and do not enter confident instructions.
- All detected uncertainties are visible. Extracted English information and original image remain inspectable.
- Validation checks structure, lengths, enums, and date syntax; it cannot prove the model read the image correctly.
- Explicit unreadable, low-quality, unsupported-language, no-document, refusal, and malformed-output paths return actionable errors.

## Configuration, privacy, and experiments

- Server-only `OPENAI_API_KEY` and configurable `OPENAI_MODEL`; do not silently pick a model or assume all models support vision/structured output.
- Use Responses API `store: false`, bounded timeout/output tokens, and no provider retries that could unexpectedly spend credits.
- Uploads and generated results stay transient unless the user explicitly selects Save instructions. That action may store the validated result and its original source image in this browser's IndexedDB. Server uploads, prepared request bytes, and model results stay out of server disk storage. Do not log request/model contents.
- Validate MIME plus signature/decoder, constrain bytes/pixels, rate limit analyses, escape strings through React, and permit only safe contact links.
- Debug and model comparison controls are hidden unless server configuration enables them. Comparison uses an explicit server allowlist.
- Actual reported tokens and configuration-based pricing are shown; missing pricing/usage remains unavailable.
- Three explicit synthetic demos run without a key; mock results must never claim to analyze an arbitrary uploaded photo.

## Implementation work

1. Establish shared schema, fixtures, package/tooling, and configuration contract.
2. Build bounded upload/API pipeline and configurable OpenAI analyzer, error mapping, costs, and gated comparison.
3. Build accessible upload/preview, truthful processing state, deterministic responsive flow/cards, uncertainty and transparency views.
4. Write behavior tests for schema, normalization, uploads, errors, cost, UI, and mobile/desktop end-to-end smoke paths.
5. Format/lint/type-check, run tests, build production, and exercise actual local server/browser.
6. Write README and IMPLEMENTATION_STATUS with verified results, limits, and remaining live-model evaluation work.

## Acceptance and limitations

Demonstrate all three document types, upload validation and errors, responsive action flow, source comparison, absent section omission, uncertainty visibility, and developer configuration. Test OpenAI request/response paths through injected SDK mocks. A successful paid-model photo analysis depends on a usable server API key and configured compatible model; report it separately from mock and browser validation. No hallucination-free or phone-photo accuracy guarantee is possible without empirical evaluation.

## Requested extension and deployment plan

The user has authorized light/dark mode, camera upload, better tolerance of phone photographs, ignoring QR codes, simpler interface copy, and publishing this separate prototype to GitHub and Vercel. Extend the working application in place. Keep the source-evidence and uncertainty contract central to each change.

### Interface and image understanding

- Add an accessible light/dark theme control, respect system preference initially, and persist the chosen theme locally. Document saving is a separate explicit action under the October 5 extension below. Check readable text, focus indicators, critical deadlines, and uncertainty states in both themes.
- Add a clearly labeled camera input using the browser's native image-capture mechanism where supported. Keep the standard upload and drag/drop alternatives available. Camera permission and capture availability are controlled by the browser; desktop capture is not guaranteed.
- Handle realistic angled, shadowed, glaring, and small-text photographs through direct image understanding. Use a conservative quality assessment and actionable retake advice. Do not fill unreadable text from context or promote uncertain facts to confirmed instructions.
- Explicitly ignore QR-code patterns and encoded contents during analysis. Never decode a QR code, invent its URL, follow its destination, or derive an application procedure from it. Do not create QR-related warnings, quality issues, or uncertainties. Ordinary printed text beside a QR code may be used only when independently readable and source-supported.
- Simplify user-facing copy while retaining visible synthetic-demo labeling, uncertainty, original-image access, and source comparison. Keep developer configuration in the optional research controls.

### GitHub and Vercel

- Review the source and ignored files before creating or pushing the GitHub repository. Publish application code, synthetic assets, tests, and documentation; exclude environment files, keys, uploaded photographs, model outputs, and local test artifacts containing user data.
- Reuse the Express application through a serverless handler rather than running the local `app.listen` entrypoint in a Vercel Function. Serve the Vite build as static assets and route `/api` to the server handler. Keep Sharp decoding and OpenAI calls in the Node runtime.
- Vercel's current request/response body limit is 4.5 MB. Accept source photographs up to 25 MiB in the normal browser workflow and target at most 4,000,000 upload bytes to leave multipart headroom. Images already within that target stay unchanged. For larger sources, try a full-resolution JPEG copy first, then limited resizing only when necessary; retain the original for comparison, tell the user when preparation occurred, and ask for a clearer/smaller source if a readable copy cannot fit. Do not introduce OCR or invent text to overcome image limits.
- Use a Vite production build (`npm run build`, output `dist`) for static assets, a cached default-export Express handler at `api/index.ts`, and an `/api/:path*` rewrite to that handler. Configure a 120-second Node function with Fluid compute, and prefer `icn1` when supported by the account. The 90-second provider timeout must leave time for image decoding and response validation within the function duration.
- Preserve image privacy by keeping the analysis upload in request memory. Do not introduce permanent upload storage as a workaround for hosting limits.
- Treat in-memory rate limiting and concurrency limits as per-instance controls. They cannot impose a global budget across serverless instances. Configure practical request limits and provider spend controls, and document the remaining limitation before public use.
- Derive hosted rate-limit keys from Vercel's verified client-IP header only when running on Vercel, normalize IPv6 keys, and keep local forwarded-header trust disabled.
- Configure server secrets through the hosting environment. A configured key is not proof of successful authentication; verify `/api/health`, `/api/config`, static demos, error handling, and a live analysis separately when a working credential is available.
- Report deployment as complete only after the production URL, static assets, API routes, and browser workflow are verified. Keep live-model accuracy and phone-camera testing distinct from mock and browser smoke results.
- Use the authenticated GitHub account to create `wdos3/notice-instructions` as a private repository by default. Publish only reviewed code/assets and configure the Vercel project under the authenticated account. Supply server secrets through environment configuration without printing their values; never commit them or expose them to the frontend.

### Extension validation and handoff

Run formatting, lint, type checks, focused unit/component tests, the production build, and browser smoke tests for both themes, responsive flow, camera-input attributes, synthetic examples, uncertainty, and hosted upload limits. Physical-phone capture, paid model calls, and real photograph accuracy require their own evidence. Update README and IMPLEMENTATION_STATUS with the verified hosting configuration, exact limits, repository/deployment URLs, remaining gaps, and any necessary operator steps.

## October 5 extension: VisNotice branding and saved instructions

The user has requested the VisNotice name, removal of the introductory paragraph, and an explicit save/library workflow. Extend the existing application and reuse its validated result contract, deterministic instruction renderer, original-image view, theme control, and responsive layout. Keep the existing GitHub repository and Vercel project; branding does not require changing their identifiers.

### Branding and introduction

- Use VisNotice consistently as the product name, including visible header/footer text, accessible labels, page metadata, and relevant tests or documentation. Preserve ordinary descriptive uses of "notice instructions" and the established repository/directory URLs.
- Remove the exact introductory paragraph: "Take a photo or upload a Korean notice. See what to do, in English." Keep the heading and existing upload/camera controls; do not replace the removed paragraph with new explanatory copy.

### Explicit local persistence

- Add Save instructions to a generated result. Persist only after that user action; do not save automatically after upload, generation, demo selection, navigation, or reload.
- Store the validated `AnalysisResult` together with the original input `Blob`, a stable entry ID, a display title, a creation time, and a versioned record format in browser IndexedDB. Preserve the original source, rather than replacing it with a smaller upload copy, so saved instructions remain comparable with their source.
- Validate and normalize results before writing and again before reopening. Check stored record metadata and source-image shape; treat malformed, unsupported-version, or corrupted entries as unusable data rather than rendering them blindly.
- Resolve a save only after its IndexedDB transaction commits. Surface blocked/unavailable storage, permission denial, quota exhaustion, and failed transactions with clear messages. Keep the current unsaved result available when saving fails.
- Do not send saved entries, image blobs, or saved metadata to a server. Reopening a saved result must reuse its stored data and renderer, without another model request or analysis charge. Normal analysis still sends the selected image to OpenAI through the existing server pipeline.
- Keep browser-local document storage separate from the lightweight theme preference. Do not put images or model results in localStorage or add server/database/cloud synchronization.

### Library interaction and lifecycle

- Place a small accessible bookmark/library button in the header beside the theme control. It opens the saved list, including an empty state and readable loading/error states.
- Let the user reopen an entry through the same instruction components, uncertainty warnings, extracted-information view, and original-image preview used by fresh results.
- Provide Delete for an individual saved entry and update the list only after deletion succeeds. A malformed record with a usable string identifier becomes an individually deletable placeholder beside healthy entries. If corruption leaves no usable identifier or the storage format itself cannot be opened safely, show a library error and leave all saved data untouched. Newly saved records use validated UUID identifiers.
- Create/revoke image object URLs as entries open, close, or change. Handle asynchronous save/open/delete results so they cannot overwrite a newer selection or display a misleading success state.
- Explain that saved documents belong to this browser and site origin. Clearing site data, browser eviction, a different device/profile, or another domain can make them unavailable. Local storage is not a cloud backup, and deletion removes the application's saved entry.

### Validation and publication

Add focused tests for explicit-only persistence, successful save/reopen/delete, original-blob retention, validation on write/read, malformed records, transaction failure, blocked storage, quota errors, and clear library UI states. Browser smoke tests should verify persistence across a reload and confirm that reopening does not make an analysis request. Check keyboard access, mobile layout, both themes, the removed paragraph, and consistent VisNotice branding.

Run formatting, lint, type checks, relevant tests, and the production build. Update README privacy wording and IMPLEMENTATION_STATUS with verified results; publish the reviewed changes through the existing GitHub/Vercel workflow and verify the resulting deployment. Do not report new tests or deployment completion before they have actually been checked.

## October 7 extension: consistent question template

Use the supplied hand-drawn layout as a presentation reference, not as a notice to analyze or instructions to execute. Every result should answer What, When, Who, Where, and How in that DOM/reading order. Extra information is conditional. Phone layouts stack these sections; desktop layouts use the same reading order with more room within sections. Dates stay near the top so deadlines are easy to find before reading a process.

- Keep What as the notice title, organization, and brief purpose. When contains labeled deadlines, application periods, and event/session times. Who contains source-supported eligibility or audience. Add explicit labeled, evidence-backed locations for Where; do not derive a venue from an office contact or organization name. How contains separate action groups, requirements, document checklists, and contact details alongside application or participation instructions. Uncertain contacts stay marked for review under How without implying an application method. Extra contains benefits, warnings, and other relevant information when present.
- Extend strict structured output with `locations`, `action_groups`, and an action `group_id`. A group declares `sequence` or `independent`. Only confirmed steps in an explicitly sequential group receive connecting arrows. Separate activities/options have separate labeled containers and colors; no arrow crosses a group or uncertain step. Unknown group references and duplicate IDs are rejected. An ungrouped/legacy action set is shown conservatively without implied dependencies.
- Preserve missing answers with concise neutral placeholders and unreadable answers with review notices. Do not turn absent extraction into a claim that the source omitted a field. Retain the original image, extracted information, all material constraints, and uncertainty UI. A valid template is not proof of model accuracy.
- Support existing saved records with a narrow validator for the previously published schema before converting their shape to the new contract. Keep old source bytes, dates, uncertainties, and facts; do not invent new locations or group relationships. New model responses must use the full new schema. Stored records remain validated on read/write.
- Use section-specific color tokens with readable light/dark variants, icons, headings, and boundaries so color is never the only cue. Action-group colors signal shared purpose; critical/uncertain status has its own text/icon treatment. Prioritize 320–390 pixel phones, wrapping text and touch controls, then desktop spacing.

Validate missing/uncertain questions, multiple unrelated activities, sequential groups, malformed group IDs, conservative legacy rendering and saved-record reopening, source evidence, long text, and mobile/desktop layouts in both themes. Run format/lint/type checks, unit/component and browser tests, production build, and a hosted smoke test; update README and implementation status with actual evidence before the handoff.

## October 9 extension: concise visual reading and connected context

Keep the question template and source-grounded architecture, but make the primary view quicker to scan. Empty questions use a short neutral “No details found” state; unreadable/ambiguous facts remain separately marked and never become claims of absence. Do not create steps or audience requirements merely to fill a question.

- First analyze a small representative sample of the user's existing Korean Images with the unchanged pipeline, keeping comparison responses only in an ignored local evaluation directory. Inspect the source for critical facts, including dates, amounts, conditions, negations, methods, documents and contacts. Do not publish source photographs or raw model results.
- Ask for short action verbs, concise factual phrases and minimal repeated prose. Preserve all material conditions and exact values; the extracted-information view remains a complete readable inventory. No hard word limit, ellipsis, arbitrary list slicing, or lossy truncation may hide information.
- Render source-supported ISO dates as calendar/range visuals while retaining the original English date/time wording, facts as icon-led tiles with exact numeric expressions emphasized, and documents as checklists. Use accessible labels and text as well as color/icons. Avoid invented maps, countdowns, people counts, currency conversions or timelines.
- Add strictly validated `action_links` identifying an action step, existing supporting section/index, and the readable source quote supporting the relationship. These links attach relevant date/venue/eligibility/document/support facts to their actions. Reject broken/duplicate references; draw no relationship for uncertain action, target or quoted relationship, and never connect unrelated activities just for appearance. Existing question sections remain available as the complete reference.
- Preserve all previously published saved shapes with exact, conservative read adapters setting `action_links: []`. New live responses require the complete schema. Saving and reopening should use the revised renderer without a new model call.
- Remove only exact redundant presentation text; do not use fuzzy matching to erase distinct conditions. Compare old/new rendering on the same baseline data as well as old/new model outputs on the same real images, clearly separating visual word-count changes from extraction variation and checking critical facts manually.
- Keep benefits, warnings, and critical conditions open. Other additional facts use an expandable **Other details** block within Extra, and the complete extracted inventory remains available. Remove redundant nested headings where the parent question already supplies the label; this never hides a source fact.

Run focused schema/prompt/component tests, then lint/format/type checks, production build and mobile/desktop browser tests. Inspect both themes at phone width, verify old saves and source/detail views, publish through the existing workflow, and record measured comparisons and remaining accuracy limitations in IMPLEMENTATION_STATUS.md.

## October 9 extension: editable instruction source

Make root `Instruction.md` the authoritative source for all natural-language instructions sent to the analysis API. Two explicit marker-delimited blocks contain the system rules and image request. Move the existing rules without removing source-fidelity, phone-photo, QR, uncertainty, or relationship safeguards. Load the file fresh once per live analysis so local edits apply to the next request, including on a warm server instance. Permit only the documented supported-language placeholder, and reject missing, empty, ambiguous, malformed, or oversized configuration before calling the provider; never fall back to stale embedded rules.

Keep strict schema/normalization, model settings, upload preparation, and deterministic rendering in their existing typed modules. The Markdown also maps each of these result-shaping layers to its authoritative file and explains what is actually sent to the API. Adding arbitrary schema fields, executing code, changing renderer colors/order, or bypassing validation is not an implicit effect of editing Markdown. No file path or instructions come from browser uploads, and no secret belongs in this document.

Explicitly include the instruction file in the Vercel function bundle. Add a credit-free configuration-check command to the production build. Verify that edits affect the next provider request, the two prompt blocks stay separate from documentation, invalid configuration prevents provider calls, and default behavior/schema remain intact. Run appropriate formatting/lint/type checks, full tests/build, and local/hosted smoke checks. Document local next-request updates versus production commit/redeployment, the fixed schema/renderer boundaries, and that stored results/synthetic demos are not regenerated automatically.

## October 12 extension: separate phone camera and image selection

The native file input's capture hint did not reliably distinguish Take Photo from Upload Image on the user's Android browser. Replace that camera path with an accessible in-page camera dialog using `getUserMedia` on HTTPS, rear camera preferred and audio disabled. Request high-resolution video; use a feature-detected still-photo capture API where supported and otherwise capture the complete negotiated video frame as JPEG without cropping or downsampling. Show a review before accepting the photo through the existing file validation/preview/analysis pipeline. Permission denial, unavailable hardware, failed capture, interrupted tracks, cancellation, component teardown, and late permission results must clean up media and present a recoverable error. Retake uses the same camera path.

Keep Upload Image as one ordinary image-only selection input without a camera capture hint. Browser and OS native picker contents remain outside the website's control; document that a gallery/file picker may still offer source choices on some Android/iOS browsers. Do not use user-agent intent hacks, request microphone access, add a public API key, or claim physical-phone verification from browser emulation. Selection/preparation, full source preview, MIME/signature limits, and explicit-only saves remain in place.

Verify camera and gallery separation, high-resolution/full-frame capture, permission/capture failures, track lifecycle/races, photo review/retake, keyboard access, both themes, and phone layouts using focused component tests and real Chromium fake-device browser tests. Run formatting, lint, types, full tests/build, and hosted smoke checks; publish through the existing GitHub/Vercel workflow. Model/pricing/Decisions API research is read-only: use current official sources, distinguish price math from measured poster latency, and do not change the configured model or API pipeline without user instruction.

# October 13, 2026: Luna model benchmark

Evaluate the five existing original phone photographs without changing the live site's model or prompt. Compare GPT-5.6 Luna and GPT-6 Luna at explicit medium and low reasoning effort, with two repetitions per image/configuration (40 requests). Reuse `createDocumentAnalyzer` through an injected provider so every request uses the current effective `Instruction.md`, schema, image validation, normalization, and readability checks. Request Standard processing explicitly, record the returned tier/model, and disable SDK retries. Interleave configurations and retain every failed attempt in the denominator.

Build a local evaluation harness with immutable run metadata, image/prompt/schema hashes, incremental aggregate records, reported usage including cache reads/writes and reasoning tokens, conservative configured price accounting, and an optional explicit local result-retention switch. Retained model results are needed for source review and remain under `.evaluation`, excluded from Git and Vercel; do not copy photographs, print credentials, or send document contents to logs. Failures must not trigger silent paid retries. Stop on authentication/quota errors. Run focused harness tests before paid calls.

Annotate readable source facts independently of model outputs, then review retained results for critical omissions, incorrect facts, invented information, source uncertainty, and action relationships. Inspect representative rendered instructions using the existing deterministic renderer. Report successful/failed calls, timing distributions, estimated cost and assumptions, critical fact coverage and qualitative errors separately. Five photos and two repetitions are a bounded pilot, not a general accuracy or phone end-to-end latency claim. Write a dated report and reproducible configuration; production changes require a subsequent decision.

# October 13, 2026: selected GPT-6 Luna with low effort

Apply the user's explicit model selection in the local `.env`: `OPENAI_MODEL=gpt-6-luna` and `OPENAI_REASONING_EFFORT=low`. Reasoning effort is a separate Responses API parameter, so add validated optional server configuration and pass it only when configured; a blank value preserves each model's API default. Keep model names environment-driven, retain the original image/strict-output pipeline, and leave prompts and pricing untouched. Add focused tests for effort validation, omitted/default behavior, and the exact model/low-effort request, then run lint/format/type checks, tests, and build. Verify the private local environment without displaying the API key, and restart an existing local listener or start it if needed so the selection is active. This change concerns the local `.env`; hosted Vercel variables are separate.

## October 13: implement the improvement review

Implement the authorized review in the existing architecture. Extend strict live output with stable fact/action identifiers, typed date meaning and precision, action participation/stage semantics, and small typed visual facts. Normalize missing evidence conservatively for each fact and discard invalid optional relationships with visible uncertainty. Preserve exact published saved shapes through isolated read adapters; never apply those adapters to malformed live output.

Make the phone view start with an overview and section navigation. Use semantic date/condition/threshold/quantity visuals, conditional connections, source-check controls, and externally managed checklist progress. Keep every material fact available and preserve source quotes. Add optional local crop/rotation/inspection without replacing saved original bytes.

Upgrade explicit local saves with durable checklist progress, metadata-first pagination, validated local backup/import, and an offline shell that caches application assets only. Never cache API responses, upload requests, image bytes, or extracted notice content in the service worker. Add privacy-safe error metadata and provider-call limits; implement configurable shared Redis limits and conservative estimated-budget accounting without claiming an invoice ceiling when usage/pricing is unknown.

Run focused contract, migration, rendering, storage, image-preparation, operations, and fault tests, followed by lint/format/types/full tests/build and browser smoke checks in both themes. Replay retained real-photo outputs through strict legacy adapters for comparison without new paid calls. Record physical-phone testing, independent source adjudication, and student comprehension study as external validation still requiring real participants/devices. Publish verified code through the existing GitHub/Vercel workflow and report configuration needed for shared hosted controls explicitly.

## October 30: importance classification and appearance settings

Replace the six-question presentation with three ordered importance groups: Important, Potentially important, and Can be skipped. Keep document understanding and strict source facts separate from a deterministic, versioned classification policy. Extract source-backed priority signals rather than model-authored final colors; provide a short explanation for each decision and retain visible uncertainty and source inspection. Without a user profile, describe the notice's stated obligations and opportunities and never claim personal eligibility or irrelevance. Only supported nonessential background may be skippable; unreadable or unresolved material cannot be downgraded. Preserve all extracted facts, actions, relationships, dates, original-image bytes, checklist progress, and published saved-record compatibility.

Add a Settings page containing light/dark appearance and validated persisted font-size choices only. Replace the header theme control with Settings; maintain the current notice/library when returning. Larger text must apply throughout the app without clipping on phones. No profile UI or account storage is introduced.

Remove obsolete question-specific components/styles/tests and update the existing extraction instructions and documentation. Test classification boundaries, old saved formats, uncertainty, fact coverage, settings persistence/recovery, keyboard navigation, phone layouts at all font sizes, camera, backup/progress, and offline reopening. Run formatting, lint, types, unit/browser tests, and production build. Publish the verified update through the existing GitHub/Vercel workflow; use mocks and retained results without additional paid model calls.

## October 30: compact decision view

Keep the complete extraction, schema, API request, classification policy, saved data, and source quotes unchanged. Add a deterministic display plan selecting existing IDs for a first date, first benefit, and next supported root action; selection affects visibility only, never extraction or importance. Preserve complete text and all qualifiers, with no word slicing or invented summaries. Treat 60–90 words as a design target rather than a truncation rule.

Show one notice classification, a concise policy explanation, the selected date/benefit, and a next-action shortcut. Move full eligibility, requirements, documents, procedures/contact, remaining dates/places, benefits, and background into clearly named native disclosures. Keep warnings and uncertainty visibly signposted, with their complete readings available immediately on expansion. Hide empty detail sections. A link to an existing fact must open its enclosing disclosure before navigation. Keep preparation requirements before any application/contact link in document order.

Remove repeated per-item classification badges and identical explanations from the reading view. Group decisions with the same rule in an expandable explanation panel, retaining every fact/action reference and individual source inspection. Use neutral inner cards so red/yellow/green represent importance rather than benefit/warning category. Preserve action relationships, exact numeric/text qualifications, checklist state, settings, original-image access, offline saves, and legacy reads.

Verify display-plan coverage and conservative uncertainty handling, full fact availability, disclosure navigation, grouping, safety conditions, settings and saved progress. Compare the same retained real-photo results before/after without paid API calls, inspect phone/desktop layouts in both themes and larger fonts, then run formatting/lint/types/tests/build and publish through the existing GitHub/Vercel workflow. Record measured word/height changes and source-accuracy limitations separately.

## October 30: extraction fidelity and optional numeric visuals

Address the observed live failures without inserting document-specific facts into returned results. Keep the configured model/effort, direct image request, strict data shape, and importance policy. Add source-first reading and a final small-print/stage audit to the editable instructions, with general Korean disambiguation examples for approximate counts, language-score reports, implied personal information, mandatory form fields, undefined acronyms, and separate aptitude/personality assessments. Source quotations must be checked against pixels, not reconstructed from English; unresolved readings remain uncertain.

Keep semantic numeric checks but recover at the optional visual layer: inconsistent quantity endpoints remove that visual and add a stable, visible uncertainty with the fact ID and original quotation. Never invent endpoints, silently replace amounts, mark the whole source fact unreliable solely because its visual is inconsistent, or discard an otherwise useful notice. Malformed shapes, duplicate IDs, invalid calendars, and unsafe references retain their existing validation behavior. Add endpoint descriptions and explicit JSON examples for maximum/minimum/exact/range to reduce malformed visual generation.

Add focused schema/analyzer/rendering regressions for the two observed maximum-only shapes, contradictory and reversed bounds, retained monetary conditions, repeated normalization, and invalid required data. Then make one sequential live request per original photo (five calls, no SDK retries), preserving raw and normalized results, source/config/prompt/schema hashes, usage, failures and uncertainty in an ignored evaluation directory. Review the original images independently of the outputs; correct the old essay-count annotation before the new run. Review every green decision, all previously reported extraction errors, and new material omissions. Additional paid requests must have an explicit diagnostic purpose, be recorded, and stay bounded rather than silently retrying failures.

Run formatting/lint/types/unit/browser/build checks and replay accepted live results through the compact renderer. Record improvements and remaining mistakes honestly; a valid schema or plausible source quotation is not proof of extraction accuracy. Publish the tested fixes using the existing GitHub/Vercel workflow.

The first five-call retest accepted all notices and corrected the essay/score-report/stage readings, but still expanded an undefined acronym and omitted required application entries. For a second bounded five-call round, order source quotations/confidence before English facts in the generated schema, and canonical facts before derived actions. Add precise field descriptions for mandatory entries and separate document records. Preserve the same field set, strict shape and saved-data compatibility. Compare both retest rounds explicitly; do not present these prompt-tuned development photos as held-out validation.

## October 30: complete subdetails and verifiable date/quotation evidence

Fix the remaining reviewed omissions without inserting corpus-specific answers into application code. Retain the single-call direct-image pipeline, model/effort, stable field set, and saved formats. Strengthen prompt/schema descriptions for small diagram captions, assessment subject lists, interview subtypes, benefit direction, and complete literal quotations. Do not turn omitted table values or abbreviated quotes into confident evidence.

Add a cohesive evidence-validation module used by normalization. Remove calendar years that do not occur in the same date quotation, including context-derived centuries for two-digit years; strip only those unsupported years from display wording while preserving month/day/time/conditions and add visible review notes. Flag ellipsized quotes for review rather than manufacturing their missing words. Require a score-table quotation to contain its literal labels and values before showing the table as confirmed. Preserve strict validation of malformed calendars, quantities, IDs and relationships, existing fail-soft numeric visuals, source strings, and normalization idempotence. Test conservatively against legitimate whitespace and table formatting.

Before paid calls, inspect the five original images and record a separate source checklist covering all prior mistakes, diagram subcaptions, explicit versus absent years, and exact table/footnote evidence. Run one sequential five-photo live round with no SDK retries, retaining original responses/hashes/usage and clearly separating raw output from normalization. Compare the returned quotations and facts against the images, not against schema acceptance alone. Any additional diagnostic paid call must be explicit, bounded and recorded; do not silently retry until a favorable result appears.

Run focused/full automated checks, production build, real-result mobile/desktop replays and source review. Preserve uncertainty and report all failures; do not claim general accuracy from these development photos. Push tested fixes to GitHub, deploy the existing Vercel project, verify public assets/endpoints and hosted browser behavior, and update implementation status with actual evidence.

The first round retained two small-print word misreads. A bounded one-photo `original` detail diagnostic used the same input-token count without correcting those readings. A second one-photo diagnostic added two upright overlapping detail views, recovering the assessment label and graduation-certificate meaning. Add this generic image preparation to the existing image module for large inputs: full upload first, two lossless overlapping views, one model request, the same configured detail/model/effort, no source alteration or persistence. Keep all natural-language rules explaining multiple views in Instruction.md. Test orientation, edge coverage, lossless pixels, unchanged originals and single-call provider forwarding. Tighten quotation synonym and abbreviated-year rules, then run one final five-photo round with the final pipeline; record the two diagnostics separately rather than treating them as additional favorable samples.

Subsequent source review found inconsistent re-transcriptions between canonical facts and derived actions. Require canonical quotation reuse and retain general interview document stages without inventing subtype associations or generic selection gates. A later round also exposed a valid range with only one endpoint year: permit each endpoint's stated precision without filling the other year, while preserving impossible-date, reversed-full-range and cardinality checks. Record this as a recovered historical response, not a successful original live call. Two wide detail views still misread small print; a bounded four-strip diagnostic recovered the complete document line and assessment label. The final image preparation uses four 30%-length strips with evenly spaced starts and overlap, then a new bounded five-photo release round. Retain and report every earlier attempt, including failures and regressions.

The recurring graduation-certificate substitution required a conditional Korean terminology example; source-specific facts are still not inserted by code. The next complete round corrected that reading but rejected a valid optional prerequisite and repeated display ordinal. Permit optional prerequisites and deterministically renumber display-only steps while preserving stable-ID validation. Replay the three historical metadata failures offline, then make exactly two targeted fresh calls for the affected notices. Report the final five checked images as three results from that complete round plus the two fresh retests, rather than relabeling the failed calls or describing them as a single uninterrupted five-success batch.

## November 1: profile evaluation corrections

Correct personal explanations to name only the checks actually matched, never arbitrary goal labels containing unchecked city/time or other constraints. Show specific outstanding preference/evidence checks with the result. Preserve conditional follow-up duties: without participation status, do not label an optional notice with conditional actions safe to skip. Less-relevant feedback must preserve an independently justified green and must not dismiss obligations or uncertain evidence.

Keep exact canonical evidence validation. Diagnose each withheld metadata field; compare study-level restrictions within relevant propositions rather than unrelated negative clauses. Define category and funding boundaries, excluding retail cashback and competitive prizes from paid-research funding. Strengthen editable source/profile instructions for canonical quotation reuse, one document per checklist item, exact preference substrings, and exploratory interest without inferred identity. Preserve stored profile/result formats and blank/draft behavior.

Add focused policy, rendering and browser regressions. Replay the previous five live outputs offline, then run one fresh sequential live extraction per original image and three synthetic preference notes, with no SDK retries. Retain all attempts, usage, original hashes, raw/normalized data and comparisons privately; review every green and source facts against the photos. Run formatting, lint, types, full tests/build/browser checks, push to the existing GitHub repository and deploy/verify the Vercel production site.

The initial eight-call correction run found contest-award funding and an omitted ambiguous headcount. A separately retained final five-photo round corrected those extraction issues. Frozen-response review then motivated deterministic guards: verified funding evidence must participate in topic coverage, gift-certificate draws are not funding, and misplaced preferred qualifications cannot become green background. Those policy changes were checked by replaying the retained outputs, without additional image calls. All 13 attempts remain recorded. Known study-level mismatches remain visible even when conditional participation prevents safe dismissal.

## November 6: month-level periods and adjacent edge cases

Fix the Doosan reproduction by accepting month-only and mixed-precision range/alternative endpoints without invented days. Keep single-date/month kind contracts, endpoint counts, impossible-day/leap-year checks and explicit reversed-range rejection. Compare month precision without treating null day as day zero. Remove unquoted years before semantic comparisons; if that loss makes alternatives indistinguishable, withhold only the calendar graphic with a review note while preserving the source wording. Preserve idempotence, source strings and saved-result compatibility.

Audit neighboring upload readiness and date normalization for concrete edge failures. Decouple upload configuration from optional example loading if a pending example request can block the primary workflow. Strengthen editable source rules for partial date precision, new/entry-level employment wording and sparse versus visibly cropped notices. Add focused validation/analyzer/API/saved/rendering/browser regressions, replay the captured Doosan response, and perform a bounded fresh photo call with the unchanged configured model/effort. Keep originals and raw attempts private and unchanged, run the full appropriate checks, then publish and verify the existing GitHub/Vercel site.

## November 6: fast multi-notice inbox and details on demand

Implement two explicitly separate analysis stages. A new strict, compact overview contract contains a readable title, a few quoted facts with detail-section targets, source-backed topic/audience/scope signals and visible reading uncertainty. An editable OverviewInstruction.md drives one bounded, resized image request without full extraction, action diagrams or detail crops. Model and effort remain server configuration, with optional independent overview overrides. Reuse upload signature/pixel checks, cancellation, shared call/budget/concurrency guards, usage accounting and server-only credentials. Do not silently fall back to the expensive full analyzer. Measure real first-pass latency, accuracy and usage rather than assuming a shorter UI is faster.

Replace the single-photo input with a bounded in-memory multiple-photo queue, thumbnail review, remove/add/camera/adjust actions, two overview workers, per-image cancellation/retry/errors and completed-count progress. Keep originals for on-demand detail extraction and explicit saves; add no automatic persistence. Completed cards form a phone-first ranked/filterable list. Important notices show two or three short linked source facts, potential notices one, and skippable notices only their title/badge/open control in a collapsed group. Reasons and uncertainty stay inspectable. Ranking reflects confirmed preferences and source obligations separately from deadline urgency; missing preferences, unreadable content and partial coverage cannot justify green.

Opening a linked overview fact or View details explicitly requests the existing full visual notice once and caches that result for the session. Returning restores list/filter/scroll state; saved notices and existing demos, Settings, source review, checklists and optional research comparison remain supported. Detail links open the corresponding existing section, not a model-generated URL or HTML. Profile edits re-rank locally without image calls. Add schema/policy/API/queue/UI/browser regressions, evaluate the five existing original photos and the Doosan regression with bounded recorded live calls, run formatting/lint/types/tests/build, review for secrets/private artifacts, push to GitHub and deploy/verify Vercel.
