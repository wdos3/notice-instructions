# Luna and Decisions API notes

The October 13, 2026 [40-call benchmark](MODEL_BENCHMARK.md) adds five original phone photographs, medium/low reasoning settings, actual returned tiers, cache-write-aware estimates, source review, and renderer replay. Use that report for the newer comparison. The four-call timing experiment below remains a separate historical record.

Checked against official documentation on October 12, 2026. This is a research note, not runtime price/model configuration. The application still uses the explicitly configured `OPENAI_MODEL`; no migration or speed-tier change was made for the camera fix.

## Published token prices

USD per million tokens for Standard processing and short context (up to 272K input tokens):

| Model / tier           | Input | Cached input | Output |
| ---------------------- | ----: | -----------: | -----: |
| GPT-5.6 Luna, Standard | $0.20 |        $0.02 |  $1.20 |
| GPT-6 Luna, Standard   | $0.10 |        $0.01 |  $0.50 |
| GPT-6 Luna, Fast       | $0.20 |        $0.02 |  $1.00 |

For equal uncached input/output token counts, GPT-6 Luna Standard is 50% cheaper on input and approximately 58.3% cheaper on output than GPT-5.6 Luna Standard. Actual per-notice cost depends on reported image/text/reasoning/output usage, caching, applicable premiums, and the tier actually used; different models can use different token counts. Runtime pricing stays in environment configuration rather than this table.

Sources: [GPT-5.6 Luna](https://developers.openai.com/api/docs/models/gpt-5.6-luna), [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), [API pricing](https://developers.openai.com/api/docs/pricing).

## Speed controls

Both Luna models support `reasoning.effort: "none"` and `"low"`; their documented default is `"medium"`. Lower effort is an option to evaluate for latency, but it can affect interpretation/completeness. This app currently sends no explicit reasoning setting or service tier. Unspecified tier can follow the OpenAI project's setting. [Model guidance](https://developers.openai.com/api/docs/guides/latest-model), [GPT-5.6 Luna](https://developers.openai.com/api/docs/models/gpt-5.6-luna).

Fast mode uses `service_tier: "fast"` (the older `"priority"` alias also works on supported models) or a project setting. It supports image input. For GPT-6 Luna the published price is twice Standard; faster processing does not establish a specific end-to-end notice duration. Ultrafast is not a Luna option in the current compatibility documentation. Pro mode adds model work and latency, so it is not a speed setting. Batch/Flex discounts are not a substitute for interactive low latency. [Fast mode](https://developers.openai.com/api/docs/guides/fast-mode), [Ultrafast mode](https://developers.openai.com/api/docs/guides/ultrafast-mode), [model guidance](https://developers.openai.com/api/docs/guides/latest-model).

## Decisions API fit

The beta currently supports GPT-6 Luna and accepts image/text evidence. Its fixed answers are condition probabilities, supplied choices, or rubric scores. OpenAI advertises about 10× faster typed decisions and $0.10 per million input tokens, with no output/cache charges. This is not a full-instruction latency guarantee. [Decisions guide](https://developers.openai.com/api/docs/guides/decisions).

VisNotice needs new English facts/actions, dates, source quotes, and relationships in a custom JSON schema. Keep Responses + Structured Outputs for this generation; Decisions could be evaluated separately for notice classification or checking a proposed fact. This is an architectural assessment, not an implemented feature or accuracy proof. Current JavaScript examples require SDK 7.30.0+, while this checkout uses 7.27.0. [Decisions guide](https://developers.openai.com/api/docs/guides/decisions), [create reference](https://developers.openai.com/api/reference/resources/decisions/methods/create).

## Same-photo timing comparison

The bounded experiment used the original research-support (`_01.jpg`) and shop-promotion (`_03.jpg`) photographs from the user's Korean Images folder. Original image bytes, effective instruction text, `detail: auto`, and the 10,000-output-token cap stayed fixed except for the explicit model ID. Each model/image pair got one sequential call, with no retries. Both responses reported medium reasoning effort. No service tier was requested; the tier actually used was not recorded. Raw images and model outputs were not copied or persisted by this experiment.

| Source           | Model        | Analysis duration | Input tokens | Output tokens | Cache-read tokens | Cache-write tokens |
| ---------------- | ------------ | ----------------: | -----------: | ------------: | ----------------: | -----------------: |
| Research support | GPT-5.6 Luna |          27.823 s |       14,916 |         2,582 |             3,832 |             11,081 |
| Research support | GPT-6 Luna   |          42.500 s |       14,916 |         4,294 |                 0 |             14,913 |
| Shop promotion   | GPT-5.6 Luna |          28.943 s |       14,916 |         2,847 |             3,832 |             11,081 |
| Shop promotion   | GPT-6 Luna   |          41.733 s |       14,916 |         4,192 |             3,832 |             11,081 |

These timings include the server analyzer/provider call, parsing and validation, but exclude browser upload and rendering. GPT-6 Luna took longer in both samples and reported more output tokens. Two single runs per model do not establish general speed, quality, or a production latency guarantee. Different cache states, model reasoning, output length, network/provider load, and unrecorded service-tier routing limit the comparison. No low-effort or Fast-mode experiment was run, and the app's configured model remains GPT-5.6 Luna.

All four results passed strict schema/reference validation and reported no uncertainties. Heuristic text checks matched 19 of 21 expected critical conditions for GPT-5.6 Luna and 21 of 21 for GPT-6 Luna. The GPT-5.6 flags concerned an exact original-title match and survey-prize draw wording. These are lexical checks that can miss equivalent wording or miss a semantic error; they are not a manual completeness score. Full model responses were not retained for retrospective review, so do not treat those checks as proof of an omission or of superior accuracy.

Full per-request dollar estimates were left unavailable: the existing estimator does not handle the nonzero cache-write usage reported in these calls, and this experiment did not record the billed processing tier. The published per-token table still shows GPT-6 Luna Standard has lower unit prices; it is not an actual invoice or a complete per-poster bill. Aggregate results were recovered from the completed worker's tool records after the interrupted chat, without making more API calls or recreating model responses.
