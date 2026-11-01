import { z } from 'zod';

export const categories = [
  { id: 'funding', label: 'Scholarships and funding' },
  { id: 'research', label: 'Research opportunities' },
  { id: 'careers', label: 'Internships and employment' },
  { id: 'academic', label: 'Academic requirements' },
  { id: 'events', label: 'Events and activities' },
  { id: 'housing', label: 'Housing' },
  { id: 'support', label: 'Student support' },
  { id: 'sports', label: 'Sports' },
] as const;
export const categorySchema = z.enum(categories.map((item) => item.id));
export type Category = z.infer<typeof categorySchema>;
export const preferenceSchema = z.enum([
  'unset',
  'priority',
  'interested',
  'avoid',
]);
export type Preference = z.infer<typeof preferenceSchema>;
export const studyLevels = [
  { id: 'undergraduate', label: 'Undergraduate' },
  { id: 'masters', label: 'Master’s student' },
  { id: 'doctoral', label: 'Doctoral student' },
  { id: 'not_student', label: 'Not currently a student' },
] as const;
export const studyLevelSchema = z.enum(studyLevels.map((item) => item.id));
const shortText = z.string().trim().min(1).max(160);
export const goalSchema = z.strictObject({
  label: shortText,
  category: categorySchema.nullable(),
  preference: z.enum(['priority', 'interested', 'avoid']),
  keywords: z.array(z.string().trim().min(1).max(60)).max(6),
  requires_funding: z.boolean(),
});
export type Goal = z.infer<typeof goalSchema>;
export const interpretationSchema = z.strictObject({
  suggestions: z
    .array(
      goalSchema.extend({
        source_text: z
          .string()
          .min(1)
          .max(1000)
          .describe(
            'Exact contiguous substring copied from the user note, preserving original spelling and punctuation. Do not paraphrase or combine phrases.',
          ),
      }),
    )
    .max(8),
  unresolved: z.array(z.string().min(1).max(240)).max(8),
});
export type Interpretation = z.infer<typeof interpretationSchema>;
export const editableInterpretationSchema = interpretationSchema.extend({
  suggestions: z
    .array(
      goalSchema.extend({
        label: z.string().max(160),
        keywords: z.array(z.string().max(365)).max(20),
        source_text: z.string().max(1000),
      }),
    )
    .max(8),
});
export const interpretationRequestSchema = z.strictObject({
  text: z.string().trim().min(1).max(2000),
});
export const userProfileSchema = z
  .strictObject({
    categories: z.strictObject(
      Object.fromEntries(
        categories.map((item) => [item.id, preferenceSchema]),
      ) as Record<Category, typeof preferenceSchema>,
    ),
    study_level: studyLevelSchema.nullable(),
    notes: z.string().max(2000),
    goals: z.array(goalSchema).max(8),
    drafts: editableInterpretationSchema.nullable(),
    unresolved: z.array(z.string().min(1).max(240)).max(8),
  })
  .superRefine((profile, context) => {
    profile.goals.forEach((goal, index) => {
      if (!goal.category && !goal.keywords.length)
        context.addIssue({
          code: 'custom',
          path: ['goals', index],
          message: 'Choose a category or matching keywords.',
        });
    });
  });
export type UserProfile = z.infer<typeof userProfileSchema>;
export type RelevanceFeedback = 'more' | 'less' | 'unsure';
export const profileStoreSchema = z.strictObject({
  version: z.literal(1),
  profile: userProfileSchema,
  feedback: z
    .array(
      z.strictObject({
        key: z.string().regex(/^[a-f0-9]{64}$/),
        value: z.enum(['more', 'less', 'unsure']),
      }),
    )
    .max(100),
});
export type ProfileStore = z.infer<typeof profileStoreSchema>;
export function blankProfile(): UserProfile {
  return {
    categories: Object.fromEntries(
      categories.map((item) => [item.id, 'unset']),
    ) as UserProfile['categories'],
    study_level: null,
    notes: '',
    goals: [],
    drafts: null,
    unresolved: [],
  };
}
export function hasPreferences(profile: UserProfile): boolean {
  return (
    profile.study_level !== null ||
    profile.goals.length > 0 ||
    Object.values(profile.categories).some((value) => value !== 'unset')
  );
}
export function validateInterpretation(
  text: string,
  input: unknown,
): Interpretation {
  const result = interpretationSchema.parse(input);
  for (const suggestion of result.suggestions) {
    if (
      !text.includes(suggestion.source_text) ||
      (!suggestion.category && !suggestion.keywords.length)
    )
      throw new Error(
        'The interpretation did not preserve its supporting words. Edit goals manually or try again.',
      );
  }
  return result;
}
