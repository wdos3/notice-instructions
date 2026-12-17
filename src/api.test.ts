import { afterEach, describe, expect, it, vi } from 'vitest';
import { demos } from '../shared/fixtures';
import { overviewFixture } from '../tests/overviewFixture';
import { loadDemo, readOverview, RequestError } from './api';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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

describe('photo request retries', () => {
  const photo = new File(['poster'], 'poster.jpg', { type: 'image/jpeg' });
  const rejection = (code = 'SERVER_BUSY', status = 503) =>
    Response.json(
      { error: { code, message: 'Please try again shortly.' } },
      { status },
    );

  it('retries a busy overview and keeps the original upload', async () => {
    vi.useFakeTimers();
    const overview = overviewFixture();
    const send = vi
      .fn()
      .mockResolvedValueOnce(rejection())
      .mockResolvedValueOnce(Response.json({ overview, timing_ms: 12 }));
    vi.stubGlobal('fetch', send);
    const onBusy = vi.fn();
    const result = readOverview(photo, new AbortController().signal, onBusy);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(send).toHaveBeenCalledOnce();
    expect(onBusy).toHaveBeenCalledOnce();
    await vi.runAllTimersAsync();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][1].body).toBe(send.mock.calls[0][1].body);
    await expect(result).resolves.toMatchObject({ overview });
  });

  it.each([
    ['SERVER_BUSY', 503, 1],
    ['API_SERVER_ERROR', 502, 0],
  ])(
    'cancels an overview while waiting to retry %s',
    async (code, status, busyCalls) => {
      vi.useFakeTimers();
      const send = vi.fn().mockResolvedValueOnce(rejection(code, status));
      vi.stubGlobal('fetch', send);
      const controller = new AbortController();
      const onBusy = vi.fn();
      const assertion = expect(
        readOverview(photo, controller.signal, onBusy),
      ).rejects.toMatchObject({ name: 'AbortError' });
      await vi.advanceTimersByTimeAsync(0);
      expect(onBusy).toHaveBeenCalledTimes(busyCalls);
      controller.abort();
      await vi.runAllTimersAsync();
      await assertion;
      expect(send).toHaveBeenCalledOnce();
    },
  );

  it('returns the busy error after the retry limit', async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => rejection());
    vi.stubGlobal('fetch', send);
    const assertion = expect(
      readOverview(photo, new AbortController().signal),
    ).rejects.toMatchObject({ code: 'SERVER_BUSY', status: 503 });
    await vi.runAllTimersAsync();
    await assertion;
    expect(send).toHaveBeenCalledTimes(5);
  });

  it.each(['MALFORMED_RESPONSE', 'API_SERVER_ERROR'])(
    'retries %s once using the same prepared photo',
    async (code) => {
      vi.useFakeTimers();
      const overview = overviewFixture();
      const send = vi
        .fn()
        .mockResolvedValueOnce(rejection(code, 502))
        .mockResolvedValueOnce(Response.json({ overview, timing_ms: 12 }));
      vi.stubGlobal('fetch', send);
      const onBusy = vi.fn();
      const result = readOverview(photo, new AbortController().signal, onBusy);
      if (code === 'API_SERVER_ERROR') {
        await vi.advanceTimersByTimeAsync(1_499);
        expect(send).toHaveBeenCalledOnce();
      }
      await vi.runAllTimersAsync();
      await expect(result).resolves.toMatchObject({ overview });
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[1][1].body).toBe(send.mock.calls[0][1].body);
      expect(onBusy).not.toHaveBeenCalled();
    },
  );

  it.each(['MALFORMED_RESPONSE', 'API_SERVER_ERROR'])(
    'reports repeated %s after the single retry',
    async (code) => {
      vi.useFakeTimers();
      const send = vi.fn(async () => rejection(code, 502));
      vi.stubGlobal('fetch', send);
      const assertion = expect(
        readOverview(photo, new AbortController().signal),
      ).rejects.toMatchObject({ code, status: 502 });
      await vi.runAllTimersAsync();
      await assertion;
      expect(send).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    ['RATE_LIMIT', 429],
    ['API_RATE_LIMIT', 429],
    ['DAILY_BUDGET', 429],
    ['API_UNAVAILABLE', 503],
    ['API_NETWORK', 502],
    ['OUTPUT_LIMIT', 502],
    ['SERVER_BUSY', 500],
  ])(
    'leaves %s (%s) for the caller and sends just once',
    async (code, status) => {
      const send = vi.fn().mockResolvedValue(rejection(code, status));
      vi.stubGlobal('fetch', send);
      await expect(
        readOverview(photo, new AbortController().signal),
      ).rejects.toMatchObject({ code, status });
      expect(send).toHaveBeenCalledOnce();
    },
  );
});
