import { afterEach, describe, expect, it, vi } from 'vitest';
import { demos } from '../shared/fixtures';
import { loadDemo, RequestError } from './api';

afterEach(() => vi.unstubAllGlobals());

function response(analysis: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          analysis,
          debug: null,
          synthetic: true,
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    ),
  );
  return loadDemo('event', new AbortController().signal);
}

describe('validated question-template responses', () => {
  it('accepts month-only range metadata from the server without inventing days', async () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.deadlines[0].source_quote = '실무 면접 10월~11월 중';
    analysis.deadlines[0].display_text =
      'Practical interviews during October–November';
    analysis.deadlines[0].calendar = {
      kind: 'range',
      dates: [
        { year: null, month: 10, day: null },
        { year: null, month: 11, day: null },
      ],
      time_text: null,
      tentative: false,
    };
    const result = await response(analysis);
    expect(result.analysis.deadlines[0]).toEqual(analysis.deadlines[0]);
  });
  it('accepts explicit locations and grouped actions', async () => {
    const result = await response(demos[2].analysis);
    expect(result.analysis.locations).toEqual(demos[2].analysis.locations);
    expect(result.analysis.action_groups).toEqual(
      demos[2].analysis.action_groups,
    );
  });

  it('returns a readable validation error for an unknown action group', async () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.action_flow[0].group_id = 'unknown-group';
    await expect(response(analysis)).rejects.toMatchObject({
      name: 'RequestError',
      code: 'INVALID_RESPONSE',
      message: expect.stringContaining('could not be validated'),
      cause: expect.any(Error),
    });
  });

  it('rejects duplicate action groups instead of connecting unrelated actions', async () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.action_groups.push({ ...analysis.action_groups[0] });
    await expect(response(analysis)).rejects.toBeInstanceOf(RequestError);
  });

  it('does not accept incomplete legacy shapes as new API responses', async () => {
    const analysis: Record<string, unknown> = structuredClone(
      demos[2].analysis,
    );
    delete analysis.locations;
    delete analysis.action_groups;
    await expect(response(analysis)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('downgrades an ambiguous location and keeps its reason visible', async () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.locations[0].reason = 'The room number is blurry.';
    const result = await response(analysis);
    expect(result.analysis.locations[0].certainty).toBe('uncertain');
    expect(result.analysis.uncertainties).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'The room number is blurry.' }),
      ]),
    );
  });
});
