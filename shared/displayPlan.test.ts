import { describe, expect, it } from 'vitest';
import { demos } from './fixtures';
import { createDisplayPlan } from './displayPlan';

describe('compact display plan', () => {
  it('uses existing fact IDs, prioritizes critical dates, and leaves extraction unchanged', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.deadlines[0].importance = 'normal';
    analysis.deadlines[1].importance = 'critical';
    const original = structuredClone(analysis);
    expect(createDisplayPlan(analysis)).toEqual({
      primaryDateId: analysis.deadlines[1].id,
      primaryBenefitId: analysis.benefits[0]?.id ?? null,
      nextActionId: analysis.action_flow[0].id,
    });
    expect(analysis).toEqual(original);
  });

  it('never promotes uncertain, unsupported, or attached-stage information', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.deadlines.forEach((item) => {
      item.certainty = 'uncertain';
    });
    analysis.benefits.forEach((item) => {
      item.source_quote = '';
    });
    analysis.action_flow[0].reason = 'Check this reading.';
    analysis.action_flow[1].attach_to_action_id = analysis.action_flow[0].id;
    analysis.action_flow[2].source_quotes = [''];
    expect(createDisplayPlan(analysis)).toEqual({
      primaryDateId: null,
      primaryBenefitId: null,
      nextActionId: null,
    });
  });

  it('supports notices with no dates, benefits, or actions without filling gaps', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.deadlines = [];
    analysis.benefits = [];
    analysis.action_flow = [];
    expect(createDisplayPlan(analysis)).toEqual({
      primaryDateId: null,
      primaryBenefitId: null,
      nextActionId: null,
    });
  });
});
