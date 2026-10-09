# October 9 visual-reading comparison

The comparison used two original phone photographs from the user's `Korean Images` folder: `_01.jpg` (undergraduate research funding) and `_03.jpg` (Seoul Good Price Businesses). Original JPEG bytes went directly through the existing multimodal analyzer. Both versions used the configured `gpt-5.6-luna` model, with the same image-detail and output-token settings. The baseline was captured before code/prompt changes.

## Visible wording

Counts are whitespace-separated tokens in the rendered question template at 390 CSS pixels. They include visible headings, buttons, calendar values and necessary original-language labels. Closed details are excluded. This measures displayed wording, not comprehension or extraction accuracy.

| Source                | Old pipeline + renderer | New renderer, same old result | New pipeline + renderer | Overall reduction |
| --------------------- | ----------------------: | ----------------------------: | ----------------------: | ----------------: |
| Research support      |                     336 |                           315 |                     271 |             19.3% |
| Good Price Businesses |                     323 |                           305 |                     311 |              3.7% |

Replaying the identical old results isolates presentation changes: the original facts and extracted inventory remain available, while redundant labels and additional prose leave the default view. Fresh analysis changes extraction as well as wording, so its improvement cannot be attributed to the renderer alone.

At 390 pixels, the research template changed from 4,339 to 4,267 pixels tall. The shop template changed from 3,573 to 4,074 pixels tall: it now retains three labeled discovery channels and their relationships, and the calendar/fact visuals take space. Lower word counts do not establish less scrolling or faster comprehension. All replayed views passed overflow/browser-error checks at 320, 390 and 1,280 pixels, including light and dark phone layouts.

## Source-critical review

Two independent code reviewers inspected the original photos and checked the following facts against the actual model outputs. These are bounded checklists, not complete poster ground truth.

The research result retains the September 7–October 5, 2026 period; recognized research-course and supervision conditions; up to KRW 300,000 per person; two installments with a results report required for the second; the restriction on both funding and participation for the same research supported by the specified programme; S Plus submission; four distinct initial forms; and the printed phone/email. The old result merged two distinct application forms and mixed the later report into the initial checklist. The new result separates the four forms and keeps the report as a later action/condition.

The shop result retains September 14–November 30, 2026 and the budget-exhaustion early end; 5% cashback for the specified gift-certificate payment, capped at KRW 50,000 per person per month; a KRW 5,000 gift certificate awarded by draw after the satisfaction survey; and all three discovery channels, including the literal Korean map search query. Cashback and the survey stay independent, without an arrow implying that cashback participation is required for the survey. Printed discovery platforms are labeled online channels; no physical shop address or QR-derived URL was invented in the checked samples.

The final outputs use English explanations with original form/query labels where those labels help readers act. Intermediate revisions were rejected for excessive repeated prose and unexplained Korean/Chinese text. They were not published. A remaining observed error is that the final research `title_original` omitted the readable word `연구활동`. The model did not flag it as uncertain. Valid JSON, plausible source quotes and this checklist do not prove complete or accurate extraction.

## Latency and usage

| Source                | Baseline analyzer duration | Final analyzer duration | Baseline input/output tokens | Final input/output tokens |
| --------------------- | -------------------------: | ----------------------: | ---------------------------: | ------------------------: |
| Research support      |                   22.170 s |                28.374 s |               13,807 / 1,901 |            14,817 / 2,684 |
| Good Price Businesses |                   23.773 s |                28.638 s |               13,807 / 1,955 |            14,817 / 2,835 |

These are individual analyzer runs, including provider work and result validation; they exclude browser upload and rendering. The fuller inventory and relationship evidence increase output. No speed or cost improvement is claimed. API cost is unavailable because model pricing was not configured. Intermediate prompt experiments incurred additional calls and are excluded from the final-pair table.

## Reproducing the layout comparison

`scripts/measure-layout.ts` injects an existing response into the browser workflow and makes no analysis request. Pass `--adapt-saved` to replay either published older saved shape through the current renderer. Without `--output-dir`, it prints aggregate layout metrics only. An explicit output directory also writes screenshots and metrics.

Raw responses and screenshots for this run remain only in the explicitly configured, ignored `.evaluation/visual-comparison` directory. It is excluded from Git and deployment uploads. Original photos were not copied into the repository or published. Normal application requests still do not store source images or results automatically.

Further evaluation should use more notice types, complete annotated ground truth, physical phones, and student comprehension tasks. The two checked photographs establish a working comparison process and reveal concrete improvements and remaining limits.
