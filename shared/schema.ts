import { z } from 'zod';

const text = z.string().min(1).max(1600);
const shortText = z.string().min(1).max(160);
const certainty = z.enum(['confirmed', 'uncertain']);
const importance = z.enum(['normal', 'critical']);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();

export const factSchema = z.strictObject({
  text,
  source_quote: text,
  certainty,
  reason: text.nullable(),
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
  relationship: z.enum(['sequence', 'independent']),
});
export type ActionGroup = z.infer<typeof actionGroupSchema>;

export const actionSchema = z.strictObject({
  step: z.number().int().min(1).max(30),
  group_id: groupId.nullable(),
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
  source_quotes: z.array(text).min(1).max(12),
  certainty,
  reason: text.nullable(),
});
export type ActionStep = z.infer<typeof actionSchema>;

export const actionLinkSchema = z.strictObject({
  step: z.number().int().min(1).max(30),
  section: z.enum([
    'deadlines',
    'locations',
    'eligibility',
    'requirements',
    'documents_required',
    'benefits',
    'warnings',
  ]),
  index: z.number().int().nonnegative(),
  source_quote: text.regex(/\S/, 'Relationship evidence cannot be blank.'),
  certainty,
  reason: text.nullable(),
});
export type ActionLink = z.infer<typeof actionLinkSchema>;

export const deadlineSchema = z.strictObject({
  label: shortText,
  start: isoDate,
  end: isoDate,
  display_text: text,
  importance,
  source_quote: text,
  certainty,
  reason: text.nullable(),
});
export type Deadline = z.infer<typeof deadlineSchema>;

export const uncertaintySchema = z.strictObject({
  field: shortText,
  reason: text,
  source_quote: text.nullable(),
});
const facts = z.array(factSchema).max(60);

// All keys are required for strict Structured Outputs; absent sections use [] or null.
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
  summary: z.string().max(1000),
  language: z.strictObject({
    detected: shortText.nullable(),
    output: z.literal('en'),
  }),
  quality: z.strictObject({
    assessment: z.enum(['good', 'limited', 'unreadable']),
    issues: z.array(text).max(20),
  }),
  action_flow: z.array(actionSchema).max(30),
  action_groups: z.array(actionGroupSchema).max(30),
  action_links: z.array(actionLinkSchema).max(90),
  deadlines: z.array(deadlineSchema).max(30),
  locations: z.array(locationSchema).max(60),
  eligibility: facts,
  requirements: facts,
  documents_required: facts,
  benefits: facts,
  warnings: facts,
  contact: z.strictObject({
    department: factSchema.nullable(),
    phone: factSchema.nullable(),
    email: factSchema.nullable(),
    website: factSchema.nullable(),
  }),
  additional_information: facts,
  extracted_information: z
    .array(z.strictObject({ label: shortText, ...factSchema.shape }))
    .max(120),
  uncertainties: z.array(uncertaintySchema).max(720),
});
export type Analysis = z.infer<typeof analysisSchema>;

export const debugSchema = z.strictObject({
  model: z.string(),
  duration_ms: z.number().nonnegative(),
  input_tokens: z.number().int().nonnegative().nullable(),
  output_tokens: z.number().int().nonnegative().nullable(),
  cached_input_tokens: z.number().int().nonnegative().nullable(),
  estimated_cost_usd: z.number().nonnegative().nullable(),
  schema_validation: z.literal('valid'),
  uncertainty_detected: z.boolean(),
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
const templateAnalysisSchema = analysisSchema.omit({ action_links: true });
const templateResultSchema = resultSchema.extend({
  analysis: templateAnalysisSchema,
});
const legacyActionSchema = actionSchema.omit({ group_id: true });
const legacyAnalysisSchema = templateAnalysisSchema
  .omit({ locations: true, action_groups: true })
  .extend({ action_flow: z.array(legacyActionSchema).max(30) });
const legacyResultSchema = resultSchema.extend({
  analysis: legacyAnalysisSchema,
});

export function parseSavedResult(input: unknown): AnalysisResult {
  const current = resultSchema.safeParse(input);
  if (current.success) {
    return {
      ...current.data,
      analysis: normalizeAnalysis(current.data.analysis),
    };
  }
  const template = templateResultSchema.safeParse(input);
  if (template.success) {
    return {
      ...template.data,
      analysis: normalizeAnalysis({
        ...template.data.analysis,
        action_links: [],
      }),
    };
  }
  const legacy = legacyResultSchema.parse(input);
  return {
    ...legacy,
    analysis: normalizeAnalysis({
      ...legacy.analysis,
      locations: [],
      action_groups: [],
      action_links: [],
      action_flow: legacy.analysis.action_flow.map((action) => ({
        ...action,
        group_id: null,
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

/** Keep uncertain data inspectable and add explicit warnings instead of promoting it. */
export function normalizeAnalysis(input: unknown): Analysis {
  const result = analysisSchema.parse(input);
  const stepPositions = new Map<number, number>();
  result.action_flow.forEach((action, index) => {
    if (stepPositions.has(action.step))
      throw new Error('The model returned duplicate action step identifiers.');
    stepPositions.set(action.step, index + 1);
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
  const linkKeys = new Set<string>();
  for (const link of result.action_links) {
    const step = stepPositions.get(link.step);
    if (step === undefined)
      throw new Error('The model linked to an unknown action step.');
    if (!result[link.section][link.index])
      throw new Error('The model linked to an unknown supporting fact.');
    const key = `${step}:${link.section}:${link.index}`;
    if (linkKeys.has(key))
      throw new Error('The model returned duplicate action context links.');
    linkKeys.add(key);
    link.step = step;
  }
  const uncertainties = [...result.uncertainties];
  const note = (
    field: string,
    item: {
      certainty: string;
      reason: string | null;
      source_quote?: string;
      source_quotes?: string[];
    },
  ) => {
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
        source_quote: item.source_quote || item.source_quotes?.[0] || null,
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
  for (const item of result.deadlines) {
    for (const date of [item.start, item.end]) {
      if (
        date &&
        (Number.isNaN(Date.parse(`${date}T00:00:00Z`)) ||
          new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date)
      ) {
        throw new Error('The model returned an invalid calendar date.');
      }
    }
    if (item.start && item.end && item.start > item.end)
      throw new Error('The model returned a reversed date range.');
  }
  for (const field of [
    'eligibility',
    'requirements',
    'documents_required',
    'benefits',
    'warnings',
    'additional_information',
  ] as const) {
    result[field].forEach((item, index) => note(`${field} ${index + 1}`, item));
  }
  result.locations.forEach((item) => note(`Location: ${item.label}`, item));
  for (const [field, item] of Object.entries(result.contact))
    if (item) note(`Contact: ${field}`, item);
  result.extracted_information.forEach((item) => note(item.label, item));
  result.action_links.forEach((item) =>
    note(
      `Action context: Step ${item.step}, ${item.section} ${item.index + 1}`,
      item,
    ),
  );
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
