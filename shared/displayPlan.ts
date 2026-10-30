import type { Analysis } from './schema.js';

/** References only: the full facts stay unchanged in the expandable detail view. */
export function createDisplayPlan(analysis: Analysis) {
  const supported = (item: { certainty: string; reason: string | null }) =>
    item.certainty === 'confirmed' && item.reason === null;
  const dates = analysis.deadlines.filter(
    (item) => supported(item) && item.source_quote.trim(),
  );
  const firstAction = analysis.action_flow.find(
    (item) => !item.attach_to_action_id,
  );
  return {
    primaryDateId:
      dates.find((item) => item.importance === 'critical')?.id ??
      dates[0]?.id ??
      null,
    primaryBenefitId:
      analysis.benefits.find(
        (item) => supported(item) && item.source_quote.trim(),
      )?.id ?? null,
    nextActionId:
      firstAction &&
      supported(firstAction) &&
      firstAction.source_quotes.some((quote) => quote.trim())
        ? firstAction.id
        : null,
  };
}
