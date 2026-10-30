import { afterEach, describe, expect, it, vi } from 'vitest';
import { demos } from '../shared/fixtures';
import type { AnalysisResult } from '../shared/schema';
import {
  deleteSavedInstruction,
  exportSavedInstructions,
  getSavedInstruction,
  importSavedInstructions,
  updateSavedProgress,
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
    returned_model: 'test-model',
    service_tier: 'default',
    reasoning_effort: 'low',
    reasoning_tokens: 0,
    cache_write_tokens: 0,
    prompt_version: 'test',
    schema_version: 'test',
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

function publishedResult(): AnalysisResult {
  const old = result();
  Reflect.deleteProperty(old.analysis, 'priority_signals');
  const sections = [
    'eligibility',
    'requirements',
    'documents_required',
    'benefits',
    'warnings',
    'additional_information',
    'locations',
    'extracted_information',
  ] as const;
  old.analysis.action_links = old.analysis.action_links.flatMap((link) => {
    if (link.section === 'contact') return [];
    const action = old.analysis.action_flow.find(
      (item) => item.id === link.action_id,
    )!;
    const index = old.analysis[link.section].findIndex(
      (item) => item.id === link.fact_id,
    );
    const value = { ...link, step: action.step, index };
    Reflect.deleteProperty(value, 'action_id');
    Reflect.deleteProperty(value, 'fact_id');
    return [value];
  });
  for (const section of sections)
    old.analysis[section].forEach((item) => {
      for (const field of ['id', 'stage', 'visual'])
        Reflect.deleteProperty(item, field);
    });
  Reflect.deleteProperty(old.analysis.contact, 'method');
  Object.values(old.analysis.contact).forEach((item) => {
    if (item)
      for (const field of ['id', 'stage', 'visual'])
        Reflect.deleteProperty(item, field);
  });
  old.analysis.action_flow.forEach((item) => {
    for (const field of [
      'id',
      'stage',
      'participation',
      'condition',
      'attach_to_action_id',
      'attachment_source_quote',
    ])
      Reflect.deleteProperty(item, field);
  });
  old.analysis.deadlines.forEach((item) => {
    Reflect.deleteProperty(item, 'id');
    Reflect.deleteProperty(item, 'calendar');
    Reflect.set(item, 'start', null);
    Reflect.set(item, 'end', null);
  });
  for (const field of [
    'returned_model',
    'service_tier',
    'reasoning_effort',
    'reasoning_tokens',
    'cache_write_tokens',
    'prompt_version',
    'schema_version',
  ])
    Reflect.deleteProperty(old.debug!, field);
  return old;
}

function legacyResult(): AnalysisResult {
  const legacy = publishedResult();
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
    abort: vi.fn(() =>
      queueMicrotask(() => transaction.onabort?.(new Event('abort'))),
    ),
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
        transaction.error = request.error;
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
    count: vi.fn(() => operation((options.records ?? []).length)),
    delete: vi.fn(() => operation(undefined)),
    get: vi.fn((id: string) =>
      operation(
        (options.records ?? []).find(
          (item) =>
            item && typeof item === 'object' && 'id' in item && item.id === id,
        ),
      ),
    ),
    put: vi.fn((_record: unknown) => operation<IDBValidKey>(FIRST_ID)),
  };
  const summaries = {
    add: vi.fn(() => operation<IDBValidKey>(FIRST_ID)),
    delete: vi.fn(() => operation(undefined)),
  };
  transaction.objectStore.mockImplementation((name) =>
    name === 'summaries' ? summaries : store,
  );
  const database = {
    close: vi.fn(),
    onversionchange: null as (() => void) | null,
    objectStoreNames: { contains: vi.fn(() => true) },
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
  return { open, openRequest, database, transaction, store, summaries };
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
      schema_version: 2,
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
    expect(
      saved.result.analysis.deadlines.map((item) => item.display_text),
    ).toEqual(legacy.analysis.deadlines.map((item) => item.display_text));
    expect(saved.result.analysis.uncertainties).toEqual(
      legacy.analysis.uncertainties,
    );
    expect(
      saved.result.analysis.additional_information.map((item) => item.text),
    ).toEqual(legacy.analysis.additional_information.map((item) => item.text));
    expect(saved.result.debug).toBeNull();
    expect(harness.open).toHaveBeenCalledWith('notice-instructions-saved', 2);
    expect(harness.database.transaction).toHaveBeenCalledWith(
      'instructions',
      'readonly',
    );
    expect(harness.store.add).not.toHaveBeenCalled();
    expect(harness.store.delete).not.toHaveBeenCalled();
    expect(Reflect.has(record.result.analysis, 'locations')).toBe(false);
  });
  it('reads previous question-template saves with groups and venues preserved, without creating links', async () => {
    const previous = publishedResult();
    Reflect.deleteProperty(previous.analysis, 'action_links');
    const record = storedRecord({ result: previous });
    const harness = storageHarness({ records: [record] });
    const library = await listSavedInstructions();
    expect(library.unreadable).toEqual([]);
    expect(library.entries[0].result.analysis.action_links).toEqual([]);
    expect(library.entries[0].result.analysis.action_groups).toEqual(
      previous.analysis.action_groups,
    );
    expect(
      library.entries[0].result.analysis.locations.map((item) => item.text),
    ).toEqual(previous.analysis.locations.map((item) => item.text));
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
        schema_version: 2,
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
        Reflect.set(input.analysis.deadlines[0], 'end', '2026-02-31');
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
    { schema_version: 3 },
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

  it('captures checked stable document IDs when saving and reads legacy progress as empty', async () => {
    const input = result();
    const documentId = input.analysis.documents_required[0].id;
    const harness = storageHarness({ records: [storedRecord()] });
    const saved = await saveInstruction({
      result: input,
      image: image(),
      imageName: 'notice.jpg',
      checkedDocumentIds: [documentId],
    });
    expect(saved.checkedDocumentIds).toEqual([documentId]);
    expect(harness.store.add).toHaveBeenCalledWith(
      expect.objectContaining({
        checkedDocumentIds: [documentId],
        schema_version: 2,
      }),
    );
    expect((await getSavedInstruction(FIRST_ID)).checkedDocumentIds).toEqual(
      [],
    );
  });

  it('updates only validated progress, preserves original bytes and date, and waits for commit', async () => {
    const record = storedRecord();
    const harness = storageHarness({ records: [record], outcome: 'hold' });
    const documentId = record.result.analysis.documents_required[0].id;
    const updating = updateSavedProgress(FIRST_ID, [documentId]);
    let settled = false;
    void updating.then(() => {
      settled = true;
    });
    await vi.waitFor(() => expect(harness.store.put).toHaveBeenCalledOnce());
    expect(settled).toBe(false);
    const updated = harness.store.put.mock.calls[0][0] as unknown as {
      image: Blob;
      createdAt: string;
      checkedDocumentIds: string[];
    };
    expect(updated.image).toBe(record.image);
    expect(updated.createdAt).toBe(record.createdAt);
    expect(updated.checkedDocumentIds).toEqual([documentId]);
    harness.transaction.oncomplete?.(new Event('complete'));
    await expect(updating).resolves.toMatchObject({
      checkedDocumentIds: [documentId],
    });
  });

  it.each(['unknown', 'duplicate', 'uncertain'])(
    'rejects %s progress without changing saved contents',
    async (issue) => {
      const record = storedRecord();
      const id = record.result.analysis.documents_required[0].id;
      if (issue === 'uncertain') {
        record.result.analysis.documents_required[0].certainty = 'uncertain';
        record.result.analysis.documents_required[0].reason =
          'Please check this document.';
      }
      const harness = storageHarness({ records: [record] });
      await expect(
        updateSavedProgress(
          FIRST_ID,
          issue === 'unknown'
            ? ['made-up-document']
            : issue === 'duplicate'
              ? [id, id]
              : [id],
        ),
      ).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
      expect(harness.store.put).not.toHaveBeenCalled();
      expect(harness.transaction.abort).toHaveBeenCalledOnce();
    },
  );

  it('does not invent a missing saved entry', async () => {
    storageHarness();
    await expect(getSavedInstruction(FIRST_ID)).rejects.toMatchObject({
      code: 'CORRUPT_DATA',
    });
    await expect(updateSavedProgress(FIRST_ID, [])).rejects.toMatchObject({
      code: 'CORRUPT_DATA',
    });
  });

  it('exports complete originals, Korean evidence, and progress without debug information', async () => {
    const input = result();
    const original = new Blob(
      [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])],
      { type: 'image/jpeg' },
    );
    storageHarness({
      records: [
        storedRecord({
          schema_version: 2,
          result: input,
          image: original,
          checkedDocumentIds: [input.analysis.documents_required[0].id],
        }),
      ],
    });
    const backup = JSON.parse(await (await exportSavedInstructions()).text());
    expect(backup).toMatchObject({ format: 'visnotice-backup', version: 1 });
    expect(backup.entries[0].checkedDocumentIds).toEqual([
      input.analysis.documents_required[0].id,
    ]);
    expect(backup.entries[0].result.debug).toBeNull();
    expect(backup.entries[0].result.analysis.document.title_original).toBe(
      input.analysis.document.title_original,
    );
    expect([
      ...Uint8Array.from(
        atob(backup.entries[0].image.data_base64),
        (character) => character.charCodeAt(0),
      ),
    ]).toEqual([...new Uint8Array(await original.arrayBuffer())]);
  });

  it('validates every backup entry before accessing storage and rejects malformed versions, image bytes and progress', async () => {
    const input = result();
    const good = {
      id: FIRST_ID,
      createdAt: '2026-10-05T10:00:00.000Z',
      result: input,
      imageName: 'photo.jpg',
      checkedDocumentIds: [],
      image: { mime_type: 'image/jpeg', data_base64: '/9j/4AECAw==' },
    };
    const envelope = {
      format: 'visnotice-backup',
      version: 1,
      exportedAt: '2026-10-05T10:00:00.000Z',
      entries: [good],
    };
    for (const value of [
      { ...envelope, version: 99 },
      { ...envelope, unexpected: true },
      {
        ...envelope,
        entries: [good, { ...good, id: SECOND_ID, result: { broken: true } }],
      },
      { ...envelope, entries: [good, good] },
      { ...envelope, entries: [{ ...good, checkedDocumentIds: ['invented'] }] },
      {
        ...envelope,
        entries: [
          {
            ...good,
            image: {
              mime_type: 'image/png',
              data_base64: good.image.data_base64,
            },
          },
        ],
      },
      {
        ...envelope,
        entries: [
          {
            ...good,
            image: { mime_type: 'image/jpeg', data_base64: 'not-base64!!!' },
          },
        ],
      },
    ]) {
      const harness = storageHarness();
      await expect(
        importSavedInstructions(
          new Blob([JSON.stringify(value)], { type: 'application/json' }),
        ),
      ).rejects.toMatchObject({
        code: 'INVALID_PAYLOAD',
        message: expect.stringContaining('No notices were imported'),
      });
      expect(harness.open).not.toHaveBeenCalled();
    }
  });

  it('writes all valid import records and summaries in one transaction and reports failure if its commit aborts', async () => {
    const input = result();
    const documentId = input.analysis.documents_required[0].id;
    const entry = {
      id: FIRST_ID,
      createdAt: '2026-10-05T10:00:00.000Z',
      result: input,
      imageName: 'photo.jpg',
      checkedDocumentIds: [documentId],
      image: { mime_type: 'image/jpeg', data_base64: '/9j/4AECAw==' },
    };
    const file = new Blob(
      [
        JSON.stringify({
          format: 'visnotice-backup',
          version: 1,
          exportedAt: '2026-10-05T10:00:00.000Z',
          entries: [entry, { ...entry, id: SECOND_ID }],
        }),
      ],
      { type: 'application/json' },
    );
    const harness = storageHarness({ outcome: 'hold' });
    const importing = importSavedInstructions(file);
    await vi.waitFor(() => expect(harness.store.add).toHaveBeenCalledTimes(2));
    expect(harness.database.transaction).toHaveBeenCalledWith(
      ['instructions', 'summaries'],
      'readwrite',
    );
    expect(harness.summaries.add).toHaveBeenCalledTimes(2);
    expect(harness.store.add).toHaveBeenCalledWith(
      expect.objectContaining({ checkedDocumentIds: [documentId] }),
    );
    harness.transaction.error = new DOMException('quota', 'QuotaExceededError');
    harness.transaction.onabort?.(new Event('abort'));
    await expect(importing).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
  });

  it('uses Image.decode when bitmap decoding is unavailable and releases its temporary photo URL', async () => {
    const decode = vi.fn(async () => undefined);
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        naturalWidth = 640;
        naturalHeight = 900;
        decode = decode;
      },
    );
    vi.stubGlobal('createImageBitmap', undefined);
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const harness = storageHarness();
    const file = new Blob(
      [
        JSON.stringify({
          format: 'visnotice-backup',
          version: 1,
          exportedAt: '2026-10-05T10:00:00.000Z',
          entries: [
            {
              id: FIRST_ID,
              createdAt: '2026-10-05T10:00:00.000Z',
              result: result(),
              imageName: 'photo.jpg',
              checkedDocumentIds: [],
              image: { mime_type: 'image/jpeg', data_base64: '/9j/4AECAw==' },
            },
          ],
        }),
      ],
      { type: 'application/json' },
    );
    await expect(importSavedInstructions(file)).resolves.toEqual({
      imported: 1,
    });
    expect(decode).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledOnce();
    expect(harness.store.add).toHaveBeenCalledOnce();
  });

  it('rejects a signature-valid but undecodable image before importing any notice', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new Error('Broken photograph');
      }),
    );
    const harness = storageHarness();
    const file = new Blob(
      [
        JSON.stringify({
          format: 'visnotice-backup',
          version: 1,
          exportedAt: '2026-10-05T10:00:00.000Z',
          entries: [
            {
              id: FIRST_ID,
              createdAt: '2026-10-05T10:00:00.000Z',
              result: result(),
              imageName: 'photo.jpg',
              checkedDocumentIds: [],
              image: { mime_type: 'image/jpeg', data_base64: '/9j/4AECAw==' },
            },
          ],
        }),
      ],
      { type: 'application/json' },
    );
    await expect(importSavedInstructions(file)).rejects.toMatchObject({
      code: 'INVALID_PAYLOAD',
    });
    expect(harness.open).not.toHaveBeenCalled();
  });
});
