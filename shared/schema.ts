import { z } from 'zod';
import { quotationIssue, removeUnquotedYears } from './evidence.js';
import { relevanceSchema } from './relevance.js';

const text = z.string().min(1).max(1600).regex(/\S/, 'Text cannot be blank.');
const shortText = z
  .string()
  .min(1)
  .max(160)
  .regex(/\S/, 'Text cannot be blank.');
const certainty = z.enum(['confirmed', 'uncertain']);
const importance = z.enum(['normal', 'critical']);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();

const stableId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);
const evidence = z
  .string()
  .max(1600)
  .describe(
    'Exact readable source text, preserving all values, qualifiers and subcaptions used in this item. For a table include the actual labels and corresponding values, not only its heading. Keep printed line breaks; do not insert ellipses, slash/semicolon separators, summaries or back-translations.',
  );
const publishedFactSchema = z.strictObject({
  source_quote: evidence,
  certainty,
  reason: text.nullable(),
  text: text.describe(
    'English meaning of the complete preceding source quote, including printed subject lists and subtypes beneath diagram stages. Keep undefined acronyms verbatim, never invent an expansion. Preserve every negation, alternative, qualifier, and named required field.',
  ),
});

export const visualFactSchema = z.union([
  z.strictObject({
    kind: z.literal('quantity'),
    minimum: z
      .number()
      .finite()
      .nonnegative()
      .nullable()
      .describe(
        'Source-stated lower value for exact, minimum, or range. Must be null for maximum; do not fill it with zero.',
      ),
    maximum: z
      .number()
      .finite()
      .nonnegative()
      .nullable()
      .describe(
        'Source-stated upper value for exact, maximum, or range. Must be null for minimum. For exact it equals minimum.',
      ),
    unit: shortText,
    bound: z
      .enum(['exact', 'minimum', 'maximum', 'range'])
      .describe(
        'exact: equal non-null endpoints; minimum: only minimum; maximum: only maximum; range: two ascending non-null endpoints. Use visual null if unsupported.',
      ),
  }),
  z.strictObject({
    kind: z.literal('thresholds'),
    match: z.enum(['any', 'all']),
    items: z
      .array(
        z.strictObject({
          label: shortText,
          value: z.union([z.number().finite().nonnegative(), shortText]),
          unit: shortText,
          operator: z.enum(['minimum', 'maximum', 'exact']),
        }),
      )
      .min(1)
      .max(12),
  }),
]);
export type VisualFact = z.infer<typeof visualFactSchema>;

export const factSchema = z.strictObject({
  id: stableId,
  ...publishedFactSchema.shape,
  stage: shortText.nullable(),
  visual: visualFactSchema.nullable(),
});
export type Fact = z.infer<typeof factSchema>;

export const locationSchema = z.strictObject({
  label: shortText,
  ...factSchema.shape,
});
export type Location = z.infer<typeof locationSchema>;

const groupId = z.string().min(1).max(64);
export const actionGroupSchema = z.strictObject({
  id: groupId,
  title: shortText,
  relationship: z.enum(['sequence', 'independent', 'alternatives']),
});
export type ActionGroup = z.infer<typeof actionGroupSchema>;

export const actionSchema = z.strictObject({
  id: stableId,
  step: z.number().int().min(1).max(30),
  group_id: groupId.nullable(),
  source_quotes: z
    .array(evidence)
    .min(1)
    .max(12)
    .describe(
      'Copy relevant canonical fact source_quote strings verbatim. Never re-transcribe the same passage differently while deriving an action.',
    ),
  certainty,
  reason: text.nullable(),
  title: shortText,
  instruction: text,
  icon: z.enum([
    'users',
    'document',
    'edit',
    'send',
    'calendar',
    'check',
    'search',
    'location',
    'money',
  ]),
  importance,
  participation: z.enum(['required', 'optional', 'conditional', 'unspecified']),
  condition: text
    .nullable()
    .describe(
      'Only an explicitly printed gate. A list of later selection stages does not establish an applicants-continuing condition; use null and unspecified participation when unstated.',
    ),
  stage: shortText.nullable(),
  attach_to_action_id: stableId.nullable(),
  attachment_source_quote: evidence
    .nullable()
    .describe(
      'Verbatim canonical source passage explicitly linking this action to that specific stage, otherwise null. A general interview does not establish a particular interview subtype.',
    ),
});
export type ActionStep = z.infer<typeof actionSchema>;

export const actionLinkSchema = z.strictObject({
  action_id: stableId,
  fact_id: stableId,
  section: z.enum([
    'deadlines',
    'locations',
    'eligibility',
    'requirements',
    'documents_required',
    'benefits',
    'warnings',
    'contact',
  ]),
  source_quote: evidence,
  certainty,
  reason: text.nullable(),
});
export type ActionLink = z.infer<typeof actionLinkSchema>;

export const calendarSchema = z.strictObject({
  kind: z.enum(['single', 'range', 'alternatives', 'month', 'unknown']),
  dates: z
    .array(
      z.strictObject({
        year: z
          .number()
          .int()
          .min(1)
          .max(9999)
          .nullable()
          .describe(
            'Only a fully printed year present in this deadline source_quote. Otherwise null: never propagate the poster title/application year, infer a century from a two-digit year, or use the current year.',
          ),
        month: z.number().int().min(1).max(12),
        day: z
          .number()
          .int()
          .min(1)
          .max(31)
          .nullable()
          .describe(
            'Printed day number, or null when only the month is given. Range and alternative endpoints may independently have month or day precision. Never invent a first/last day.',
          ),
      }),
    )
    .max(12),
  time_text: shortText.nullable(),
  tentative: z.boolean(),
});
export type Calendar = z.infer<typeof calendarSchema>;

const publishedDeadlineSchema = z.strictObject({
  source_quote: evidence,
  certainty,
  reason: text.nullable(),
  label: shortText,
  start: isoDate,
  end: isoDate,
  display_text: text,
  importance,
});
export const deadlineSchema = publishedDeadlineSchema
  .omit({ start: true, end: true })
  .extend({
    id: stableId,
    calendar: calendarSchema,
  });
export type Deadline = z.infer<typeof deadlineSchema>;

export const uncertaintySchema = z.strictObject({
  field: shortText,
  reason: text,
  source_quote: text.nullable(),
});
const facts = z.array(factSchema).max(60);

export const prioritySignalSchema = z.strictObject({
  kind: z.enum([
    'obligation',
    'consequential_change',
    'opportunity',
    'background',
  ]),
  fact_ids: z.array(stableId).max(120),
  action_ids: z.array(stableId).max(30),
  source_quote: evidence,
  certainty,
  reason: text.nullable(),
});
export type PrioritySignal = z.infer<typeof prioritySignalSchema>;

// Schema order requests evidence and canonical facts before derived actions.
// Relevance metadata is optional on older results; the model schema requires it.
// Source facts remain independent of personal preferences.
export const analysisSchema = z.strictObject({
  status: z.enum([
    'readable',
    'unreadable',
    'low_quality',
    'unsupported_language',
    'not_document',
  ]),
  document: z.strictObject({
    title_original: text.nullable(),
    title_english: shortText,
    organization: text.nullable(),
    document_type: shortText,
  }),
  language: z.strictObject({
    detected: shortText
      .nullable()
      .describe(
        'One dominant source-language code, e.g. ko for Korean with English terms. Never a combined label like ko,en or mixed. Null only if undetectable.',
      ),
    output: z.literal('en'),
  }),
  quality: z.strictObject({
    assessment: z.enum(['good', 'limited', 'unreadable']),
    issues: z.array(text).max(20),
  }),
  deadlines: z.array(deadlineSchema).max(30),
  locations: z.array(locationSchema).max(60),
  eligibility: facts,
  requirements: facts.describe(
    'Read mandatory form-entry and small-print rules. Include every explicitly required application field, even when it is not a document. Also preserve source-listed assessment subjects and interview subtypes in stage-specific records; the main stage heading does not replace its subcaptions. Preserve source-stated alternatives.',
  ),
  documents_required: facts.describe(
    'One record per distinct named document, including documents printed together on a single line. Each text names ONLY that document and its stage/condition, not the whole list before repeating other documents. Each quotation copies the full printed document line with its stated stage; repeated identical quotations are correct. Submission methods are actions, not documents. Preserve each literal name and stage; never merge a checklist into one paragraph.',
  ),
  benefits: facts,
  warnings: facts,
  contact: z.strictObject({
    department: factSchema.nullable(),
    phone: factSchema.nullable(),
    email: factSchema.nullable(),
    website: factSchema.nullable(),
    method: factSchema.nullable(),
  }),
  additional_information: facts,
  extracted_information: z
    .array(z.strictObject({ label: shortText, ...factSchema.shape }))
    .max(120),
  uncertainties: z.array(uncertaintySchema).max(720),
  action_groups: z.array(actionGroupSchema).max(30),
  action_flow: z.array(actionSchema).max(30),
  action_links: z.array(actionLinkSchema).max(90),
  priority_signals: z.array(prioritySignalSchema).max(120),
  summary: z.string().max(1000),
  relevance: relevanceSchema.nullable().optional(),
});
export type Analysis = z.infer<typeof analysisSchema>;
export const modelAnalysisSchema = analysisSchema.extend({
  relevance: relevanceSchema.nullable(),
});

const publishedDebugSchema = z.strictObject({
  model: z.string(),
  duration_ms: z.number().nonnegative(),
  input_tokens: z.number().int().nonnegative().nullable(),
  output_tokens: z.number().int().nonnegative().nullable(),
  cached_input_tokens: z.number().int().nonnegative().nullable(),
  estimated_cost_usd: z.number().nonnegative().nullable(),
  schema_validation: z.literal('valid'),
  uncertainty_detected: z.boolean(),
});
export const debugSchema = publishedDebugSchema.extend({
  returned_model: z.string().nullable(),
  service_tier: z.string().nullable(),
  reasoning_effort: z.string().nullable(),
  reasoning_tokens: z.number().int().nonnegative().nullable(),
  cache_write_tokens: z.number().int().nonnegative().nullable(),
  prompt_version: z.string(),
  schema_version: z.string(),
});
export type DebugInfo = z.infer<typeof debugSchema>;

export const resultSchema = z.strictObject({
  analysis: analysisSchema,
  debug: debugSchema.nullable(),
  synthetic: z.boolean(),
});
export type AnalysisResult = z.infer<typeof resultSchema>;

// Only device records may use published older shapes. Strict adapters cannot
// accept mixed versions or repair incomplete live responses.
const publishedActionSchema = actionSchema.omit({
  id: true,
  participation: true,
  condition: true,
  stage: true,
  attach_to_action_id: true,
  attachment_source_quote: true,
});
const publishedActionLinkSchema = actionLinkSchema
  .omit({ action_id: true, fact_id: true })
  .extend({
    section: z.enum([
      'deadlines',
      'locations',
      'eligibility',
      'requirements',
      'documents_required',
      'benefits',
      'warnings',
    ]),
    step: z.number().int().min(1).max(30),
    index: z.number().int().nonnegative(),
  });
const publishedFacts = z.array(publishedFactSchema).max(60);
const prePriorityAnalysisSchema = analysisSchema.omit({
  priority_signals: true,
});
const prePriorityResultSchema = resultSchema.extend({
  analysis: prePriorityAnalysisSchema,
});
const publishedAnalysisSchema = prePriorityAnalysisSchema.extend({
  action_flow: z.array(publishedActionSchema).max(30),
  action_groups: z
    .array(
      actionGroupSchema.extend({
        relationship: z.enum(['sequence', 'independent']),
      }),
    )
    .max(30),
  action_links: z.array(publishedActionLinkSchema).max(90),
  deadlines: z.array(publishedDeadlineSchema).max(30),
  locations: z.array(publishedFactSchema.extend({ label: shortText })).max(60),
  eligibility: publishedFacts,
  requirements: publishedFacts,
  documents_required: publishedFacts,
  benefits: publishedFacts,
  warnings: publishedFacts,
  contact: z.strictObject({
    department: publishedFactSchema.nullable(),
    phone: publishedFactSchema.nullable(),
    email: publishedFactSchema.nullable(),
    website: publishedFactSchema.nullable(),
  }),
  additional_information: publishedFacts,
  extracted_information: z
    .array(publishedFactSchema.extend({ label: shortText }))
    .max(120),
});
const publishedResultSchema = resultSchema.extend({
  analysis: publishedAnalysisSchema,
  debug: publishedDebugSchema.nullable(),
});
const templateAnalysisSchema = publishedAnalysisSchema.omit({
  action_links: true,
});
const templateResultSchema = publishedResultSchema.extend({
  analysis: templateAnalysisSchema,
});
const legacyActionSchema = publishedActionSchema.omit({ group_id: true });
const legacyAnalysisSchema = templateAnalysisSchema
  .omit({ locations: true, action_groups: true })
  .extend({ action_flow: z.array(legacyActionSchema).max(30) });
const legacyResultSchema = publishedResultSchema.extend({
  analysis: legacyAnalysisSchema,
});

function readPublishedResult(input: unknown) {
  const published = publishedResultSchema.safeParse(input);
  if (published.success) return published.data;
  const template = templateResultSchema.safeParse(input);
  if (template.success)
    return {
      ...template.data,
      analysis: { ...template.data.analysis, action_links: [] },
    };
  const legacy = legacyResultSchema.parse(input);
  return {
    ...legacy,
    analysis: {
      ...legacy.analysis,
      locations: [],
      action_groups: [],
      action_links: [],
      action_flow: legacy.analysis.action_flow.map((action) => ({
        ...action,
        group_id: null,
      })),
    },
  };
}

export function parseSavedResult(input: unknown): AnalysisResult {
  const current = resultSchema.safeParse(input);
  if (current.success) {
    return {
      ...current.data,
      analysis: normalizeAnalysis(current.data.analysis),
    };
  }
  const prePriority = prePriorityResultSchema.safeParse(input);
  if (prePriority.success)
    return {
      ...prePriority.data,
      analysis: normalizeAnalysis({
        ...prePriority.data.analysis,
        priority_signals: [],
      }),
    };
  const saved = readPublishedResult(input);
  const old = saved.analysis;
  const identified = <T extends z.infer<typeof publishedFactSchema>>(
    items: T[],
    section: string,
  ) =>
    items.map((item, index) => ({
      ...item,
      id: `${section}-${index + 1}`,
      stage: null,
      visual: null,
    }));
  const actionIds = new Map(
    old.action_flow.map((action) => [action.step, `action-${action.step}`]),
  );
  const deadlines = old.deadlines.map((item, index) => {
    validatePublishedDates(item);
    const { label, display_text, importance, source_quote, certainty, reason } =
      item;
    // Historical start/end do not distinguish alternatives from ranges. Preserve
    // exact text without inventing a date relationship or a missing year.
    return {
      label,
      display_text,
      importance,
      source_quote,
      certainty,
      reason,
      id: `deadlines-${index + 1}`,
      calendar: {
        kind: 'unknown' as const,
        dates: [],
        time_text: null,
        tentative: false,
      },
    };
  });
  return {
    ...saved,
    debug: saved.debug
      ? {
          ...saved.debug,
          // Older estimates did not report cache writes or the actual tier.
          estimated_cost_usd: null,
          returned_model: null,
          service_tier: null,
          reasoning_effort: null,
          reasoning_tokens: null,
          cache_write_tokens: null,
          prompt_version: 'legacy-unknown',
          schema_version: 'legacy-unknown',
        }
      : null,
    analysis: normalizeAnalysis({
      ...old,
      priority_signals: [],
      deadlines,
      ...Object.fromEntries(
        factSections.map((section) => [
          section,
          identified(old[section], section),
        ]),
      ),
      locations: identified(old.locations, 'locations'),
      extracted_information: identified(old.extracted_information, 'extracted'),
      contact: {
        ...Object.fromEntries(
          Object.entries(old.contact).map(([field, item]) => [
            field,
            item
              ? { ...item, id: `contact-${field}`, stage: null, visual: null }
              : null,
          ]),
        ),
        method: null,
      },
      action_links: old.action_links.map((link) => {
        const action_id = actionIds.get(link.step);
        if (!action_id || !old[link.section][link.index])
          throw new Error('The saved result has a broken action reference.');
        const { section, source_quote, certainty, reason } = link;
        return {
          section,
          source_quote,
          certainty,
          reason,
          action_id,
          fact_id: `${link.section}-${link.index + 1}`,
        };
      }),
      action_flow: old.action_flow.map((action) => ({
        ...action,
        id: actionIds.get(action.step),
        participation: 'unspecified',
        condition: null,
        stage: null,
        attach_to_action_id: null,
        attachment_source_quote: null,
      })),
    }),
  };
}
export const configSchema = z.strictObject({
  live_available: z.boolean(),
  debug_enabled: z.boolean(),
  comparison_enabled: z.boolean(),
  models: z.array(z.string()),
  max_image_bytes: z.number().positive(),
  overview_concurrency: z.number().int().min(1).max(2).optional(),
});
export type PublicConfig = z.infer<typeof configSchema>;
export const demoSummarySchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  image_url: z.string(),
});
export type DemoSummary = z.infer<typeof demoSummarySchema>;

export const comparisonSchema = z.strictObject({
  results: z.array(
    z.strictObject({
      model: z.string(),
      result: resultSchema.nullable(),
      error: z
        .strictObject({ code: z.string(), message: z.string() })
        .nullable(),
    }),
  ),
});
export type ComparisonResult = z.infer<typeof comparisonSchema>;

export function confirmed<T extends { certainty: string }>(items: T[]): T[] {
  return items.filter((item) => item.certainty === 'confirmed');
}

const factSections = [
  'eligibility',
  'requirements',
  'documents_required',
  'benefits',
  'warnings',
  'additional_information',
] as const;

export function getLinkedFact(
  analysis: Analysis,
  link: ActionLink,
): Fact | Deadline | Location | undefined {
  if (link.section === 'contact')
    return (
      Object.values(analysis.contact).find(
        (item) => item?.id === link.fact_id,
      ) ?? undefined
    );
  return analysis[link.section].find((item) => item.id === link.fact_id);
}

/** Printed role labels can correct field placement without translating new facts. */
function normalizePrintedRoles(result: Analysis): void {
  const website = result.contact.website;
  const captionedUrl = website?.text.match(
    /^(?:(?:recruitment|application|official)\s+)*(?:website|site|url|homepage|link):\s*(https?:\/\/\S+)$/i,
  )?.[1];
  // Copy only a single exact quoted identifier after a neutral caption. Never
  // strip instructions/negations or infer an address. Link safety stays in the UI.
  if (
    website?.certainty === 'confirmed' &&
    website.reason === null &&
    captionedUrl === website.source_quote.trim()
  )
    website.text = captionedUrl;
  const relocated = new Map<string, ActionLink['section']>();
  for (const section of ['additional_information', 'requirements'] as const) {
    result[section] = result[section].filter((item) => {
      if (
        result.contact.method === null &&
        /^\s*문\s*의\s*(?:방\s*법|처)(?=\s|[:：-]|$)/u.test(item.source_quote)
      ) {
        result.contact.method = item;
        relocated.set(item.id, 'contact');
        return false;
      }
      if (/^\s*근\s*무\s*장\s*소(?=\s|[:：-]|$)/u.test(item.source_quote)) {
        result.locations.push({ ...item, label: 'Work location' });
        relocated.set(item.id, 'locations');
        return false;
      }
      return true;
    });
  }
  for (const link of result.action_links) {
    const section = relocated.get(link.fact_id);
    if (section) link.section = section;
  }
}

function validatePublishedDates(
  item: z.infer<typeof publishedDeadlineSchema>,
): void {
  for (const date of [item.start, item.end]) {
    if (
      date &&
      (Number.isNaN(Date.parse(`${date}T00:00:00Z`)) ||
        new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date)
    )
      throw new Error('The saved result has an invalid calendar date.');
  }
  if (item.start && item.end && item.start > item.end)
    throw new Error('The saved result has a reversed date range.');
}

function hasDuplicateDates(dates: Calendar['dates']): boolean {
  return (
    new Set(dates.map((date) => `${date.year}:${date.month}:${date.day}`))
      .size !== dates.length
  );
}

function validateCalendar(calendar: Calendar): void {
  const { kind, dates } = calendar;
  const countValid =
    kind === 'unknown'
      ? dates.length === 0
      : kind === 'range'
        ? dates.length === 2
        : kind === 'alternatives'
          ? dates.length >= 2
          : dates.length === 1;
  if (!countValid)
    throw new Error(
      'The model returned invalid date alternatives or endpoints.',
    );
  for (const date of dates) {
    if (
      (kind === 'month' && date.day !== null) ||
      (kind === 'single' && date.day === null)
    )
      throw new Error('The model returned an incompatible date precision.');
    const monthDays = [
      31,
      date.year === null ||
      date.year % 400 === 0 ||
      (date.year % 4 === 0 && date.year % 100 !== 0)
        ? 29
        : 28,
      31,
      30,
      31,
      30,
      31,
      31,
      30,
      31,
      30,
      31,
    ];
    if (date.day !== null && date.day > monthDays[date.month - 1])
      throw new Error('The model returned an invalid calendar date.');
  }
  if (kind === 'range') {
    const [first, last] = dates;
    // Compare only shared precision. A missing day is not day zero, and an
    // unprinted year cannot establish that a December–January period is reversed.
    const reversed =
      first.year !== null &&
      last.year !== null &&
      (first.year > last.year ||
        (first.year === last.year &&
          (first.month > last.month ||
            (first.month === last.month &&
              first.day !== null &&
              last.day !== null &&
              first.day > last.day))));
    if (reversed) throw new Error('The model returned a reversed date range.');
  }
  if (kind === 'alternatives' && hasDuplicateDates(dates))
    throw new Error('The model returned duplicate date alternatives.');
}

function consistentVisual(visual: VisualFact | null): boolean {
  if (!visual || visual.kind === 'thresholds') return true;
  const { minimum, maximum, bound } = visual;
  return bound === 'exact'
    ? minimum !== null && minimum === maximum
    : bound === 'minimum'
      ? minimum !== null && maximum === null
      : bound === 'maximum'
        ? maximum !== null && minimum === null
        : minimum !== null && maximum !== null && minimum <= maximum;
}

function ambiguousRecruitmentHeadcount(
  analysis: Analysis,
  item: {
    source_quote?: string;
    source_quotes?: string[];
    text?: string;
    instruction?: string;
    visual?: VisualFact | null;
  },
): boolean {
  const context = `${analysis.document.document_type} ${analysis.document.title_original ?? ''} ${analysis.document.title_english}`;
  if (!/recruit|hiring|채용|모집|선발/i.test(context)) return false;
  const quotes = item.source_quotes ?? [item.source_quote ?? ''];
  if (!quotes.some((quote) => /(?<!\d)0\s*명/.test(quote))) return false;
  const visual = item.visual;
  return (
    (visual?.kind === 'quantity' &&
      visual.minimum === 0 &&
      visual.maximum === 0 &&
      /people|persons?|positions?|openings?|hires?|jobs?|staff|students?|members?/i.test(
        visual.unit,
      )) ||
    /(?:\b0\b|\bzero\b)/i.test(item.text ?? item.instruction ?? '')
  );
}

function normalizeAttachments(
  result: Analysis,
  uncertainties: Analysis['uncertainties'],
): void {
  const actions = new Map(
    result.action_flow.map((action) => [action.id, action]),
  );
  // Validate against the original graph before changing it; otherwise a broken
  // cycle could be hidden by detaching its first member during iteration.
  const invalid = new Set<string>();
  for (const action of result.action_flow) {
    const parentId = action.attach_to_action_id;
    if (parentId === null) {
      if (action.attachment_source_quote !== null) invalid.add(action.id);
      continue;
    }
    const parent = actions.get(parentId);
    if (
      !parent ||
      !action.attachment_source_quote?.trim() ||
      parent.id === action.id ||
      parent.group_id !== action.group_id ||
      parent.certainty !== 'confirmed' ||
      action.certainty !== 'confirmed'
    ) {
      invalid.add(action.id);
      continue;
    }
    const path = new Set([action.id]);
    let current: ActionStep | undefined = parent;
    while (current) {
      if (path.has(current.id)) {
        invalid.add(action.id);
        break;
      }
      path.add(current.id);
      current =
        current.attach_to_action_id === null
          ? undefined
          : actions.get(current.attach_to_action_id);
    }
  }
  // A descendant of a withheld association cannot retain that implied stage.
  let changed = true;
  while (changed) {
    changed = false;
    for (const action of result.action_flow)
      if (
        action.attach_to_action_id !== null &&
        invalid.has(action.attach_to_action_id) &&
        !invalid.has(action.id)
      ) {
        invalid.add(action.id);
        changed = true;
      }
  }
  for (const action of result.action_flow) {
    if (!invalid.has(action.id)) continue;
    const field = `Action attachment: ${action.title}`.slice(0, 160);
    const reason =
      'The action-to-stage relationship could not be confirmed. It is shown separately without implying a sequence.';
    if (
      !uncertainties.some(
        (item) => item.field === field && item.reason === reason,
      )
    )
      uncertainties.push({
        field,
        reason,
        source_quote: action.attachment_source_quote?.trim()
          ? action.attachment_source_quote
          : null,
      });
    action.attach_to_action_id = null;
    action.attachment_source_quote = null;
    action.group_id = null;
  }
}

/** Keep uncertain data inspectable and add explicit warnings instead of promoting it. */
export function normalizeAnalysis(input: unknown): Analysis {
  const result = analysisSchema.parse(input);
  normalizePrintedRoles(result);
  const actionIds = new Set<string>();
  result.action_flow.forEach((action, index) => {
    if (actionIds.has(action.id))
      throw new Error('The model returned duplicate action identifiers.');
    actionIds.add(action.id);
    if (action.participation === 'conditional' && action.condition === null)
      throw new Error(
        'Conditional actions must have an explicit source-supported condition.',
      );
    action.step = index + 1;
  });
  const groupIds = new Set<string>();
  for (const group of result.action_groups) {
    if (groupIds.has(group.id))
      throw new Error('The model returned duplicate action group identifiers.');
    groupIds.add(group.id);
  }
  for (const action of result.action_flow) {
    if (action.group_id !== null && !groupIds.has(action.group_id))
      throw new Error('The model referenced an unknown action group.');
  }
  const factIds = new Set<string>();
  const allFacts = [
    ...result.deadlines,
    ...result.locations,
    ...factSections.flatMap((section) => result[section]),
    ...result.extracted_information,
    ...Object.values(result.contact).filter((item) => item !== null),
  ];
  const uncertainties = [...result.uncertainties];
  for (const item of allFacts) {
    if (factIds.has(item.id))
      throw new Error('The model returned duplicate fact identifiers.');
    factIds.add(item.id);
    if ('visual' in item && !consistentVisual(item.visual)) {
      // Numeric graphics are optional. Never guess endpoints or discard the
      // canonical wording just because its separate display data is inconsistent.
      item.visual = null;
      uncertainties.push({
        field: `Numeric visual: ${item.id}`,
        reason:
          'A numeric diagram had inconsistent bounds and was withheld. Check the amount and conditions in the text against the original.',
        source_quote: item.source_quote.trim() || null,
      });
    }
    if ('calendar' in item) {
      const checked = removeUnquotedYears(item);
      const alternativesCollapsed =
        checked.removed.length > 0 &&
        item.calendar.kind === 'alternatives' &&
        !hasDuplicateDates(item.calendar.dates) &&
        hasDuplicateDates(checked.deadline.calendar.dates);
      item.calendar = checked.deadline.calendar;
      item.display_text = checked.deadline.display_text;
      if (checked.removed.length)
        uncertainties.push({
          field: `Date year: ${item.id}`,
          reason:
            'A calendar year absent from this date’s source quotation was removed. Check the original for its year; surrounding dates do not establish it.',
          source_quote: item.source_quote.trim() || null,
        });
      if (alternativesCollapsed) {
        item.calendar = { ...item.calendar, kind: 'unknown', dates: [] };
        uncertainties.push({
          field: `Date visual: ${item.id}`,
          reason:
            'The alternative dates could not be distinguished in the calendar after unprinted years were removed. The graphic was withheld; check the original wording.',
          source_quote: item.source_quote.trim() || null,
        });
      }
      validateCalendar(item.calendar);
    }
  }
  const linkKeys = new Set<string>();
  const retainedLinks: ActionLink[] = [];
  for (const link of result.action_links) {
    const key = `${link.action_id}:${link.fact_id}`;
    if (linkKeys.has(key))
      throw new Error('The model returned duplicate action context links.');
    linkKeys.add(key);
    if (!actionIds.has(link.action_id) || !getLinkedFact(result, link)) {
      const field = `Action context: ${link.action_id}, ${link.fact_id}`.slice(
        0,
        160,
      );
      const reason =
        'A connection referred to an unavailable action or fact and was not shown. Check the source for its relationship.';
      if (
        !uncertainties.some(
          (item) => item.field === field && item.reason === reason,
        )
      )
        uncertainties.push({
          field,
          reason,
          source_quote: link.source_quote.trim() ? link.source_quote : null,
        });
      continue;
    }
    retainedLinks.push(link);
  }
  result.action_links = retainedLinks;
  const note = (
    field: string,
    item: {
      certainty: string;
      reason: string | null;
      source_quote?: string;
      source_quotes?: string[];
      visual?: VisualFact | null;
      text?: string;
      instruction?: string;
    },
  ) => {
    const quotes = item.source_quotes ?? [item.source_quote ?? ''];
    if (ambiguousRecruitmentHeadcount(result, item)) {
      item.certainty = 'uncertain';
      item.reason ||=
        'The recruitment headcount is printed as 0명, which may be a placeholder. The number of openings is not confirmed; do not interpret it as zero.';
    }
    if (!quotes.some((quote) => quote.trim().length > 0)) {
      item.certainty = 'uncertain';
      item.reason ||=
        'No readable source text supports this information. Check the original notice.';
    }
    const issue = quotationIssue(item);
    if (issue) {
      item.certainty = 'uncertain';
      item.reason ||= issue;
    }
    // A reason describes doubt; contradictory "confirmed" data stays conservative.
    if (item.reason !== null) item.certainty = 'uncertain';
    if (item.certainty !== 'uncertain') return;
    field = field.slice(0, 160);
    const reason =
      item.reason ||
      'This information could not be read confidently. Check the original notice.';
    if (
      !uncertainties.some(
        (entry) => entry.field === field && entry.reason === reason,
      )
    ) {
      uncertainties.push({
        field,
        reason,
        source_quote: quotes.find((quote) => quote.trim().length > 0) || null,
      });
    }
  };
  result.action_flow = result.action_flow.map((item, index) => ({
    ...item,
    step: index + 1,
  }));
  result.action_flow.forEach((item) =>
    note(`Step ${item.step}: ${item.title}`, item),
  );
  result.deadlines.forEach((item) => note(`Deadline: ${item.label}`, item));
  for (const field of factSections) {
    result[field].forEach((item, index) => note(`${field} ${index + 1}`, item));
  }
  result.locations.forEach((item) => note(`Location: ${item.label}`, item));
  for (const [field, item] of Object.entries(result.contact))
    if (item) note(`Contact: ${field}`, item);
  result.extracted_information.forEach((item) => note(item.label, item));
  normalizeAttachments(result, uncertainties);
  result.action_links.forEach((item) => {
    const action = result.action_flow.find(
      (action) => action.id === item.action_id,
    )!;
    const target = getLinkedFact(result, item)!;
    if (action.certainty !== 'confirmed' || target.certainty !== 'confirmed') {
      item.certainty = 'uncertain';
      item.reason ||=
        'A linked action or fact needs source review; this connection is not shown as confirmed.';
    }
    note(`Action context: ${item.action_id}, ${item.fact_id}`, item);
  });
  result.priority_signals = result.priority_signals.filter((signal) => {
    const validTargets =
      signal.fact_ids.length + signal.action_ids.length > 0 &&
      signal.fact_ids.every((id) => factIds.has(id)) &&
      signal.action_ids.every((id) => actionIds.has(id)) &&
      new Set(signal.fact_ids).size === signal.fact_ids.length &&
      new Set(signal.action_ids).size === signal.action_ids.length;
    if (!validTargets) {
      const field = `Importance evidence: ${signal.kind}`;
      const reason =
        'An importance explanation referenced missing or repeated information and was withheld. The notice facts remain available.';
      if (
        !uncertainties.some(
          (item) => item.field === field && item.reason === reason,
        )
      )
        uncertainties.push({
          field,
          reason,
          source_quote: signal.source_quote.trim() || null,
        });
      return false;
    }
    if (
      signal.fact_ids.some(
        (id) =>
          allFacts.find((item) => item.id === id)?.certainty !== 'confirmed',
      ) ||
      signal.action_ids.some(
        (id) =>
          result.action_flow.find((item) => item.id === id)?.certainty !==
          'confirmed',
      )
    ) {
      signal.certainty = 'uncertain';
      signal.reason ||=
        'The information supporting this importance judgment needs source review.';
    }
    note(`Importance evidence: ${signal.kind}`, signal);
    return true;
  });
  for (const issue of result.quality.issues) {
    if (!uncertainties.some((entry) => entry.reason === issue))
      uncertainties.push({
        field: 'Image quality',
        reason: issue,
        source_quote: null,
      });
  }
  result.uncertainties = uncertainties;
  return analysisSchema.parse(result);
}
