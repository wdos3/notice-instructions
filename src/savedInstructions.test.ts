import { afterEach, describe, expect, it, vi } from 'vitest';
import { demos } from '../shared/fixtures';
import type { AnalysisResult } from '../shared/schema';
import {
  deleteSavedInstruction,
  listSavedInstructions,
  saveInstruction,
  SavedInstructionsError,
} from './savedInstructions';

const FIRST_ID = '00000000-0000-4000-8000-000000000001';
const SECOND_ID = '00000000-0000-4000-8000-000000000002';
const image = () =>
  new Blob(['original Korean notice photograph'], { type: 'image/jpeg' });
const result = (): AnalysisResult => ({
  analysis: structuredClone(demos[0].analysis),
  synthetic: false,
  debug: {
    model: 'test-model',
    duration_ms: 500,
    input_tokens: 50,
    output_tokens: 20,
    cached_input_tokens: 0,
    estimated_cost_usd: 0.01,
    schema_validation: 'valid',
    uncertainty_detected: false,
  },
});
const storedRecord = (overrides: Record<string, unknown> = {}) => ({
  schema_version: 1,
  id: FIRST_ID,
  createdAt: '2026-10-05T10:00:00.000Z',
  result: result(),
  image: image(),
  imageName: 'notice.jpg',
  ...overrides,
});

function legacyResult(): AnalysisResult {
  const legacy = result();
  legacy.analysis = structuredClone(demos[1].analysis);
  legacy.analysis.additional_information = [
    {
      text: 'Submission office: Student Affairs Office',
      source_quote: '학생지원팀 방문 접수',
      certainty: 'confirmed',
      reason: null,
    },
  ];
  Reflect.deleteProperty(legacy.analysis, 'locations');
  Reflect.deleteProperty(legacy.analysis, 'action_groups');
  Reflect.deleteProperty(legacy.analysis, 'action_links');
  legacy.analysis.action_flow.forEach((action) =>
    Reflect.deleteProperty(action, 'group_id'),
  );
  return legacy;
}

interface ControlledRequest<T> {
  result: T;
  error: DOMException | null;
  onsuccess: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
}

/** Script IDB events; browser E2E tests verify the native persistence engine. */
function storageHarness(
  options: {
    records?: unknown[];
    openError?: DOMException;
    blocked?: boolean;
    outcome?: 'hold' | 'abort' | 'request-error';
    transactionError?: DOMException;
  } = {},
) {
  const transaction = {
    error: options.transactionError ?? null,
    oncomplete: null as ((event: Event) => void) | null,
    onabort: null as ((event: Event) => void) | null,
    onerror: null as ((event: Event) => void) | null,
    abort: vi.fn(),
    objectStore: vi.fn(),
  };
  function operation<T>(value: T): IDBRequest<T> {
    const request: ControlledRequest<T> = {
      result: value,
      error: null,
      onsuccess: null,
      onerror: null,
    };
    queueMicrotask(() => {
      if (options.outcome === 'request-error') {
        request.error =
          options.transactionError ??
          new DOMException('private image details', 'QuotaExceededError');
        request.onerror?.(new Event('error'));
        transaction.onabort?.(new Event('abort'));
        return;
      }
      request.onsuccess?.(new Event('success'));
      if (options.outcome === 'hold') return;
      queueMicrotask(() => {
        if (options.outcome === 'abort')
          transaction.onabort?.(new Event('abort'));
        else transaction.oncomplete?.(new Event('complete'));
      });
    });
    return request as unknown as IDBRequest<T>;
  }
  const store = {
    add: vi.fn(() => operation<IDBValidKey>(FIRST_ID)),
    getAll: vi.fn(() => operation(options.records ?? [])),
    delete: vi.fn(() => operation(undefined)),
  };
  transaction.objectStore.mockReturnValue(store);
  const database = {
    close: vi.fn(),
    onversionchange: null as (() => void) | null,
    objectStoreNames: { contains: vi.fn(() => false) },
    createObjectStore: vi.fn(),
    transaction: vi.fn(() => transaction),
  };
  const openRequest = {
    result: database,
    error: options.openError ?? null,
    onupgradeneeded: null as ((event: Event) => void) | null,
    onblocked: null as ((event: Event) => void) | null,
    onsuccess: null as ((event: Event) => void) | null,
    onerror: null as ((event: Event) => void) | null,
    transaction: { abort: vi.fn() },
  };
  const open = vi.fn(() => {
    queueMicrotask(() => {
      if (options.blocked) openRequest.onblocked?.(new Event('blocked'));
      else if (options.openError) openRequest.onerror?.(new Event('error'));
      else {
        openRequest.onupgradeneeded?.(new Event('upgradeneeded'));
        openRequest.onsuccess?.(new Event('success'));
      }
    });
    return openRequest;
  });
  vi.stubGlobal('indexedDB', { open });
  return { open, openRequest, database, transaction, store };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('saved instructions on this device', () => {
  it('saves the actual original Blob and normalized data, strips debug, and waits for commit', async () => {
    const harness = storageHarness();
    const inputResult = result();
    inputResult.analysis.action_flow[0].step = 5;
    inputResult.analysis.action_links
      .filter((link) => link.step === 1)
      .forEach((link) => {
        link.step = 5;
      });
    inputResult.analysis.eligibility[0].reason =
      'Some of the eligibility text is unclear.';
    const original = image();
    const saved = await saveInstruction({
      result: inputResult,
      image: original,
      imageName: 'phone.jpg',
    });
    expect(saved.id).toMatch(/^[a-f0-9-]{36}$/);
    expect(Date.parse(saved.createdAt)).not.toBeNaN();
    expect(saved.image).toBe(original);
    expect(await saved.image.text()).toBe(await original.text());
    expect(saved.result.debug).toBeNull();
    expect(saved.result.analysis.action_flow[0].step).toBe(1);
    expect(saved.result.analysis.eligibility[0].certainty).toBe('uncertain');
    expect(
      saved.result.analysis.uncertainties.some(
        (item) => item.reason === 'Some of the eligibility text is unclear.',
      ),
    ).toBe(true);
    expect(inputResult.analysis.action_flow[0].step).toBe(5);
    expect(harness.store.add).toHaveBeenCalledWith({
      ...saved,
      schema_version: 1,
    });
    expect(harness.database.close).toHaveBeenCalledTimes(1);
  });
  it('never reports saved after request success if the transaction later aborts', async () => {
    const harness = storageHarness({ outcome: 'hold' });
    const saving = saveInstruction({
      result: result(),
      image: image(),
      imageName: 'notice.jpg',
    });
    let settled = false;
    void saving.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await vi.waitFor(() => expect(harness.store.add).toHaveBeenCalledTimes(1));
    expect(settled).toBe(false);
    harness.transaction.error = new DOMException(
      'private image details',
      'QuotaExceededError',
    );
    harness.transaction.onabort?.(new Event('abort'));
    await expect(saving).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
    expect(harness.database.close).toHaveBeenCalledTimes(1);
  });
  it.each(['image/jpeg', 'image/png', 'image/webp'])(
    'accepts a supported original %s Blob',
    async (type) => {
      storageHarness();
      const photo = new Blob(['original bytes'], { type });
      expect(
        (
          await saveInstruction({
            result: result(),
            image: photo,
            imageName: 'notice',
          })
        ).image,
      ).toBe(photo);
    },
  );
  it.each([
    { image: new Blob(['<svg>'], { type: 'image/svg+xml' }) },
    { image: new Blob(['image'], { type: 'application/octet-stream' }) },
    { image: new Blob([], { type: 'image/png' }) },
    { imageName: ' ' },
    { imageName: 'a'.repeat(256) },
    { result: { analysis: { summary: 'bad data' } } },
  ])(
    'rejects an invalid save payload before accessing storage',
    async (invalid) => {
      const harness = storageHarness();
      const input = {
        result: result(),
        image: image(),
        imageName: 'notice.jpg',
        ...invalid,
      };
      await expect(
        saveInstruction(input as Parameters<typeof saveInstruction>[0]),
      ).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
      expect(harness.open).not.toHaveBeenCalled();
    },
  );
  it('rejects an original larger than the 25 MiB source cap', async () => {
    const harness = storageHarness();
    const oversized = new Blob([new Uint8Array(25 * 1024 * 1024 + 1)], {
      type: 'image/png',
    });
    await expect(
      saveInstruction({
        result: result(),
        image: oversized,
        imageName: 'notice.png',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
    expect(harness.open).not.toHaveBeenCalled();
  });
  it('returns valid notices newest-first and preserves Korean evidence on reads', async () => {
    const older = storedRecord();
    const newer = storedRecord({
      id: SECOND_ID,
      createdAt: '2026-10-05T11:00:00.000Z',
    });
    storageHarness({ records: [older, newer] });
    const library = await listSavedInstructions();
    expect(library.entries.map((entry) => entry.id)).toEqual([
      SECOND_ID,
      FIRST_ID,
    ]);
    expect(library.unreadable).toEqual([]);
    expect(library.entries[0].result.analysis.document.title_original).toBe(
      newer.result.analysis.document.title_original,
    );
    expect(
      library.entries[0].result.analysis.action_flow[0].source_quotes,
    ).toEqual(newer.result.analysis.action_flow[0].source_quotes);
    expect(library.entries.every((entry) => entry.result.debug === null)).toBe(
      true,
    );
    expect(newer.result.debug).not.toBeNull();
  });
  it('reads an exact legacy result without rewriting its original image, date, or stored data', async () => {
    const legacy = legacyResult();
    const original = image();
    const record = storedRecord({ result: legacy, image: original });
    const harness = storageHarness({ records: [record] });
    const library = await listSavedInstructions();
    expect(library.unreadable).toEqual([]);
    expect(library.entries).toHaveLength(1);
    const saved = library.entries[0];
    expect(saved.id).toBe(record.id);
    expect(saved.createdAt).toBe(record.createdAt);
    expect(saved.image).toBe(original);
    expect(saved.result.analysis.locations).toEqual([]);
    expect(saved.result.analysis.action_groups).toEqual([]);
    expect(saved.result.analysis.action_links).toEqual([]);
    expect(
      saved.result.analysis.action_flow.every(
        (action) => action.group_id === null,
      ),
    ).toBe(true);
    expect(
      saved.result.analysis.action_flow.map((action) => action.source_quotes),
    ).toEqual(
      legacy.analysis.action_flow.map((action) => action.source_quotes),
    );
    expect(saved.result.analysis.deadlines).toEqual(legacy.analysis.deadlines);
    expect(saved.result.analysis.uncertainties).toEqual(
      legacy.analysis.uncertainties,
    );
    expect(saved.result.analysis.additional_information).toEqual(
      legacy.analysis.additional_information,
    );
    expect(saved.result.debug).toBeNull();
    expect(harness.open).toHaveBeenCalledWith('notice-instructions-saved', 1);
    expect(harness.database.transaction).toHaveBeenCalledWith(
      'instructions',
      'readonly',
    );
    expect(harness.store.add).not.toHaveBeenCalled();
    expect(harness.store.delete).not.toHaveBeenCalled();
    expect(Reflect.has(record.result.analysis, 'locations')).toBe(false);
  });
  it('reads previous question-template saves with groups and venues preserved, without creating links', async () => {
    const previous = result();
    previous.analysis = structuredClone(demos[2].analysis);
    Reflect.deleteProperty(previous.analysis, 'action_links');
    const record = storedRecord({ result: previous });
    const harness = storageHarness({ records: [record] });
    const library = await listSavedInstructions();
    expect(library.unreadable).toEqual([]);
    expect(library.entries[0].result.analysis.action_links).toEqual([]);
    expect(library.entries[0].result.analysis.action_groups).toEqual(
      previous.analysis.action_groups,
    );
    expect(library.entries[0].result.analysis.locations).toEqual(
      previous.analysis.locations,
    );
    expect(library.entries[0].image).toBe(record.image);
    expect(harness.store.add).not.toHaveBeenCalled();
  });
  it('writes only the latest result shape and refuses a legacy-shaped new save', async () => {
    const harness = storageHarness();
    await expect(
      saveInstruction({
        result: legacyResult(),
        image: image(),
        imageName: 'old.jpg',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
    expect(harness.open).not.toHaveBeenCalled();
    const saved = await saveInstruction({
      result: result(),
      image: image(),
      imageName: 'new.jpg',
    });
    expect(saved.result.analysis.action_groups).toEqual(
      demos[0].analysis.action_groups,
    );
    expect(saved.result.analysis.action_flow[0].group_id).toBe(
      'research-application',
    );
    expect(harness.store.add).toHaveBeenCalledWith(
      expect.objectContaining({
        schema_version: 1,
        result: expect.objectContaining({
          analysis: expect.objectContaining({
            locations: [],
            action_groups: demos[0].analysis.action_groups,
          }),
        }),
      }),
    );
  });
  it.each(['mixed', 'unknown-reference', 'duplicate-group', 'damaged-legacy'])(
    'keeps a %s result out of the renderer while retaining a deletable placeholder',
    async (issue) => {
      const input =
        issue === 'mixed' || issue === 'damaged-legacy'
          ? legacyResult()
          : result();
      if (issue === 'mixed') Reflect.set(input.analysis, 'locations', []);
      if (issue === 'damaged-legacy')
        input.analysis.deadlines[0].end = '2026-02-31';
      if (issue === 'unknown-reference')
        input.analysis.action_flow[0].group_id = 'missing';
      if (issue === 'duplicate-group')
        input.analysis.action_groups.push({
          ...input.analysis.action_groups[0],
        });
      const harness = storageHarness({
        records: [storedRecord({ result: input })],
      });
      const library = await listSavedInstructions();
      expect(library.entries).toEqual([]);
      expect(library.unreadable).toEqual([
        {
          id: FIRST_ID,
          message: expect.stringContaining('could not be opened safely'),
        },
      ]);
      expect(harness.store.delete).not.toHaveBeenCalled();
    },
  );
  it('returns an empty library when nothing is saved', async () => {
    storageHarness();
    await expect(listSavedInstructions()).resolves.toEqual({
      entries: [],
      unreadable: [],
    });
  });
  it('keeps healthy entries visible with deletable placeholders for damaged records', async () => {
    const healthy = storedRecord();
    const damaged = storedRecord({
      id: 'legacy-broken-entry',
      result: { summary: 'private corrupted contents' },
    });
    const harness = storageHarness({ records: [healthy, damaged] });
    const library = await listSavedInstructions();
    expect(library.entries).toHaveLength(1);
    expect(library.entries[0].id).toBe(FIRST_ID);
    expect(library.unreadable).toEqual([
      {
        id: 'legacy-broken-entry',
        message: expect.stringContaining('could not be opened safely'),
      },
    ]);
    expect(library.unreadable[0].message).not.toContain(
      'private corrupted contents',
    );
    expect(harness.store.delete).not.toHaveBeenCalled();
    await deleteSavedInstruction(library.unreadable[0].id);
    expect(harness.store.delete).toHaveBeenCalledWith('legacy-broken-entry');
  });
  it.each([
    { schema_version: 2 },
    { createdAt: 'not a date' },
    { image: 'blob:expired-object-url' },
    { image: new Blob(['x'], { type: 'image/svg+xml' }) },
  ])(
    'does not render corrupted metadata or image data %j',
    async (overrides) => {
      storageHarness({ records: [storedRecord(overrides)] });
      const library = await listSavedInstructions();
      expect(library.entries).toEqual([]);
      expect(library.unreadable).toEqual([
        { id: FIRST_ID, message: expect.any(String) },
      ]);
    },
  );
  it('reports unrecoverable identifiers without inventing a deletion key', async () => {
    storageHarness({ records: [storedRecord({ id: 42 })] });
    await expect(listSavedInstructions()).rejects.toMatchObject({
      code: 'CORRUPT_DATA',
    });
  });
  it('deletes an existing or already-removed entry and validates identifiers', async () => {
    const harness = storageHarness();
    await deleteSavedInstruction(FIRST_ID);
    await deleteSavedInstruction(FIRST_ID);
    expect(harness.store.delete).toHaveBeenCalledTimes(2);
    await expect(deleteSavedInstruction('')).rejects.toMatchObject({
      code: 'INVALID_PAYLOAD',
    });
    expect(harness.store.delete).toHaveBeenCalledTimes(2);
  });
  it('surfaces unavailable storage and permission failures with browser guidance', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(listSavedInstructions()).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
    storageHarness({
      openError: new DOMException('private browser context', 'SecurityError'),
    });
    await expect(listSavedInstructions()).rejects.toMatchObject({
      code: 'UNAVAILABLE',
      message: expect.stringContaining('privacy settings'),
    });
  });
  it('rejects blocked opens and closes a connection that succeeds later', async () => {
    const harness = storageHarness({ blocked: true });
    await expect(listSavedInstructions()).rejects.toMatchObject({
      code: 'BLOCKED',
      message: expect.stringContaining('Close other tabs'),
    });
    harness.openRequest.onsuccess?.(new Event('success'));
    expect(harness.database.close).toHaveBeenCalledTimes(1);
    expect(harness.database.transaction).not.toHaveBeenCalled();
  });
  it('closes connections when another tab upgrades the database', async () => {
    const harness = storageHarness();
    await listSavedInstructions();
    harness.database.onversionchange?.();
    expect(harness.database.close).toHaveBeenCalledTimes(2);
  });
  it('surfaces request-level quota failures without logging or exposing image contents', async () => {
    storageHarness({ outcome: 'request-error' });
    const saving = saveInstruction({
      result: result(),
      image: image(),
      imageName: 'notice.jpg',
    });
    await expect(saving).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
      message: expect.stringContaining('Delete some saved notices'),
    });
    await saving.catch((error: SavedInstructionsError) =>
      expect(error.message).not.toContain('private image details'),
    );
  });
});
