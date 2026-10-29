# VisNotice improvement review

Reviewed October 13, 2026. Scope: the current implementation, the retained five-photo Luna benchmark, and credit-free validation checks. This review does not change the selected model, application behavior, environment, or deployment.

The highest priorities are accurate facts, accurate relationships, and a shorter route to the next action on a phone. More icons alone will not address incorrect dates, conditions, or arrows.

## Evidence and boundaries

- The [40-call benchmark](MODEL_BENCHMARK.md) accepted 38 results. Both rejections involved broken supporting-fact references. Other accepted results contained incorrect facts or relationships; successful schema validation did not establish factual correctness.
- GPT-6 Luna low had a median visible template height of 4,044 CSS pixels at a 390-pixel viewport. One retained recruitment output contained 547 visible template words and measured 7,201 pixels. These are existing replay measurements, not new physical-phone measurements.
- A new injected-provider check accepted a deadline with a whitespace-only source quote, kept its certainty as `confirmed`, and reported no uncertainty. No network or paid model call was involved.
- The benchmark used five photographs, two repetitions, and agent-assisted source judgments. It is useful diagnostic evidence, not an independently adjudicated accuracy score or student comprehension study.

## Prioritized improvements

| Priority                  | Improvement                                      | Reason                                                                                                      |
| ------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| First                     | Enforce evidence for each fact                   | A blank quote can still accompany a confidently displayed deadline.                                         |
| First                     | Give dates and relationships explicit meanings   | A date range, an either-date choice, and a conditional selection stage require different visuals.           |
| First                     | Use stable facts and source checking             | Fragile links and separately rewritten copies permit missing links, wrong associations, and contradictions. |
| Next                      | Shorten the phone overview                       | Users scroll through dates and eligibility before reaching the actions.                                     |
| Next                      | Use structured visual facts                      | Tables, condition groups, and stage labels can preserve details with fewer sentences.                       |
| Next                      | Improve capture and saved-notice continuity      | Real devices, unsupported formats, checklist progress, and backup need attention.                           |
| Before broader public use | Add shared spend controls and safe diagnostics   | Current limits apply to individual server processes; costs and failures need better accounting.             |
| Research                  | Measure source fidelity and student task success | Word count and valid JSON do not show whether a student can apply correctly.                                |

### 1. Require nonblank evidence for every fact

**Reproduced defect.** [Fact validation](shared/schema.ts#L12) accepts whitespace-only source quotes. The [readability gate](server/analyzer.ts#L52) accepts a document if any fact has nonblank evidence; it does not protect each other confirmed fact. [Deadline cards](src/components/Instructions.tsx#L403) then render all confirmed deadlines.

Reject malformed evidence or downgrade the affected fact to visible review status. Preserve independently valid information. A quote is still a model transcription, so nonblank evidence must not be presented as independent verification.

**Check:** a blank-evidence deadline never appears as confirmed, while another genuinely supported fact remains usable. Include actions, contacts, dates, and ordinary facts.

### 2. Represent date meaning and precision

**Observed presentation mismatch.** The [date schema](shared/schema.ts#L75) has only start/end/display text. [CalendarVisual](src/components/VisualFacts.tsx#L15) connects any two distinct endpoints. A retained result encoded “November 19 OR 20” as endpoints, so the visual implies a continuous period despite the text saying otherwise. Dates without a printed year cannot use the current calendar visual.

Add date kinds such as single date, period, alternatives, and month-only; preserve unknown years, explicit times, and tentative status. Render alternative dates with “OR,” a period with a range connector, and an unspecified day as a month label. Do not fill missing years or time zones from assumptions.

**Check:** alternatives, genuine periods, approximate dates, missing years, and closing times remain visibly distinct and source-faithful.

### 3. Make conditional and optional actions explicit

**Observed stage-order problem.** [Action groups](shared/schema.ts#L27) support only sequence/independent, and the [renderer](src/components/Instructions.tsx#L201) draws arrows between every confirmed action in a sequence. One GPT-6-low recruitment result placed interview-document submission after the health examination even though the documents belong to interviews.

Add source-supported conditions, alternatives, optional actions, and stage attachments. Put interview documents beside the interview stage. Show “If selected” only when supported. Avoid inventing prerequisite gates or connecting independent programs.

**Check:** a user cannot read an optional activity as mandatory, a later stage as guaranteed, or an interview document as due after the health check.

### 4. Give facts stable IDs and accessible source checks

**Observed failures and architectural limitation.** [Action links](shared/schema.ts#L57) use section plus array index. [Normalization](shared/schema.ts#L261) verifies existence, but cannot determine that the target is relevant. Two benchmark results were rejected entirely for one invalid link; other existing targets were linked to the wrong action.

Use stable fact IDs and reference one canonical fact from actions, supporting cards, and the extracted view. Start with the link contract rather than a wholesale rewrite. If an optional relationship is invalid, withhold that relationship with a visible warning while retaining independently valid facts; never guess its replacement.

Add a small “Check source” action beside important facts, opening the exact quote and a zoomable original. The [current original view](src/App.tsx#L734) is below the entire result. Predicted image regions could be evaluated later; coordinates would not prove correct reading.

**Check:** broken references never create arrows, repeated views agree, and a phone user can inspect a deadline or contact without scrolling through the entire result. Stable IDs do not replace semantic review.

### 5. Make the first phone screen useful

**Measured usability concern.** The [fixed section order](src/components/Instructions.tsx#L1001) puts How fifth. Retained results span thousands of pixels despite having no horizontal overflow.

Add a compact overview with the subject, relevant deadline, primary action, and jump links. Keep the six-question template, but use concise summaries and expandable supporting details. Keep blocking conditions, submission requirements, and critical warnings visible near the relevant action. Present unavailable answers quietly. Preserve all extracted information in the detail view.

**Check:** measure time to find the deadline and application method, scroll distance to the first action, and missed critical conditions. A shorter page is only an improvement if comprehension and fidelity hold.

### 6. Replace repeated sentences with meaningful visual facts

**Product opportunity.** [Generic fact tiles](src/components/Instructions.tsx#L364) currently render eligibility, requirements, benefits, and warnings as text. Good first targets are:

- An English-test threshold table under “Any one,” preserving each test/score pair and the minimum qualifier.
- Team-size tokens and grouped AND/OR eligibility conditions.
- Amount cards labeled maximum/per-person/per-team, with payment conditions attached.
- Document lists labeled by submission stage.

Use validated semantic fields and deterministic rendering. Preserve negations, conditions, and original platform/form names. Split bundled facts so one uncertain phrase does not suppress otherwise readable items. Reusing one fact can also reduce repeated JSON and conflicting English versions; benchmark any prompt/schema change for completeness and latency.

**Check:** every source-critical qualifier survives, colors also have labels/icons, and no visual connects unrelated information.

### 7. Test real phone capture and handle formats explicitly

**Verified gaps; device effects remain untested.** Camera capture uses [native still capture or a negotiated video frame](src/camera.ts#L20). The gallery input advertises `image/*`, while selection accepts JPEG/PNG/WEBP. There is no in-app crop/rotate/zoom refinement.

Test physical Android and iOS capture, orientation, small Korean text, glare, permission recovery, and gallery formats. Offer optional local crop/rotate and inspection zoom while preserving the original photo. Decide on explicit local handling or clearer rejection of common unsupported phone formats. Keep ordinary phone photographs as the baseline rather than requiring clean scans.

**Check:** compare the actual uploaded pixels and source readability across devices; browser emulation alone is insufficient.

### 8. Preserve progress and strengthen local saves

**Verified state loss and untested scaling risk.** [Document checkboxes](src/components/Instructions.tsx#L515) are component state, absent from the [saved record](src/savedInstructions.ts#L15), so reopening loses checked items. The library [loads every full record](src/savedInstructions.ts#L256) and creates previews from every original photo.

Persist checklist progress using stable document IDs. Add local export/import backup and offline reopening of explicitly saved notices. For larger collections, load metadata and thumbnails first, paginate, and fetch original photos on demand. Keep saving explicit and browser-local.

**Check:** progress survives reopening, backup round-trips safely, and a large library is usable on a phone. Do not claim a current memory failure without a load test.

### 9. Align production accounting and hosted controls

**Verified accounting gap and deployment risk.** [Production cost accounting](server/cost.ts#L3) ignores cache writes, while the [benchmark helper](scripts/benchmark-utils.ts#L149) accounts for them. Production debug records the requested model rather than all returned request metadata. The rate limiter and concurrency counter in [server/app.ts](server/app.ts#L118) are per process; comparison requests can start multiple provider calls.

Share small, well-tested usage/cost functions between production and experiments. Record returned model, effort, tier, reasoning tokens, cache categories, and prompt/schema version in developer metadata. Leave estimates unavailable when accounting inputs are unknown. Add shared hosted limits and an explicit daily spend ceiling, counting each provider call.

**Check:** identical known usage produces identical estimates; unknown usage is never treated as zero. Multiple server instances respect the same configured limits. No keys or image contents enter logs.

### 10. Diagnose failures without asking for unnecessary retakes

**Verified messaging limitation.** [Timeout messages](server/errors.ts#L121) and incomplete responses ask for clearer photos even when provider delay or token limits may be responsible. The server avoids raw exception logging for privacy, leaving little operational evidence.

Distinguish unreadable photos from provider timeout, output truncation, validation failure, and network failure. Record only bounded error categories, request IDs, durations, and counters; exclude photos, extracted text, keys, and raw provider exceptions. Track cancelled-but-running attempts. Passing cancellation to the provider can be evaluated, but cannot guarantee an already started request costs nothing.

**Check:** the correct recovery action appears for each fault, and diagnostics contain no source contents or credentials.

### 11. Evaluate the outcome students actually need

**Research limitation.** Expand beyond the five-photo pilot with independently reviewed Korean source facts and varied document types. Separate literal extraction, English meaning, relationship correctness, completeness, and visual comprehension.

Ask students to find a deadline, determine eligibility, identify required documents, and explain how to apply. Measure mistakes and task time alongside physical-phone upload-to-result latency. Include notices without Who/How information, multiple independent activities, dense tables, alternative dates, and unreadable fragments.

**Check:** release decisions use source-adjudicated fidelity and task success, not just valid JSON, fewer words, or model-reported certainty.

## Suggested implementation order

1. Per-fact evidence validation and explicit date semantics.
2. Stable fact references and conditional/stage-aware actions, preserving old saved records.
3. Compact phone overview, typed visual facts, and per-fact source checking.
4. Physical-device capture checks, saved progress/backup, and shared production accounting/limits.
5. A source-adjudicated and student-centered comparison of the new and existing layouts.

Keep GPT-6 Luna low as selected. Any additional verification call or stronger-model fallback should be a separately measured experiment, not an automatic paid retry or an unrequested model switch.
