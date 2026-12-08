# UniVis

A research prototype that helps international students judge the importance of photographed Korean notices. Results use three levels: **Important** (red), **Potentially important** (yellow), and **Can be skipped** (green), with explanations, visible uncertainty, and source evidence. An optional, initially blank profile personalizes the overall level using confirmed preferences and limited source-supported audience checks.

[Open the website](https://notice-instructions.vercel.app) · [GitHub repository](https://github.com/wdos3/notice-instructions) (private)

The product prioritizes attention and preserves supported next actions. For example, an application deadline can be important if participating, an optional programme can be potentially useful, and explicitly nonessential promotional background can be skippable. A requirement within an optional application does not establish an obligation for every reader.

## Architecture

Users can choose up to three original photos (75 MiB total), each containing several posters. A separate bounded vision request locates up to twelve notice regions per photo. The browser crops from upright original pixels, then independently reads and ranks each poster. Clearly continuous multi-sheet notices can share a crop; separately printed duplicates remain separate regions. Crops, quoted facts and the original board photograph remain inspectable. Invalid boundaries fail without sending the unsplit board to the single-notice reader. Limits or missed/incorrect regions remain possible; additional regions beyond twelve are disclosed.

Useful facts remain available when a consequential field is unreadable. Minor edge overlaps, covered margins/logos and imperfect paper boundaries alone do not require a retake. Boundary confidence is separate from readability and no longer triggers a retake at a numeric threshold. A closer overview reading can explicitly clear the earlier detector warning; legacy readings without that decision retain it. Readable cards present a closer photo as a suggestion and keep their facts/details accessible; genuinely unreadable posters still request a new photo. Replace one poster without discarding its neighbors; replacing a whole source photo replaces its derived results. Only explicitly labeled contextual inferences with estimated confidence strictly greater than 95% are accepted. Inferences stay separate from quoted facts and ranking evidence. This model estimate is not a calibrated accuracy guarantee. Full instructions still require source-supported facts.

The first overview pass does not generate full visual instructions. The browser creates 320px thumbnails, 2400px detection uploads and 1800px overview uploads, retaining originals in session memory. Saving a derived notice keeps its poster crop; the original board remains session-only. Full-frame crops retain their original bytes. All image endpoints validate signatures and decoded pixels and share operational concurrency/call/budget controls. Detection and overviews share a default allowance of 40 requests per minute, enough for three photo scans plus 36 poster readings. Full details and profile interpretation retain their separate 10-request allowance. A rate-limit response pauses unstarted work and preserves completed readings; an explicit retry or resumption clears the previous pause message. No automatic provider retries are added.

`shared/overview.ts` defines the small first-pass schema and `overview-relevance-v1` policy. Compact phone cards show priority, a thumbnail and title, and up to three source-linked rows for date, time and location. Important notices retain a context or impact sentence. Potentially important notices can use the key facts alone. Older readings keep their linked fact sentence. **Filters** expands importance, unresolved-check and topic controls. **Source & checks** retains reading warnings, quotations, source images, eligibility notes and the basis for inferences. Retake requests stay visible on the card.

Similar posters share one expandable overview card. The browser uses Korean and English OCR, photo similarity, printed identity fields, and original-language quotes to identify related readings. OCR text stays in the browser. The highest priority within the group applies to all member cards and photo outlines. A group can show extra source-linked details for fields missing from the main reading when the contributing readings agree. Each copy retains its own photo, dates, source checks, full reading and checklist progress. A filter shows the group when at least one member matches.

For near-identical uploads such as a re-encoded or slightly resized copy of a board photo, the browser can also match the original pixels and the positions of the detected posters. Both photos and their individual readings remain available. This comparison uses only local image data and does not add a model request.

An optional application's deadline alone does not make it personally important. Blank profiles remain neutral; positive matches use the actual checked preference and do not invent eligibility. Green expresses excluded topic relevance: topic coverage must be established, and actual existing duties or unresolved preference conditions still require review. Reading warnings remain independent. Missing audience details do not establish ineligibility. Funding-dependent goals remain unverified in this short pass; full extraction provides richer checks. A larger full reading may revise the initial classification using the existing personalized policy.

Clicking a key fact requests full instructions once and opens its corresponding section. Reopening that notice reuses the session result; changing profile preferences re-ranks locally. Filters, collection contents, checklist progress and reading position survive detail/Settings/library visits. Notices with a past cutoff or completed event move below current notices. Once a reader interacts with the list, existing cards keep their relative order within each expiry and priority tier. **Update priority order** applies the latest ordering within those tiers. Original source photographs and quoted overview facts remain inspectable. The collection is memory-only and disappears on reload; only explicitly saved full instructions persist. Synthetic examples continue to open full sample instructions without provider calls.

Full details keep a compact summary at the top of the viewport after the initial summary scrolls away. It retains the title, importance, main date, benefit and next action when available. Its height is bounded on phones and large text settings, action links leave their targets visible below it, and printed output retains the complete original summary.

The main page prominently offers **Set up priorities**, opening **Settings → Your priorities** directly. Setup remains optional and never blocks uploading. A configured profile instead shows **Edit priorities**. Category choices and current study level are explicit inputs. Free text is saved locally as a note; it affects classifications only after editable goals are applied. **Interpret text** sends only that note to the server for structured suggestions. It uses the configured model and shared call/rate/budget limits; categories and manual goals work offline without API calls. Suggestions can be edited, removed, discarded or applied. Unrepresented constraints remain visible until explicitly removed. Clearing the profile also clears relevance feedback, while retaining appearance preferences and saved notices.

Changes save automatically. **Save settings** explicitly retries saving the current profile, theme and font size and confirms only when all writes succeed. If storage is blocked, changes remain usable for the session and an error is shown. Saving retains unapplied goal suggestions as drafts; it does not interpret notes or apply goals. An unchosen theme continues to follow the system.

**Not set** means unknown, not unwanted. **Interested** is a possible match. A **Current priority** marks a matched topic Important, independently of eligibility. **Usually irrelevant** becomes skippable only when every identified topic is excluded and the source/participation checks permit it. Eligibility and uncertainty do not override topic relevance. Optional future selection stages differ from existing-participant duties. An expandable explanation in Settings makes the existing behavior visible.

Profiles and at most 100 notice-feedback entries are kept in this browser's local storage, not synchronized between devices or included in saved-notice backups. Storage failures are shown and session changes remain usable. The profile is not sent with photographs. Image analysis independently extracts optional source-backed relevance metadata; older results without it remain valid and conservative. Changing preferences reclassifies current or saved results locally when this metadata exists.

The overall personal relevance level and source-detail badges have different scopes. A matched current priority is Important even with unknown eligibility. Interested is a possible match; unset categories remain neutral. Explicitly excluded optional topics can be low relevance with reading warnings still visible. Whole-topic coverage, actual obligations and existing duties remain separate checks. A study-level mismatch is an eligibility fact, not an automatic change to topic relevance. Funding must cite positive source-supported benefits; cashback, prizes and free admission are not pay. All source facts remain inspectable.

**More relevant / Less relevant / Not sure** applies to the current source-content digest only. Less relevant preserves an independently justified green rather than raising it to yellow. **Update similar notices** requires a category selection and an explicit Apply action. Viewing or dismissing a notice does not train preferences. Explicit uncertainty is not classified as safe to skip; disinterest does not override an applicable source requirement. The versioned rules are in `shared/relevance.ts` (`personal-relevance-v2`); `shared/priority.ts` preserves the original source-only policy for blank profiles.

Explanations name only matched categories, literal keyword mentions and funding checks. Goal names are display labels, not verified constraints. A validated funding claim also covers the funding topic if the separate topic list omitted it; otherwise unrepresented funding benefits flag incomplete coverage. **Checks still needed** beside the result lists unresolved preferences, conditional participation and the specific metadata fields withheld by evidence checks. A category match never confirms a city or schedule mentioned in a goal name. The interpreter keeps these unsupported constraints separate, and all proposed goals still require Apply.

This first version supports study-level comparisons, categories, literal matching words and source-stated funding/pay. It is not a comprehensive eligibility engine or semantic recommender: institutions, locations, schedules and nuanced personal conditions may remain unresolved. The text interpreter uses `ProfileInstruction.md` and never activates its own proposals. Source metadata and quotations remain model readings, not proof of factual accuracy. Validate classification quality separately with user-labelled examples, especially false green decisions.

```text
Multiple photos / camera -> local thumbnail review -> Read notices
    ↓
Browser: small 1800px overview copies; two bounded workers
    ↓
POST /api/overview -> one image + short OverviewInstruction.md + compact strict schema
    ↓
Validated quoted facts + conservative local profile ranking
    ↓
Ranked inbox: linked short overview / title-only skippable notices
    ↓ explicit View details or overview link
POST /api/analyze -> original/prepared full photo + detail views + Instruction.md
    ↓
Existing strict extraction / evidence validation -> full React/CSS/SVG instructions
    ↓
Session cache -> explicit Save -> existing local saved-notice library
```

Both OpenAI stages run on the server. The full instruction call receives the original or user-edited/prepared image as an image data URL, understands the document, and produces data. Smaller images use their original bytes. Oversized phone photographs use a locally prepared copy that fits the hosted transport limit; the original remains available for comparison in the browser. The model does not return HTML and does not draw the visualization. The frontend renders validated data with ordinary web components; React escapes model-generated text.

The server validates and reads document pixels directly. Browser OCR supports overview grouping. Tesseract reads each crop first. If the first pass leaves plausible matches unresolved, UniVis loads the Korean PP-OCRv5 browser worker and rereads a representative from each candidate group. A second-pass merge requires agreement in the OCR text. The models and worker load from the UniVis origin, and browser OCR transcriptions stay on the device.

## Local setup

Use Node.js 24 LTS. Vite requires Node 20.19+ or 22.12+; the bundled test environment is best run on Node 24. Install dependencies from this directory:

```powershell
npm.cmd install
Copy-Item .env.example .env
npm.cmd run dev
```

On platforms without PowerShell, copy `.env.example` to `.env` using the normal file command and use `npm` in place of `npm.cmd`.

Open [http://localhost:5178](http://localhost:5178). Vite serves the frontend on port 5178 and proxies `/api` to the Express server on port 3018. Keep both processes running; `npm run dev` starts them together.

The synthetic demos work without an API key. Live image analysis requires server configuration.

### OpenAI configuration

Create an API key in the [OpenAI API platform](https://platform.openai.com/api-keys) and configure it in the local `.env` file or your hosting environment:

```dotenv
OPENAI_API_KEY=your-server-api-key
OPENAI_MODEL=your-chosen-model-id
```

Both values stay on the server. Never put the key in a `VITE_` variable, a frontend source file, a screenshot, or a committed environment file. `.env.example` contains configuration names and safe placeholders, not a real key.

Choose a model that your OpenAI account can access and whose current documentation supports both image input and Structured Outputs. `OPENAI_MODEL` is explicit: the application does not silently choose a model or infer capabilities from its name. A configured model can still be unavailable or incompatible; the API failure is handled as an analysis error.

Reasoning effort is separate from the model ID. For GPT-6 Luna with low effort, set `OPENAI_MODEL=gpt-6-luna` and `OPENAI_REASONING_EFFORT=low` in the server environment. Blank or absent effort omits the parameter and preserves the selected model's API default. Accepted API values are `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, and `max`; availability varies by model. The server sends the selected effort as `reasoning.effort`. Restart the local server after editing `.env`. The hosted site uses Vercel environment variables separately; editing the local file does not change them. See the official [GPT-6 Luna documentation](https://developers.openai.com/api/docs/models/gpt-6-luna).

Optional `OPENAI_SERVICE_TIER` sets the Responses processing tier (`auto`, `default`, `fast`, `flex`, or `priority`); blank leaves the API default. Availability depends on the model and account. The returned tier is recorded separately, and cost estimates require it to match the configured pricing scope. This setting does not select a model or reasoning effort.

The implementation uses the current official JavaScript SDK, Responses API image input, and structured output parsing. Consult the official [image understanding guide](https://developers.openai.com/api/docs/guides/images-vision), [Structured Outputs guide](https://developers.openai.com/api/docs/guides/structured-outputs), and [model catalog](https://developers.openai.com/api/docs/models) when selecting a model. API availability and prices can change independently of this prototype.

### Environment variables

| Variable                               | Default     | Meaning                                                                                                                                        |
| -------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`                       | Unset       | Server API key; required for live analysis.                                                                                                    |
| `OPENAI_MODEL`                         | Unset       | Explicit model ID; required for live analysis.                                                                                                 |
| `OPENAI_REASONING_EFFORT`              | Unset       | Optional Responses reasoning effort; blank preserves the model default. Supported values depend on the selected model.                         |
| `OPENAI_SERVICE_TIER`                  | Unset       | Optional Responses processing tier; blank preserves the API default.                                                                           |
| `PORT`                                 | `3018`      | Express server port; the development Vite proxy also uses 3018.                                                                                |
| `OPENAI_IMAGE_DETAIL`                  | `auto`      | API image detail: `auto`, `low`, `high`, or `original`; use only settings supported by the selected model.                                     |
| `OPENAI_TIMEOUT_MS`                    | `90000`     | Timeout per model request.                                                                                                                     |
| `OPENAI_MAX_OUTPUT_TOKENS`             | `10000`     | Output-token limit; an incomplete response is rejected.                                                                                        |
| `SUPPORTED_DOCUMENT_LANGUAGES`         | `ko,en`     | Comma-separated supported source-language codes. Korean/English mixtures are supported by default. Output stays English.                       |
| `MAX_IMAGE_BYTES`                      | `26214400`  | Maximum source-file size accepted by the UI and server: 25 MiB. The browser prepares files above the separate 4,000,000-byte transport target. |
| `MAX_IMAGE_PIXELS`                     | `60000000`  | Maximum decoded width × height: 60 megapixels.                                                                                                 |
| `RATE_LIMIT_WINDOW_MS`                 | `60000`     | Analysis rate-limit window.                                                                                                                    |
| `RATE_LIMIT_REQUESTS`                  | `10`        | Maximum detail/comparison/profile requests per client in that window.                                                                          |
| `OVERVIEW_RATE_LIMIT_REQUESTS`         | `40`        | Maximum combined photo detection and poster overview requests per client in that window; fits one supported three-photo batch.                 |
| `MAX_CONCURRENT_ANALYSES`              | `2`         | Maximum simultaneous upload/analysis requests per process and admitted provider calls; comparison attempts also pass the guard.                |
| `DEBUG_PANEL_ENABLED`                  | `false`     | Show the optional developer details panel.                                                                                                     |
| `MODEL_COMPARISON_ENABLED`             | `false`     | Enable developer model comparison.                                                                                                             |
| `COMPARISON_MODELS`                    | Empty       | Comma-separated allowlist of two or three model IDs when comparison is enabled.                                                                |
| `MODEL_INPUT_PRICE_PER_MILLION`        | Unset       | Input price for `OPENAI_MODEL`, in USD per million tokens.                                                                                     |
| `MODEL_OUTPUT_PRICE_PER_MILLION`       | Unset       | Output price for `OPENAI_MODEL`, in USD per million tokens.                                                                                    |
| `MODEL_CACHED_INPUT_PRICE_PER_MILLION` | Unset       | Cached-input price for `OPENAI_MODEL`, needed when cached tokens are reported.                                                                 |
| `MODEL_CACHE_WRITE_PRICE_PER_MILLION`  | Unset       | Cache-write price; required for nonzero reported writes.                                                                                       |
| `MODEL_PRICE_SERVICE_TIER`             | `default`   | Processing tier to which the main model pricing applies. An actual different/unknown tier has no estimate.                                     |
| `MODEL_PRICING_JSON`                   | Unset       | Per-model pricing map for comparisons; overrides matching default-model prices.                                                                |
| `UPSTASH_REDIS_REST_URL`               | Unset       | HTTPS endpoint for optional shared operational limits. Configure with its token.                                                               |
| `UPSTASH_REDIS_REST_TOKEN`             | Unset       | Server-only Redis REST token; never expose it to the browser.                                                                                  |
| `SHARED_LIMITS_REQUIRED`               | `false`     | Refuse live analysis if the shared store is not configured.                                                                                    |
| `NOTICE_LIMIT_NAMESPACE`               | `visnotice` | Shared key namespace; use distinct values for environments that need separate limits.                                                          |
| `DAILY_ANALYSIS_CALL_LIMIT`            | `100`       | Analysis attempts per UTC day; each comparison model consumes an attempt.                                                                      |
| `DAILY_ANALYSIS_BUDGET_USD`            | Unset       | Optional estimated USD admission budget; requires a per-attempt reservation.                                                                   |
| `ANALYSIS_BUDGET_RESERVATION_USD`      | Unset       | Configured amount reserved before each analysis attempt, reconciled when cost is available.                                                    |
| `OPERATIONS_TELEMETRY_ENABLED`         | `false`     | Emit bounded request ID, status/code, duration, and cancellation metadata; excludes document contents.                                         |

Boolean flags accept `true` or `false`. Limits must be positive integers; prices must be finite nonnegative numbers. Invalid configuration fails at startup instead of silently ignoring mistakes. If you change `PORT` during development, update the proxy target in `vite.config.ts` to match. Expanding the language list permits experiments; it does not establish the chosen model's accuracy in that language.

## Editing the analysis instructions

[Instruction.md](Instruction.md) is the editable source of both natural-language prompts sent to OpenAI: the **Model instructions** block becomes system text and the **Image request** block accompanies the image. Add or revise Markdown rules inside the two marker-delimited blocks. Headings and bullets inside a block are sent as text; documentation outside the blocks is not sent. The only supported substitution is `{{SUPPORTED_LANGUAGES}}` in Model instructions, using the configured source-language codes.

Run `npm run check:instructions` to validate the file without making an API call. This check also runs before every production build. The whole file must be valid UTF-8, at most 64 KiB, with exactly one properly ordered pair of markers per nonempty block. Missing files, malformed markers, unsupported placeholders, and empty or oversized instructions fail visibly before provider work; there is no silent fallback to an old embedded prompt.

The server reads the file once at the start of each live analysis, including on a warm instance. Local edits apply to the next request without restarting the server; a request already underway retains its loaded rules. Production uses its bundled copy, so commit/push to `main` and wait for Vercel deployment. Editing only your local file does not update the public site. Environment changes still need a local restart. Saved results retain their prior content; synthetic demos do not use these prompts. Regenerate a notice to compare instruction changes.

The configuration checker prints the current Model instructions character count; it can change with edits. The full-analysis API receives only the two marked blocks, the selected image, strict JSON Schema, and request settings—not every linked source file. The file also maps every result-shaping layer to its authoritative module. Natural-language rules remain separate from the strict output contract: `shared/schema.ts` supplies the API's JSON Schema and validation; `.env`/Vercel environment values choose the model and request settings; The shared priority policy controls classification; React/CSS control calendars, importance groups, colors, font scaling, and visual connections. Adding a field or asking for a new layout in Markdown alone cannot change the typed schema or renderer. Update the relevant code and tests together for structural changes. Keep secrets and personal source content out of this versioned document. This separate schema contract follows the official [Structured Outputs guidance](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses).

### Fast overview configuration

`OPENAI_OVERVIEW_MODEL` inherits `OPENAI_MODEL` when blank. Blank `OPENAI_OVERVIEW_REASONING_EFFORT` inherits the full effort only when using the same model; a different overview model uses its own API default unless an effort is explicitly configured. They can select a separately evaluated vision/Structured Outputs model and effort without changing full instructions. `OPENAI_OVERVIEW_TIMEOUT_MS` defaults to 25000 and `OPENAI_OVERVIEW_MAX_OUTPUT_TOKENS` to 2000. Effort/model support must be checked with the provider; the application does not infer capabilities or silently switch models. Prices for a different overview model belong in `MODEL_PRICING_JSON`; missing prices remain unavailable. The public config exposes a bounded `overview_concurrency`; API keys and model overrides stay server-side. Configure the tested overview model and effort explicitly in hosting settings when reproducing local timings: editing a local `.env` does not update Vercel, and an unspecified API effort can differ from the tested low setting.

Edit `OverviewInstruction.md` for overview extraction rules and `shared/overview.ts` for its schema/classification rules. `Instruction.md` continues to drive full visual instructions, and `ProfileInstruction.md` only interprets preference notes. All three are checked by `npm run check:instructions` and bundled into the Vercel function. No complete visual notice is generated automatically after the first pass. Opening details is an additional paid image request; cache hits and local profile/filter changes are not. Opening every notice therefore adds the small overview cost to full extraction rather than making full extraction itself faster.

The latency design follows OpenAI's guidance to reduce generated tokens, request input and unnecessary work: [Latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization). Small outputs and resized uploads reduce work; two workers reduce collection waiting time rather than promising faster individual inference. Actual timings depend on source, model, service load and network. A timeout is reported as failure, never counted as a fast successful reading. The implementation status records the measured sample and limitations.

## Using the application

1. Upload or drag in one or more JPG/JPEG, PNG or WEBP notices, or add photographs with **Take Photo**.
2. Inspect the thumbnails, optionally **Adjust photo**, remove unwanted images, then choose **Read notices**.
3. Scan the ranked overview and its visible priority explanations. Open **Filters**, **Source & checks**, or **Edit priorities** when needed. Skippable notices stay accessible under their collapsed group.
4. Tap a linked sentence or a notice title / **View details** to request full visual instructions. Inspect requirements and source warnings before following application/contact links.
5. Return with **Back to notices** to retain the collection and filters. Explicitly **Save instructions** to keep a full result and its original image on this device.

The processing view shows an indeterminate activity state, not invented percentages. Open **Settings** for **Your priorities**, **Light/Dark** and **Standard/Large/Extra large** font sizes (16/18/20-pixel root text). The initial theme follows the system; explicit appearance choices persist locally when storage is available and remain usable for the session if storage is blocked. Returning from Settings preserves the current photo, instructions, checklist, and library. Profile fields are optional and blank by default.

**Take Photo** opens an in-page camera view through `getUserMedia`, with the rear camera preferred and no microphone request. Allow camera access when the browser asks. Capture, inspect the photo, then choose **Use photo** or **Retake photo**. The camera stops when the view closes, capture enters review, or the component is removed; late permission results are also cleaned up. Camera access needs HTTPS (or a trusted local development origin). A blocked/unavailable camera shows an error with an explicit upload alternative.

The app requests high-resolution video using ideal dimensions; the browser negotiates what the device supports. Where available it attempts native still-photo capture. Otherwise it creates a JPEG from the complete negotiated video frame without cropping or downsampling and identifies that fallback in review. Native still settings and browser/device video limits determine actual resolution; this does not guarantee the sensor's maximum resolution or the quality of the native camera app. Check small text before accepting a photo.

**Upload Image** opens an ordinary image-only picker (`accept="image/*"`, no camera capture hint) for existing photos. Gallery/Photos/file-provider options and any native source menu are controlled by Android/iOS and the browser; a web page cannot universally force a gallery-only chooser. The two application actions are separate: Take Photo requests live camera access, while Upload Image does not. Drag/drop remains supported. JPG/JPEG, PNG, and WEBP are accepted. HEIC/HEIF and other unsupported formats receive a clear conversion message; convert them to JPG/PNG/WEBP or use the app camera. [Browser camera API](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [file selection](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/file).

Phone photographs are normal input. The model is instructed to work with legible regions despite an angle, perspective, uneven lighting, glare, shadows, or background clutter. Useful partial content is retained and genuinely unreadable details remain uncertain. The app does not reconstruct hidden text from context. Take a closer, sharper photograph when important small text cannot be read.

For full instruction requests with images longer than 2,000 pixels, the server adds four upright, overlapping views along the longer axis. Each covers 30% of that axis and the full shorter axis, with evenly spaced starts including both edges. These lossless PNG views accompany the unchanged full upload in the same request, helping the model inspect small print while retaining context. No OCR, external image service, additional model request, or persistent image copy is involved. The views increase image input tokens; reported usage and configured cost calculations include all images. `OPENAI_IMAGE_DETAIL` applies to every view and must be supported by the chosen model. Smaller images use the full upload alone.

The shared evidence checks remove calendar years absent from the same date quotation and add a visible review note. Two-digit source years are not expanded to a century. Range and alternative endpoints independently retain month/day/year precision; a known year on one endpoint does not fill in the other. Month-only October–November or December–January periods are valid, and a mixed-precision endpoint never becomes an invented first/last day. Unsupported years are removed before comparing order or leap-day validity. If that removal makes originally distinct alternatives indistinguishable, only their calendar graphic is withheld with a review note; the source wording remains available. Fully specified reversed ranges, impossible dates and incompatible calendar shapes remain invalid. Ellipsized quotations, unquoted years in common English date forms, and score tables whose quotations omit labels/values are marked uncertain and withheld from confirmed diagrams. Original quotes remain unchanged. These checks detect structural evidence problems; they cannot prove that the model transcribed Korean characters correctly or found every source fact. Reanalyze an old result to apply new extraction instructions; reopening a saved result does not spend credits or reconstruct missing source content.

The optional photo editor provides manual quarter-turn rotation and cropping while retaining the original photograph for source comparison and explicit saving. An edit can exclude important small print, so include the full relevant notice.

Poster detection receives an upright resized copy with the board's geometry preserved. Automatic straightening and page correction run only on each isolated poster before its overview upload, using a preview capped at 768px in a background worker. A complete dominant light page on a uniform surround can be cropped and corrected from four corners; outside captions, clipped boundaries and ambiguous edges prevent that crop. Consistent long edges can justify mild tilt correction; clearly empty borders may be trimmed with padding. Otherwise the existing framing is kept. Original files and the original-resolution poster crops remain unchanged. Canvas resampling changes geometry without reconstructing text. No extra model request, service or CV dependency is added. Local-worker failure retains the original framing, and cancellation terminates the worker. Full-reading byte preservation remains as described below.

A qualifying poster needs a self-contained notice identity or message, rather than a branding strip, side slogan, footer or QR fragment. Mostly visible posters with small overlaps still qualify. A deterministic guard additionally rejects regions touching a photo edge (within 1%) when their thickness is at most 10% of that photo dimension and their actual pixel length is at least five times their thickness. Server and browser apply the same rule before poster overviews; interior flyers and ordinary clipped posters are retained. This guard does not establish that every remaining region is a genuine notice.

Overview requests include the current Asia/Seoul date and the user's assumption that notices were posted within the preceding two calendar months. The overview can recover an omitted year from a matching printed date or use a model `date_year` inference linked to the deadline. When the year remains missing, the browser can use a matching calendar date within 62 days of upload. **Source & checks** records when the overview relies on the recent-notice assumption. The **Expired** badge and list order use the same notice status, using Seoul time for a stated local closing hour. A past discount or application round has its own label when the notice remains open. The deadline countdown uses the date the photo was added. Full-instruction calendar years still represent printed evidence only.

For full instruction requests without an edit, images at or below **4,000,000 bytes** keep their original bytes. Larger files, up to the configured 25 MiB source cap, are prepared on your device before upload. The browser first tries full-resolution JPEG copies with bounded quality settings. If needed, it reduces dimensions without taking an originally larger image below a 2400-pixel long edge. If a usable copy still does not fit, it asks for a closer crop or smaller source. This preparation can affect tiny text; review the result against the retained original. It does not decode QR codes, run OCR, or upload the source to a separate image service.

**Cancel** aborts the browser request and the server forwards cancellation to the SDK when the disconnect is observed. Capacity is released only when analysis settles. A request already sent to the provider may still finish or be billed; cancellation is not a guarantee of no API charge.

The three built-in demos represent a university research recruitment poster, a scholarship notice, and an event/application announcement. Their images and JSON are synthetic fixtures. Loading a demo does not analyze an arbitrary uploaded image and does not measure a real model's accuracy.

### Saved instructions

**Save instructions** stores the validated result and original source image in this browser's IndexedDB. Uploading, generating, or viewing a result does not save it automatically. The bookmark button in the header opens the local library; opening an entry uses the stored result, uncertainty warnings, extracted details, and original image through the same renderer. Reopening does not call the analysis API or spend additional model credits. **Delete** removes an individual saved entry.

Uploaded photographs retain their original bytes in the saved entry, with a fixed 25 MiB saved-image limit. Built-in SVG demos are stored as inert PNG copies. Saving applies to individual analysis results and demos; the optional model-comparison view does not have a save action.

The library belongs to this browser profile and site origin. It is not synchronized between devices, profiles, or domains, and it is not a cloud backup. Clearing site data or browser storage eviction can remove saved entries. Only save documents you are comfortable retaining on this device, particularly when using a shared browser.

If IndexedDB is unavailable, permission is denied, or storage is full, the app reports that saving failed and keeps the current result available. Stored results are validated before reopening. Damaged records with usable identifiers appear as individually deletable placeholders; malformed identifiers or an incompatible storage format produce a library error while leaving saved data untouched. Damaged data is never silently rendered as reliable instructions. See `IMPLEMENTATION_STATUS.md` for the verification of this workflow and any remaining limitations.

The library reads metadata and optional thumbnails in pages of 12; original photo bytes load when an entry is opened. Checked document IDs are validated against confirmed documents and persist only for saved entries. Unsaved results use transient checkboxes. A failed progress write is reported rather than silently claiming it was saved.

**Export backup** downloads a local JSON file containing results, original photos, and checklist progress. **Import backup** validates the complete file before one atomic transaction: duplicate IDs do not overwrite existing notices, and any invalid or conflicting entry prevents the whole import. One backup is limited to 100 entries, 64 MiB of decoded photograph bytes, and a 96 MiB JSON file. Photos retain the 25 MiB per-image cap. Backups are sensitive local files; exporting does not upload them or provide encryption/cloud synchronization.

Previously saved entries are accepted only when they match one of four exact published older result schemas, then adapted for the current renderer. The immediately preceding format retains all canonical data and gains an empty priority-signals array; it is not re-analyzed or assigned invented evidence. Mixed-version or incomplete live responses cannot use this path. Adapters generate deterministic fact/action IDs, translate existing valid links, and preserve the exact original text/evidence and uncertainty. Historical `start`/`end` values cannot establish whether dates were ranges or alternatives, so their calendars become `unknown` while the complete date wording remains visible. Older actions use `participation: "unspecified"`; absent locations/groups/links remain empty rather than being invented. Old cost estimates are withheld because cache-write usage and actual tiers were not recorded. Original images are retained; reopening does not re-analyze them.

### Offline saved notices

The production build generates a service worker for the public app shell: the index, its built JavaScript/CSS assets, and favicon on an exact allowlist. It never caches API requests, uploaded photos, or model results. You must first visit online and successfully install the shell before offline reopening is available; browser storage policies can remove it. Offline mode disables new analysis while allowing the local saved library to be opened. If service-worker installation fails, the app reports that offline access was not enabled; an already open page can still read saved notices. The shell cache does not guarantee browser credential handling, permanent storage, or native phone behavior.

## Structured data and source transparency

`shared/schema.ts` is the authoritative schema shared by the server and frontend.

Existing saved results are not regenerated when instructions change. Re-analyze an image to use the new extraction rules.

The generated API schema requests source quotations/confidence before English fact text, and canonical details before derived actions. Field descriptions emphasize mandatory form entries, distinct document records, literal acronyms, and numeric endpoints. This keeps evidence available before interpretation without adding an OCR service or a second model call. Saved objects retain the same field set and do not need an ordering migration.

Inconsistent optional quantity endpoints withhold that numeric graphic and add visible uncertainty; complete canonical text and source evidence remain. Values are not guessed or silently repaired. Malformed required data, duplicate IDs and invalid calendars still fail validation. A neutral caption before an exact quoted website URL can be removed deterministically so the existing safe-link renderer receives the literal identifier; arbitrary instructions and negations are preserved.

Top-level fields include:

| Field                                               | Purpose                                                                                                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`                                            | Readable, unreadable, low quality, unsupported language, or not a document.                                                                              |
| `document`, `summary`, `language`                   | Document identity, short English context, and detected/output language.                                                                                  |
| `quality`                                           | Assessment and readable-image limitations.                                                                                                               |
| `action_flow`                                       | Numbered actions, short titles, instructions, icon identifiers, importance, and source excerpts.                                                         |
| `action_groups`                                     | Labeled activities with stable IDs and `sequence`, `independent`, or `alternatives` relationships.                                                       |
| `action_links`                                      | Evidence-backed references from an action to a supporting fact, with relationship certainty.                                                             |
| `priority_signals`                                  | Source-backed obligation, consequential-change, opportunity, or background signals referencing canonical fact/action IDs.                                |
| `relevance`                                         | Source-linked topics, audience scope, optional-opportunity scope and funding; required but nullable in fresh model output, optional in historical saves. |
| `deadlines`                                         | Supported date values, display wording, importance, and evidence.                                                                                        |
| `eligibility`, `requirements`, `documents_required` | Constraints and preparation checklists.                                                                                                                  |
| `locations`                                         | Labeled places with English text, original-language evidence, and certainty.                                                                             |
| `benefits`, `warnings`, `additional_information`    | Other relevant supported facts.                                                                                                                          |
| `contact`                                           | Nullable department, phone, email, website, and questions/support method facts.                                                                          |
| `extracted_information`                             | Supplemental material details not represented in another canonical section, with source evidence.                                                        |
| `uncertainties`                                     | Explicit field names, reasons, and optional source excerpts.                                                                                             |

All schema keys are required for strict Structured Outputs. Unpopulated sections use empty arrays; an absent contact or scalar value uses `null` where the schema permits it. Unreadable or ambiguous source details belong in `uncertainties`. All three importance sections remain visible. Empty sections say no information was confidently classified there; an empty extraction does not prove that a notice is safe to skip.

An evidence-bearing fact has this shape:

```json
{
  "id": "application-documents",
  "text": "Submit the application and research plan.",
  "source_quote": "신청서 및 연구계획서 제출",
  "certainty": "confirmed",
  "reason": null,
  "stage": "Initial application",
  "visual": null
}
```

Facts have stable `id` values unique across sections, contacts, and supplemental extracted details. Each material fact has one canonical semantic home; source-preserving action links reuse it. A location adds its activity `label`. `contact.method` retains a printed questions/support channel (for example, a recruitment Q&A board) without requiring invented office, telephone, email, or URL data. Optional `stage` identifies a source-stated phase. `visual` is null or a validated quantity (exact/minimum/maximum/range with units) or threshold table (`any`/`all`, numeric or literal alphanumeric grade values, units, and minimum/maximum/exact operators). Numeric visuals accompany the full canonical text so conditions and exclusions remain visible; mathematical validation does not verify the reading.

Actions have stable `id`, presentation `step`, `title`, `instruction`, allowlisted `icon`, `importance`, `source_quotes`, nullable `group_id`, `participation`, `condition`, `stage`, `attach_to_action_id`, and `attachment_source_quote`. Participation is `required`, `optional`, `conditional`, or `unspecified`; conditional actions must state a condition supported by their source quotes. Known group references and unique identifiers are required. A source-quoted attachment can nest a supporting action beneath its actual phase, such as documents brought to an interview. Missing, cyclic, self-referential, cross-group, or uncertain-parent attachments are withheld visibly and shown separately without implying a sequence. A number or shared audience does not establish a dependency.

Deadlines use `calendar.kind` (`single`, `range`, `alternatives`, `month`, or `unknown`) and `dates` containing `year`, `month`, and `day`. Missing years stay null; month-only dates have day null, including range/alternative endpoints; unknown calendars have no date endpoints. A `single` date requires a day and `month` requires no day. `time_text` retains printed times/timezones, and `tentative` identifies an explicitly provisional schedule. Calendar validity, cardinality, precision, duplicate alternatives, and explicit-year ranges are checked. Full wording stays in `display_text`; no current year, missing day, or time is invented.

`action_links` uses `action_id`, an allowlisted supporting `section`, `fact_id`, `source_quote`, `certainty`, and `reason`. Reordering a section does not change the target. Structurally malformed responses and ambiguous duplicate identifiers are rejected. A broken optional association is withheld with visible uncertainty while supported facts remain; no relationship is guessed to repair it. Links with blank evidence or uncertain endpoints do not become confirmed arrows. Contact links resolve a canonical contact fact by ID. Quotes and valid references are structured claims, not independent proof of a relationship.

The analyzer explicitly instructs the model to avoid invented dates, money, eligibility, documents, procedures, locations, and contact details. Validation rejects unknown keys, invalid enums, missing fields, malformed JSON, and oversized strings/collections. Normalization makes presentation step numbers sequential, downgrades blank/whitespace evidence per fact or action, and surfaces uncertainty and genuine image-quality issues. Supported facts are kept when another field lacks usable evidence. A narrow placement normalization recognizes original source quotes beginning with explicit `문의방법`/`문의처` labels as a questions/support method (when that field is empty), or `근무장소` as a workplace. It preserves the complete existing fact and ID and redirects existing links; it does not classify broad English prose, infer URLs/locations, or independently verify image pixels. Recruitment headcounts stated as `0명` are treated conservatively when the result asserts zero; this notation may be a placeholder rather than a confirmed absence of openings. The renderer keeps uncertain details visible for inspection and excludes them from confident instruction cards.

These measures protect the data contract; they do not prove that the model read the photograph correctly. A plausible source excerpt can itself be a model error. Always compare important details with the original notice, and evaluate factual accuracy separately from schema validity.

QR codes are ignored. The application does not scan or follow their destinations, and the model is instructed not to create facts or action steps from QR payloads. An ordinary URL or text printed independently of a QR code may still be extracted when readable and source-supported.

An optional action may still have a source-stated prerequisite, such as completing a survey after visiting a shop. Both the optional status and condition are retained. Display step numbers are reindexed in array order; relationships use stable IDs, so repeated display ordinals do not discard a readable notice or change its links. Duplicate stable IDs remain invalid.

## Visualization

After an explicit detail request, the full instruction renderer starts with a compact decision card instead of three expanded importance columns. `shared/displayPlan.ts` selects existing IDs for the first supported date (critical dates first), first supported benefit, and first root action. An uncertain first action is never skipped in order to promote a later one. Every selected fact keeps its complete wording and conditions; there is no hard truncation, additional summary generation, or extra model call. The 60–90 word design target is soft, so a complex condition can exceed it.

Named disclosures contain requirements/documents, procedures/contact, remaining dates/places, benefits, other information, and supported background. Empty sections disappear. Warnings and uncertainty remain signposted even while their complete readings are collapsed. Selected overview facts are removed from the remaining reading cards; the full extracted inventory and original remain available. Fact links automatically open the containing disclosure and move keyboard focus to the target. Checklist progress survives collapsing, saving, settings, and reopening.

**Why these levels?** groups identical policy explanations and lists every fact/action under its decision. Each item remains individually inspectable without repeating an importance badge and the same explanation throughout the main reading view. Colors distinguish importance; ordinary benefit/warning cards use neutral backgrounds. Source checks preserve exact quotations and photo zoom. The extraction schema, model instructions, importance thresholds, saved formats, and configured model are unchanged by this display change.

`shared/priority.ts` defines the deterministic source-detail policy (`notice-evidence-v2`). Its item badges describe source-based importance. With a confirmed profile or notice feedback, `shared/relevance.ts` adds the overall personal level described above (`personal-relevance-v2`); it does not rewrite those source-detail badges. Without either input, the overall result follows the source policy:

| Level                 | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Important             | Supported explicit obligation, consequential change, or a critical date/action for the source's audience or participants.                                                                                                                                                                                                                                                                                                                |
| Potentially important | Optional opportunities, other substantive details, and readings whose significance remains unresolved. This is the conservative fallback.                                                                                                                                                                                                                                                                                                |
| Can be skipped        | Only confirmed additional/supplemental nonessential background with an explicit supported background signal and no conflicting signal. Dates, actions, eligibility, documents, requirements, contacts, benefits, warnings, and uncertain readings cannot become green through a background signal. A misplaced supplemental fact with qualification, requirement or action wording is also withheld from green and flagged for checking. |

The overall notice uses its highest item priority. It can be green only when every extracted item is supported background and no source/quality uncertainty remains. An empty notice is not green. The policy uses no inferred eligibility, interests, countdown threshold, or automatic expiry downgrade. These are initial criteria, not empirically validated thresholds. A mandatory action inside an optional application is not a universal obligation. Without profiles, the interface explicitly says eligibility has not been checked.

The model extracts `priority_signals` with `kind`, `fact_ids`, `action_ids`, `source_quote`, `certainty`, and nullable `reason`; it does not choose final colors or author the policy explanations. Unknown, duplicate, or empty references are withheld with visible uncertainty. Evidence with blank quotes or uncertain targets cannot lower priority. Change the policy and its tests to change criteria; editing `Instruction.md` alone does not alter the deterministic rules.

Related steps stay within their complete source-supported process in the process's highest priority section; unrelated activities can appear at different levels. Each step retains its own label. This avoids connecting nonadjacent stages after filtering. Solid arrows require a complete confirmed sequence, and optional/conditional choices retain separate cues. Action anchors and fact anchors use separate DOM namespaces.

Reusable components preserve typed calendars, quantities, score tables, venues, safe contacts, checklists, stage attachments, and source controls. Required/critical facts are not truncated. The complete canonical inventory remains available in **View extracted information**. Missing or incorrect model readings still cannot be recovered by classification; source quotes and valid JSON do not establish factual accuracy.

## Pricing and research configuration

For the October 12 Luna pricing/speed comparison and Decisions API assessment, see [MODEL_OPTIONS.md](MODEL_OPTIONS.md). That dated research note does not change the runtime model, pricing, reasoning effort, or service tier. Responses + Structured Outputs remains the generation pipeline.

Token usage comes from the API response. Image token usage is included in the provider's reported input usage; the application does not estimate image tokens from dimensions.

Prices are configuration values in US dollars per million tokens:

```dotenv
MODEL_INPUT_PRICE_PER_MILLION=
MODEL_OUTPUT_PRICE_PER_MILLION=
MODEL_CACHED_INPUT_PRICE_PER_MILLION=
MODEL_CACHE_WRITE_PRICE_PER_MILLION=
MODEL_PRICE_SERVICE_TIER=default
```

Set them from the current [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) for the model being tested. The cost is an estimate computed from reported usage and configured prices. Missing usage or pricing is shown as unavailable rather than as zero. Configure cache-read and cache-write rates when their reported counts are nonzero. Input, cache reads, and cache writes are disjoint categories: ordinary input is `input - cache reads - cache writes`. Reasoning tokens are already included in output and are not charged twice. Missing categories, inconsistent usage, unconfirmed/different returned models, or a returned tier outside the configured pricing scope keep the estimate unavailable. Production and benchmark calculations use the same pure billing helper.

The optional developer panel shows requested and actual models, actual processing tier/reasoning effort, processing duration, input/output/cache-read/cache-write/reasoning tokens, estimated cost, schema validity, uncertainty, and hashes of the loaded prompts/schema. It is disabled by default. Model comparison is also an explicitly enabled developer feature with a server-side allowlist; normal users do not get an unrestricted model selector.

For example, enable comparison with actual compatible model IDs that your account can use:

```dotenv
DEBUG_PANEL_ENABLED=true
MODEL_COMPARISON_ENABLED=true
COMPARISON_MODELS=your-model-a,your-model-b
```

Use `MODEL_PRICING_JSON` for multiple models. Its shape is `{"your-model-a":{"input":RATE,"output":RATE,"cached_input":RATE,"cache_write":RATE,"service_tier":"default"}}`; replace `RATE` with each model's actual numeric price. Cache rates are optional only when their reported usage is zero. `service_tier` defaults to the Standard scope (`default`) when omitted. This map is server configuration and is not passed to the model.

Switching `OPENAI_MODEL` lets you analyze the same photograph with cheaper and more capable compatible models without source changes. Restart the server after changing configuration. Compare factual accuracy, actionable coverage, omissions, uncertainty, latency, and cost; valid JSON alone is not a measure of document understanding. Side-by-side comparison makes separate API calls and can incur a charge for each model, including partial failures after work has begun.

### Shared operational limits

`server/operations.ts` adds a daily analysis-attempt limit and optional estimated USD admission budget. Every model call in a comparison reserves an attempt; cancellation or a potentially billed failure does not make an already started attempt free. Days use UTC. The normal request-rate and concurrency checks also remain in place.

With `UPSTASH_REDIS_REST_URL` and its server-only token configured, atomic Redis scripts share counters and active leases across instances. See the official [Upstash Redis REST documentation](https://upstash.com/docs/redis/features/restapi) for the HTTPS endpoint and token. Use the same namespace for instances sharing a limit, or distinct namespaces for isolated environments. No uploaded photo, result, prompt, or contact is sent to this store. The shared store is optional and is not enabled merely by deploying this code.

Without Redis, counters are per process and reset on restart; they cannot impose a global limit across Vercel instances. `SHARED_LIMITS_REQUIRED=true` refuses analysis without the store. If a configured Redis store is unavailable, admission fails closed instead of silently falling back to weaker local counters.

On Vercel, the linked Redis integration can supply `KV_REST_API_URL` and `KV_REST_API_TOKEN` instead. Production and Preview can share one store with different `NOTICE_LIMIT_NAMESPACE` values and their own concurrent and daily limits.

A USD budget requires `ANALYSIS_BUDGET_RESERVATION_USD`: reserve a configured estimate before each attempt, then settle available usage-based costs. Unknown costs keep the reservation; actual costs may exceed it. This protects estimated admission, **not an invoice-level hard spending cap**. Choose reservations conservatively and use provider account controls as appropriate. Optional telemetry emits only fixed request IDs, outcome codes/status, durations, and cancellation flags; it does not log source content or provider error bodies.

## Privacy and security

- Uploads are validated using MIME type, file signature, and image decoding. A filename extension alone is insufficient.
- File-size and decoded-pixel limits bound accepted images. The API analysis endpoint is rate limited.
- Uploads and generated results stay transient unless you explicitly select **Save instructions**. That action stores the result and original source image in this browser's IndexedDB.
- The server does not permanently save uploaded images or model outputs. Saving or reopening a local entry does not upload the entry to a server or call OpenAI again.
- The application does not log image contents, extracted text, prompts, or API keys.
- Optional profile notes and feedback are saved locally. **Interpret text** explicitly sends the note to OpenAI; image requests never include the profile. Clear the profile separately from saved notices. Browser storage is not encrypted account storage.
- OpenAI requests use `store: false`. This controls response storage; it does **not** guarantee zero provider retention. Review the official [API data controls](https://developers.openai.com/api/docs/guides/your-data) for your account and use case.
- Live analysis sends the original image or its prepared copy to OpenAI, including visible personal information. Original bytes may contain image metadata. Obtain permission when needed and avoid uploading sensitive documents unnecessarily.
- The frontend renders text safely, and contact links are restricted to supported safe formats.

Document persistence is limited to explicit browser-local saves and manual local backup files. Optional Redis stores operational counters and hashed client identifiers, not documents. There is no server research database, automatic result archive, or cloud synchronization. Saved data stays until it is deleted or the browser removes the site's storage; it does not have an automatic retention deadline. Normal live analysis still sends an image to OpenAI, subject to the provider's data controls described above.

## Errors and limitations

### Invalid API key

An `API_INVALID_KEY` error means OpenAI rejected the credential with `401 invalid_api_key`. Replace `OPENAI_API_KEY` in the server `.env` with a valid key from the [OpenAI Platform API keys page](https://platform.openai.com/api-keys), save the file, and restart the server. Keep the key in server configuration; do not paste it into chat or frontend code. A key being present only means configuration is loaded, not that OpenAI has authenticated it.

Permission errors are reported separately. A restricted key must allow the Responses API endpoint, and the associated project must have access to the selected model. See the official [API error guide](https://developers.openai.com/api/docs/guides/error-codes). Model compatibility and account access are separate checks.

The server and UI handle unsupported type, excessive size, invalid image data, authentication failure, timeout, output limits, content filtering, malformed/refused model output, unreadable or non-document images, unsupported language, rate/daily limits, shared-store failure, network failure, and server failure. Incomplete results are not shown, and an output limit is not attributed to photograph quality. User-facing messages explain whether to choose another image, retake the photograph, retry later, or ask the operator to fix server configuration.

Korean and English notices are the intended scope. Small text, glare, shadows, dense tables, seals, handwriting, and strong perspective distortion can still defeat a multimodal model. The prototype cannot guarantee complete extraction or hallucination-free instructions. The analyzer is instructed to leave missing years, deadlines, amounts, and submission procedures unfilled; important details still require source comparison.

This remains a research prototype. Physical Android/iOS camera behavior, extraction accuracy, and comprehension need separate device/source evaluation. Shared operational limits require the optional Redis configuration; unconfigured local counters do not impose global budgets. Estimated reservations do not guarantee invoice limits. There is no mandatory OCR fallback or automatic second-model verification, and source quotes can themselves be wrong. HEIC is unsupported; rotation/cropping cannot repair glare or strong perspective. Offline access depends on a successfully cached shell and available browser storage. Authentication and deployment monitoring remain operator choices.

The local server binds to `127.0.0.1`. Vercel uses the separate exported Express application rather than this local listener.

## GitHub and Vercel deployment

The site is deployed at [notice-instructions.vercel.app](https://notice-instructions.vercel.app), connected to the private GitHub repository. Pushes to `main` create production deployments. Production credentials are sensitive Vercel environment variables; previews run without live credentials. See `IMPLEMENTATION_STATUS.md` for verified checks and remaining evaluation.

1. Push the reviewed source to GitHub. Keep `.env`, local secrets, uploaded photographs, generated model outputs, and private test artifacts excluded. A private repository is the default for this prototype.
2. Import the repository into Vercel with the **Vite** framework, `npm run build` as the build command, and `dist` as the output directory.
3. Add `OPENAI_API_KEY` and an explicitly selected `OPENAI_MODEL` in Vercel's server environment settings. Add pricing only when current rates are known. Keep debug and comparison flags disabled for the ordinary interface.
4. Deploy, then verify `/`, `/api/health`, `/api/config`, synthetic demos, their SVG assets, mobile layout, theme switching, and error handling. A successful live OpenAI call is a separate check; a configured key can still be invalid or lack model access.

`api/index.ts` exports one cached Express application per warm Node function instance. `vercel.json` serves the Vite build as static assets and rewrites `/api/:path*` to that handler. It enables Fluid compute, configures a 120-second function, and requests the `icn1` region. Verify availability of these settings for the Vercel account and plan. The hosted handler trusts one Vercel proxy hop for client-IP rate limiting; the local server does not trust forwarded headers.

Vercel Functions have a **4.5 MB request/response body limit**, including multipart overhead. The browser's 4,000,000-byte target leaves headroom; the configured source cap does not raise Vercel's platform limit. Direct API clients must also stay below the platform limit. An oversized platform request can be rejected before the application returns its usual JSON error. See the official [Vercel Function limits](https://vercel.com/docs/functions/limitations) and [function duration configuration](https://vercel.com/docs/functions/configuring-functions/duration).

The 120-second function limit leaves room for image decoding and result validation around the default 90-second provider timeout. If you change those settings, keep the function duration longer than the expected complete request. Sharp requires the Node runtime; do not move this handler to the Edge runtime. Static assets use Vercel's output directory rather than relying on Express static serving.

## Development and verification

```powershell
npm.cmd run format:check
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:e2e
npm.cmd run build
npm.cmd start
```

`npm run format` applies Prettier formatting. The production build type-checks the application and creates the Vite frontend in `dist`. `npm start` runs the TypeScript Express server and serves the built frontend on [http://localhost:3018](http://localhost:3018). Build first before using this production mode. This prototype uses `tsx` at runtime, so deployment must retain its runtime tooling.

Unit and component tests use synthetic fixtures and injected API mocks to exercise schema failures, optional sections, source content, uncertainty, long instructions, upload validation, error handling, and cost calculations without spending API credits. Playwright exercises the app in a browser, including mobile layout. If Playwright has no browser installed, install Chromium with `npx.cmd playwright install chromium` before running its suite.

Automated SDK mocks and synthetic demos verify behavior and request construction. They do not establish a successful paid API call or real phone-photo accuracy. Consult `IMPLEMENTATION_STATUS.md` for the actual checks performed, remaining limitations, and whether live-model testing was possible.

### Benchmarking Luna models on original photographs

The local evaluation runner compares GPT-5.6 Luna and GPT-6 Luna at explicit medium and low reasoning effort. It reuses the application's image validation, live-loaded instructions, strict schema, normalization, and readability rules; it does not change the configured website model. Use the supplied JSON configuration as a starting point and verify its image paths and current prices before running:

```powershell
npm.cmd run benchmark:luna -- scripts/luna-benchmark.example.json --dry-run
npm.cmd run benchmark:luna -- scripts/luna-benchmark.example.json
```

The dry run validates images and lists the request count without calling OpenAI. The example schedules five images, four model/effort combinations, and two repetitions: **40 paid requests**. It requests Standard processing explicitly, disables SDK retries, rotates configuration order, and records the returned model, reasoning effort, tier, token categories, failures, and timings. Cache reads and writes are separate input categories; reasoning tokens are included in output rather than billed twice. Unknown or inconsistent usage and unconfirmed processing tiers produce an unavailable cost instead of a guessed price. Estimates exclude unknown regional premiums and are not invoices.

Output is restricted to a child of the ignored `.evaluation` directory. The default records aggregate metadata without model content. Set `retain_results: true` explicitly when source review is needed; original photos are still read in place, while raw parsed and normalized results stay local and excluded from Git/Vercel. The output folder must be new. `--resume` requires the same configuration, images, prompts, schema, SDK, and relevant source hashes, and skips every previously started request to avoid duplicate spending. Interrupted requests may still be billed. Authentication/quota failures stop dispatch; already active requests may finish.

Timings exclude browser upload, rendering, and phone networking. Concurrent requests and cache state can affect them. Compare readable dates, amounts, eligibility exceptions, document lists, contacts, and action relationships against the original images; neither valid JSON nor a keyword score establishes accuracy. The October 13 pilot and its source-review limitations are documented in [MODEL_BENCHMARK.md](MODEL_BENCHMARK.md).

### Comparing layouts without another model call

Start the local app, then replay an existing result and image with the layout measurement script:

```powershell
npx.cmd tsx scripts/measure-layout.ts --url http://127.0.0.1:5178 --response "C:\path\to\result.json" --image "C:\path\to\notice.jpg" --label research-current
```

The script intercepts the local app's analysis request and supplies the JSON; it makes no model call. It measures primary-view words, section words, height, actions, arrows, extracted-view words, and overflow at phone and desktop sizes in light and dark themes. By default, it prints metrics and writes no artifacts. Add `--adapt-saved` only for a capture matching an exact previously published result schema. This research replay does not relax the live API contract.

To deliberately retain screenshots and metrics, add `--output-dir .evaluation/visual-comparison`. `.evaluation/` is excluded from Git and Vercel uploads. Screenshots may contain the source photograph and generated instructions; keep captures private. The application does not automatically save media or model outputs as part of normal analysis.

Compare old and new renderers using the **same JSON** to measure presentation changes. For model or prompt comparisons, hold the image and other settings constant, record what changed, and manually check dates, amounts, negations, conditions, documents, methods, and contacts against the photograph. A lower word count does not establish better comprehension or source fidelity, especially when text shifts between English and Korean. Real-image inference sends the image to OpenAI only when the server analyzer is called and can incur API charges; credentials stay in the server environment.

## Project structure

```text
shared/                   Strict schema, normalization, synthetic fixtures
Instruction.md            Editable live model rules, image request, and result-control map
server/                   Configuration, image validation, analyzer, API
src/                      React upload workflow and deterministic renderer
api/                      Vercel Node handler
tests/                    Browser smoke tests
scripts/                  Layout measurement using local response captures
vercel.json               Static build, API routing, and function limits
IMPLEMENTATION_PLAN.md    Design and acceptance plan
IMPLEMENTATION_STATUS.md Verified state and remaining work
```

The analyzer is the boundary for model experiments; keep provider calls there and retain the shared result contract. Add renderer features as deterministic components based on supported fields, rather than asking a model to generate HTML, SVG, or a final diagram.

`server/analyzer.ts` exports `analyzeDocument(image, model)` and `createDocumentAnalyzer(config, provider?)`. The factory's analyzer also accepts `{ signal }` as an optional third argument for cancellation. The former is a simple experiment entrypoint; use the factory to reuse one SDK client across repeated runs. A `ValidatedImage` contains the original `Buffer`, validated MIME, width, and height. Call `validateImage` first, then pass the validated image and an explicitly selected model to the analyzer. Tests inject an `AnalysisProvider` rather than contacting OpenAI. SDK automatic retries are disabled to avoid unexpected duplicate analysis charges.

## Relevance policy (November 8)

Color expresses relevance, not eligibility or reading confidence. Current priority matches become Important; Interested matches remain Potentially important; Not set remains neutral. Explicitly avoided optional topics can be Can be skipped when topic coverage is clear, even if a date or eligibility detail needs checking. Those warnings remain visible, including on collapsed skipped groups. Skipping is a relevance judgment, not a guarantee of safety or eligibility.

Overview follow-up distinguishes optional_steps from existing_duty. New applications, interviews and course-certificate attendance are optional future steps; they do not establish that the reader joined. Actual notices addressed to existing participants require review. Legacy present/unknown metadata remains conservative. Limited topic coverage and conflicting preferences block exclusion. Room-use rules are conditional on using the room. Full readings preserve source evidence, eligibility and uncertainty separately from topic ranking.
