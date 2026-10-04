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

export const actionSchema = z.strictObject({
  step: z.number().int().min(1).max(30),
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
  deadlines: z.array(deadlineSchema).max(30),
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
  for (const [field, item] of Object.entries(result.contact))
    if (item) note(`Contact: ${field}`, item);
  result.extracted_information.forEach((item) => note(item.label, item));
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
