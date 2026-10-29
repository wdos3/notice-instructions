# Luna phone-photo benchmark — October 13, 2026

**GPT-5.6 Luna at low reasoning effort was fastest; GPT-6 Luna at low effort was cheapest; GPT-6 Luna at medium effort retained the most fully covered source-critical checklist facts.** These are different outcomes. Given VisNotice's requirement to preserve facts and avoid invented instructions, GPT-6 Luna at medium effort is the stronger candidate for the next controlled fidelity-first trial, provided the longer wait is acceptable. No production model or prompt was changed.

The broader source review changes the earlier recommendation based on two timing samples. It does not prove that GPT-6 is universally more accurate. All four settings produced some source interpretation or relationship errors, especially on the dense employment notice. Low reasoning effort should not be adopted solely because it is faster or cheaper.

**Source-review correction, October 13:** a fresh original-resolution inspection confirms that the recruitment essay subtitle reads `경제/사회` (economics/social fields), rather than `경제/시사` in the initial agent annotation. The claims below criticizing social-field wording in favor of current affairs are withdrawn. The historical normal-fact counts have not been re-adjudicated and must be treated as provisional; source annotations and agent reviews are not certified ground truth. Interview text still reads `경험면접/PT면접`. This correction does not change measured request timing, reported usage, application acceptance, or browser-layout results.

## Method and dataset

Forty paid Responses API requests were made: five existing original phone photographs × two models × two reasoning efforts × two repetitions. The run started at 00:29:51 and ended at 00:41:04 on October 13, 2026, Korea time. No additional paid calls were made for grading, failure diagnosis, or browser replay.

| Photo suffix | Source                                              | Critical facts | Normal facts |
| ------------ | --------------------------------------------------- | -------------: | -----------: |
| `_01.jpg`    | Undergraduate research activity funding             |             15 |            3 |
| `_02.jpg`    | Creative Convergence Free Research team recruitment |             19 |            6 |
| `_03.jpg`    | Seoul Good Price Shops customer rewards             |              9 |            3 |
| `_04.jpg`    | Sustainable Campus video contest                    |             20 |            3 |
| `_06.jpg`    | KCCI new employee recruitment                       |             26 |            3 |

These are all five photographs present in the user's Korean Images folder. The images are approximately 2.9–3.0 MB JPEGs, with stored dimensions of 4080 × 2296 and portrait orientation metadata. The original bytes went through the application's real image validation and then directly to the multimodal model; no OCR, translation service, image enhancement, or re-encoding was used for the API input. The photos include uneven lighting, perspective, small text, background material, and QR codes. QR content was excluded by the unchanged product instructions.

Every request reused `createDocumentAnalyzer` with an injected SDK provider, the effective `Instruction.md`, strict Zod schema, normalization, and readability checks. Configuration order rotated across photos/repetitions. Two requests could run concurrently; overlap and provider start/end timestamps are recorded. Caches were not cleared or artificially disabled, so this is a bounded realistic pilot rather than a cold-cache laboratory comparison.

Settings were explicit model IDs `gpt-5.6-luna`/`gpt-6-luna`, `reasoning.effort` medium/low, `service_tier: "default"` (Standard), `store: false`, `detail: auto`, maximum 10,000 output tokens, 90-second timeout, and zero SDK retries. Both models support these reasoning settings in the official [GPT-5.6 Luna documentation](https://developers.openai.com/api/docs/models/gpt-5.6-luna) and [GPT-6 Luna documentation](https://developers.openai.com/api/docs/models/gpt-6-luna). No Fast mode or Decisions API calls were used.

All 40 responses reported the requested model, effort, Standard tier, completed API status, and internally consistent usage. A completed API response is distinct from an accepted application result: **38 passed application validation; two were rejected.**

## Timing, cost, and accepted results

Times include the analyzer/provider, parsing, and validation. They exclude image decoding before the analyzer, browser upload, rendering, and mobile networking. Median and p90 below describe accepted results only; p90 uses linear interpolation and is descriptive with this small sample. Costs include all ten attempts per setting, including rejected results.

| Configuration        | Accepted |  Median |     p90 | Estimated mean cost per attempt |
| -------------------- | -------: | ------: | ------: | ------------------------------: |
| GPT-5.6 Luna, medium |     9/10 | 27.88 s | 37.04 s |                        $0.00575 |
| GPT-6 Luna, medium   |    10/10 | 48.83 s | 61.98 s |                        $0.00363 |
| GPT-5.6 Luna, low    |    10/10 | 22.98 s | 25.40 s |                        $0.00453 |
| GPT-6 Luna, low      |     9/10 | 24.66 s | 43.32 s |                        $0.00262 |

Estimated total for the forty calls was **$0.16517003**, including both rejected calls. Every call had known usage and confirmed tier; none was treated as free. This is a configured-rate estimate, not an invoice, and excludes unknown account/regional premiums. Warm cache reads affect observed cost and timing; different real-world photo traffic can have different cache behavior.

All-attempt wall-time medians/p90s, retaining rejected calls, were 29.22/42.35 s (5.6 medium), 48.83/61.99 s (6 medium), 22.98/25.40 s (5.6 low), and 25.21/43.09 s (6 low).

Configured Standard prices, USD per million reported tokens:

| Model        | Uncached input | Cache read | Cache write | Output |
| ------------ | -------------: | ---------: | ----------: | -----: |
| GPT-5.6 Luna |          $0.20 |      $0.02 |       $0.25 |  $1.20 |
| GPT-6 Luna   |          $0.10 |      $0.01 |      $0.125 |  $0.50 |

The model-page rates above were checked on October 13. Input categories are disjoint: uncached = total input − cache read − cache write. Cache writes are not an additive fee. Reasoning tokens are included in output tokens and not billed again. These conventions follow the official [prompt-caching guide](https://developers.openai.com/api/docs/guides/prompt-caching). The harness leaves cost unavailable for unknown/inconsistent usage, mismatched models, unconfirmed tiers, or input exceeding the configured short-context pricing scope.

Median output/reasoning token counts were 3114.5/796 (5.6 medium), 5285.5/2177 (6 medium), 2408/104.5 (5.6 low), and 3313/201.5 (6 low). These include structured JSON and repeated source evidence; they are not user-visible word counts.

## Source fidelity and diagram review

Readable source facts were annotated from the original images before opening the new model results. Three coding agents then reviewed the normalized English facts and action relationships. This is **agent-assisted visual/source review**, not external human-expert ground truth, an automated accuracy score, or a student comprehension study. Reviewers saw model identifiers. Exact keyword matching was not used as an accuracy metric.

The 107-item checklist contains 89 critical and 18 normal facts per pass. Each fact was marked covered, partial, missing, incorrect, or uncertain. A Korean source quote alone does not count as readable English coverage. Contradictory visible instructions are not repaired merely because an expandable inventory also contains a correct version. Some bundled facts and conservative organization/platform-name judgments are debatable; per-fact evidence is retained locally for adjudication.

| Configuration        | Fully covered critical facts in accepted outputs | Partial | Missing | Incorrect |
| -------------------- | -----------------------------------------------: | ------: | ------: | --------: |
| GPT-5.6 Luna, medium |                                          146/152 |       1 |       0 |         5 |
| GPT-6 Luna, medium   |                                          175/178 |       2 |       0 |         1 |
| GPT-5.6 Luna, low    |                                          167/178 |       5 |       1 |         5 |
| GPT-6 Luna, low      |                                          151/159 |       6 |       0 |         2 |

These fractions are checklist coverage, **not general accuracy percentages**. Denominators differ because rejected whole results have no usable-fact score: the 5.6-medium rejected employment result removes 26 reviewable critical facts, and the 6-low rejected team-research result removes 19. Rejections remain failures in the reliability table. Normal-fact coverage was 25/33, 32/36, 25/36, and 26/30 respectively; separate partial/incorrect/uncertain statuses remain in the local reviews.

All four settings preserved the checked dates, monetary rewards, payment conditions, eligibility exceptions, and contacts on the two simpler rewards/contest notices. Valid JSON still did not establish correct diagrams. Concrete problems included:

- On the employment poster, 5.6 changed the printed `dware` hostname to `dlware` (medium) or `kdware` (both low repetitions), and changed already-graduated eligibility to currently-graduating/final-year eligibility. Medium also narrowed during-October/December stages to mid-month; low repetition 2 invented **December 1** for the executive interview. These dates and conditions were presented confidently.
- One 5.6-low employment result omitted the interview document list and left the six English-test score pairs only in the expandable inventory. The second retained the list but omitted minimum-score qualifiers.
- GPT-6 medium preserved the employment URL and graduated-applicant condition in both repetitions. Its first result changed an experience-based interview to a management interview and incompletely listed graduation-certificate alternatives. The second preserved those details, but its visible personal-statement warning added unsupported temporal/truthfulness qualifiers. Both used broad social-fields wording instead of clearly naming current affairs.
- GPT-6 low preserved the employment dates and URL but incorrectly expanded essay/interview meanings in both repetitions, including an outside-fields essay interpretation. One result changed CPA to tax-accountant qualification; interview documents also appeared after later stages in a sequential diagram.
- Several team-research results invented an expansion of undefined AIX or replaced the printed Minimum Value Prototyping with a familiar but different MVP expansion. One medium 5.6 result marked an entire four-topic bundle uncertain because of its first topic; caution was visible, but independently readable topics were also withheld from confident facts.
- 5.6-low linked the contest ceremony to the October 19 results date in both repetitions despite writing October 26 in the ceremony text. A 5.6-medium shop result attached the cashback payment condition to the separate survey action. Other link-placement concerns, including possible unsupported benefit/attendance associations, are documented as review flags rather than proven factual errors.

Accepted-call relationship flags, including placement concerns, occurred in 2/9, 1/10, 6/10, and 3/9 results respectively. Source facts and graph relationships are separate checks; these counts should not be combined into an invented composite score. Reported model uncertainty did not reliably identify these observed errors.

## Rejected outputs

Both rejected calls returned valid JSON and passed the formal schema, but normalization rejected a broken supporting-fact reference. No paid retries were made.

| Call                | Invalid relationship                                       | Known estimated cost |
| ------------------- | ---------------------------------------------------------- | -------------------: |
| `02--6-low--r2`     | Step 2 → `requirements[1]`, while only index 0 exists      |          $0.00185043 |
| `06--56-medium--r2` | Step 7 → `documents_required[0]`, while the array is empty |          $0.00585126 |

Strict rejection prevents rendering those broken outputs. It does not detect semantically wrong links that point to an existing but unrelated fact.

## Rendered phone wording

All 38 accepted results were replayed through the existing hosted renderer with generation requests intercepted and fulfilled from retained results. No photo-analysis request, save action, or API credit was used. **114 Chromium layout checks passed**: 390-pixel light phone, 320-pixel dark phone, and 1280-pixel desktop per result. No horizontal overflow or browser errors occurred. Representative recruitment calendar/eligibility views were visually inspected against the source.

| Configuration        | Rendered results | Median visible template words | Median phone template height |
| -------------------- | ---------------: | ----------------------------: | ---------------------------: |
| GPT-5.6 Luna, medium |                9 |                           297 |                      4304 px |
| GPT-6 Luna, medium   |               10 |                         250.5 |                      3941 px |
| GPT-5.6 Luna, low    |               10 |                         327.5 |                    4908.5 px |
| GPT-6 Luna, low      |                9 |                           286 |                      4044 px |

Word counts are whitespace-separated visible template tokens including headings, controls, dates, and some original-language labels; closed details are excluded. Heights are at 390 CSS pixels. Successful subsets differ, and lower wording/height does not prove comprehension. More reasoning/output tokens did not necessarily mean a longer visible template. The dense recruitment results still require substantial scrolling.

## Reproduction and provenance

The credit-free harness tests, global lint/format/type checks, instruction validation, and production build passed. The full automated suite passed **299 tests across 18 files**. The 114 replay checks exercise browser rendering, not real phone capture, mobile networking, provider accuracy, or student understanding.

Run `npm.cmd run benchmark:luna -- <config.json> --dry-run`, then the same command without `--dry-run` for explicitly selected paid calls. See [README.md](README.md) and [scripts/luna-benchmark.example.json](scripts/luna-benchmark.example.json). The example retains metadata only; this run explicitly enabled local raw-parsed/normalized result retention for source review.

SDK version was 7.27.0; Node was v24.14.1. Effective prompt SHA-256: `b3a5cfb9d8928c99fff3be08626b344ee7ec0c3ceef407cbea7caeba7c9a4e7c`. Structured output schema SHA-256: `81da13a42c0ce8973c5b22d46838261e9425b972feaf9efabaeeb0a09edb078e`. The immutable local manifest records individual image, relevant source, configuration, and SDK hashes. Result-retention artifacts, source annotations, review evidence, timings, usage, and screenshots are under `.evaluation/luna-oct13`, excluded from Git and Vercel. Original photographs were read in place; local inspection crops are not API inputs or published assets.

The earlier four-call experiment in [MODEL_OPTIONS.md](MODEL_OPTIONS.md) is separate and is not pooled with this run. This pilot has only five images, two repetitions, concurrent requests, uncontrolled cache/provider load, and agent-assisted judgments. Further source-adjudicated samples and physical-phone timing/comprehension checks are needed before claiming dependable accuracy or deploying a lower-effort default.
