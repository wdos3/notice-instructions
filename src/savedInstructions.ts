import { z } from 'zod';
import {
  normalizeAnalysis,
  parseSavedResult,
  resultSchema,
  type AnalysisResult,
} from '../shared/schema';

const DATABASE_NAME = 'notice-instructions-saved';
const STORE_NAME = 'instructions';
const SUMMARY_STORE = 'summaries';
const DATE_INDEX = 'createdAtAndId';
const DATABASE_VERSION = 2;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_BACKUP_IMAGE_BYTES = 64 * 1024 * 1024;
export const MAX_BACKUP_BYTES = 96 * 1024 * 1024;
const MAX_BACKUP_ENTRIES = 100;
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const damagedMessage =
  'A saved notice is damaged or incompatible and could not be opened safely. Your saved data has not been changed.';
const savedIdSchema = z.string().min(1).max(255);
const progressSchema = z.array(z.string().min(1).max(128)).max(60);
const imageSchema = z.custom<Blob>(
  (value) =>
    value instanceof Blob &&
    value.size > 0 &&
    value.size <= MAX_IMAGE_BYTES &&
    imageTypes.has(value.type),
);

export interface SavedInstruction {
  id: string;
  createdAt: string;
  result: AnalysisResult;
  image: Blob;
  imageName: string;
  checkedDocumentIds: string[];
}

export interface SaveInstructionInput {
  result: AnalysisResult;
  image: Blob;
  imageName: string;
  checkedDocumentIds?: string[];
}

export interface SavedLibrary {
  entries: SavedInstruction[];
  unreadable: Array<{ id: string; message: string }>;
}

export interface SavedInstructionSummary {
  id: string;
  createdAt: string;
  title: string;
  synthetic: boolean;
  imageName: string;
  thumbnail: Blob | null;
  unreadableMessage: string | null;
}

export type SavedPageCursor = { createdAt: string; id: string };
export interface SavedInstructionPage {
  entries: SavedInstructionSummary[];
  nextCursor: SavedPageCursor | null;
  total: number;
}

export type SavedInstructionsErrorCode =
  | 'UNAVAILABLE'
  | 'BLOCKED'
  | 'QUOTA_EXCEEDED'
  | 'INVALID_PAYLOAD'
  | 'CORRUPT_DATA'
  | 'STORAGE_FAILURE';

export class SavedInstructionsError extends Error {
  constructor(
    readonly code: SavedInstructionsErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'SavedInstructionsError';
  }
}

const recordFields = {
  id: z.string().uuid(),
  createdAt: z.iso.datetime(),
  result: z.unknown(),
  image: imageSchema,
  imageName: z.string().trim().min(1).max(255),
};
const readableRecordSchema = z.union([
  z.strictObject({ schema_version: z.literal(1), ...recordFields }),
  z.strictObject({
    schema_version: z.literal(2),
    ...recordFields,
    checkedDocumentIds: progressSchema,
  }),
]);
const summarySchema = z.strictObject({
  id: savedIdSchema,
  // Damaged legacy entries remain deletable even if their date is unavailable.
  createdAt: z.union([z.iso.datetime(), z.literal('')]),
  title: z.string().min(1).max(160),
  synthetic: z.boolean(),
  imageName: z.string().max(255),
  thumbnail: z
    .custom<Blob>(
      (value) =>
        value instanceof Blob &&
        value.size > 0 &&
        value.size <= 256 * 1024 &&
        imageTypes.has(value.type),
    )
    .nullable(),
  unreadableMessage: z.string().max(400).nullable(),
});

function storageError(
  error: unknown,
  operation: 'save' | 'load' | 'delete',
): SavedInstructionsError {
  if (error instanceof SavedInstructionsError) return error;
  const name =
    error && typeof error === 'object' && 'name' in error
      ? error.name
      : undefined;
  if (name === 'QuotaExceededError') {
    return new SavedInstructionsError(
      'QUOTA_EXCEEDED',
      'Device storage is full. Delete some saved notices or free browser storage, then try again.',
      { cause: error },
    );
  }
  if (name === 'SecurityError' || name === 'InvalidStateError') {
    return new SavedInstructionsError(
      'UNAVAILABLE',
      'Your browser blocked device storage. Check its privacy settings or use a regular browser window.',
      { cause: error },
    );
  }
  if (name === 'VersionError' || name === 'NotFoundError') {
    return new SavedInstructionsError(
      'CORRUPT_DATA',
      'These saved notices use an unavailable storage format. Refresh the app before opening them again. Your saved data has not been changed.',
      { cause: error },
    );
  }
  if (name === 'ConstraintError') {
    return new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'This backup contains a notice already saved here. No notices were imported. Keep the existing notice or remove it before importing this backup.',
      { cause: error },
    );
  }
  return new SavedInstructionsError(
    'STORAGE_FAILURE',
    `Your browser could not ${operation} the saved notice${operation === 'load' ? 's' : ''}. Please try again.`,
    { cause: error },
  );
}

function checkedProgress(result: AnalysisResult, input: unknown): string[] {
  const ids = progressSchema.parse(input);
  const available = new Set(
    result.analysis.documents_required
      .filter((fact) => fact.certainty === 'confirmed')
      .map((fact) => fact.id),
  );
  if (
    new Set(ids).size !== ids.length ||
    ids.some((id) => !available.has(id))
  ) {
    throw new Error(
      'Checked documents must refer to confirmed saved documents.',
    );
  }
  return ids;
}

function readRecord(input: unknown, existing: boolean): SavedInstruction {
  try {
    const record = readableRecordSchema.parse(input);
    const parsed = existing
      ? parseSavedResult(record.result)
      : resultSchema.parse(record.result);
    const analysis = normalizeAnalysis(parsed.analysis);
    if (analysis.status !== 'readable')
      throw new Error('Only readable instructions can be saved.');
    const result = { ...parsed, analysis, debug: null };
    return {
      id: record.id,
      createdAt: record.createdAt,
      image: record.image,
      imageName: record.imageName,
      result,
      checkedDocumentIds: checkedProgress(
        result,
        record.schema_version === 1 ? [] : record.checkedDocumentIds,
      ),
    };
  } catch (error) {
    throw new SavedInstructionsError(
      existing ? 'CORRUPT_DATA' : 'INVALID_PAYLOAD',
      existing
        ? damagedMessage
        : 'This notice could not be saved. Generate valid instructions and choose the original JPG, PNG, or WEBP image (up to 25 MB).',
      { cause: error },
    );
  }
}

function summaryFor(
  entry: SavedInstruction,
  thumbnail: Blob | null = null,
): SavedInstructionSummary {
  return {
    id: entry.id,
    createdAt: entry.createdAt,
    title: entry.result.analysis.document.title_english,
    synthetic: entry.result.synthetic,
    imageName: entry.imageName,
    thumbnail,
    unreadableMessage: null,
  };
}

function migratedSummary(input: unknown, key: IDBValidKey) {
  try {
    return summaryFor(readRecord(input, true));
  } catch {
    // Keep the actual key; never invent an identifier for damaged data.
    return {
      id: key,
      createdAt: '',
      title: 'Unreadable saved notice',
      synthetic: false,
      imageName: '',
      thumbnail: null,
      unreadableMessage: damagedMessage,
    };
  }
}

function openDatabase(
  operation: 'save' | 'load' | 'delete',
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      if (typeof indexedDB === 'undefined') {
        throw new SavedInstructionsError(
          'UNAVAILABLE',
          'Saving is unavailable in this browser. Use a browser with device storage enabled.',
        );
      }
      request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch (error) {
      reject(storageError(error, operation));
      return;
    }
    let settled = false;
    let upgradeError: unknown;
    const fail = (error: SavedInstructionsError) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    request.onupgradeneeded = () => {
      try {
        const database = request.result;
        const transaction = request.transaction!;
        const records = database.objectStoreNames.contains(STORE_NAME)
          ? transaction.objectStore(STORE_NAME)
          : database.createObjectStore(STORE_NAME, { keyPath: 'id' });
        if (!database.objectStoreNames.contains(SUMMARY_STORE)) {
          const summaries = database.createObjectStore(SUMMARY_STORE, {
            keyPath: 'id',
          });
          summaries.createIndex(DATE_INDEX, ['createdAt', 'id']);
          const cursorRequest = records.openCursor();
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) return;
            summaries.put(migratedSummary(cursor.value, cursor.primaryKey));
            cursor.continue();
          };
        }
      } catch (error) {
        upgradeError = error;
        request.transaction?.abort();
      }
    };
    request.onblocked = () =>
      fail(
        new SavedInstructionsError(
          'BLOCKED',
          'Another tab is blocking saved notices. Close other tabs of this app and try again.',
        ),
      );
    request.onerror = () =>
      fail(storageError(upgradeError ?? request.error, operation));
    request.onsuccess = () => {
      const database = request.result;
      if (settled) {
        database.close();
        return;
      }
      settled = true;
      database.onversionchange = () => database.close();
      resolve(database);
    };
  });
}

async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  operation: 'save' | 'load' | 'delete',
  action: (
    transaction: IDBTransaction,
    setResult: (value: T) => void,
    fail: (error: unknown) => void,
  ) => void,
): Promise<T> {
  const database = await openDatabase(operation);
  try {
    return await new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction | undefined;
      let result: T;
      let failure: unknown;
      try {
        tx = database.transaction(
          stores.length === 1 ? stores[0] : stores,
          mode,
        );
        tx.oncomplete = () => resolve(result);
        tx.onabort = () =>
          reject(storageError(failure ?? tx?.error, operation));
        tx.onerror = (event) => {
          const request = event.target as IDBRequest | null;
          failure ??= request?.error ?? tx?.error;
        };
        action(
          tx,
          (value) => {
            result = value;
          },
          (error) => {
            failure = error;
            tx!.abort();
          },
        );
      } catch (error) {
        failure = error;
        tx?.abort();
        reject(storageError(error, operation));
      }
    });
  } finally {
    database.close();
  }
}

function requestValue<T>(
  store: string,
  operation: 'load' | 'delete',
  action: (store: IDBObjectStore) => IDBRequest<T>,
  mode: IDBTransactionMode = 'readonly',
) {
  return transaction<T>([store], mode, operation, (tx, finish) => {
    const request = action(tx.objectStore(store));
    request.onsuccess = () => finish(request.result);
  });
}

/** Thumbnails are derived locally; the saved original is never recompressed. */
async function createThumbnail(image: Blob): Promise<Blob | null> {
  if (
    typeof document === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  )
    return null;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(image);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(
        (blob) => resolve(blob && blob.size <= 256 * 1024 ? blob : null),
        'image/jpeg',
        0.8,
      ),
    );
  } catch {
    // A preview is optional. The original remains available when opened.
    return null;
  } finally {
    bitmap?.close();
  }
}

function stored(entry: SavedInstruction) {
  return { ...entry, schema_version: 2 as const };
}

export async function saveInstruction(
  input: SaveInstructionInput,
): Promise<SavedInstruction> {
  let id: string;
  try {
    id = crypto.randomUUID();
  } catch (error) {
    throw storageError(error, 'save');
  }
  const entry = readRecord(
    {
      ...input,
      checkedDocumentIds: input.checkedDocumentIds ?? [],
      id,
      createdAt: new Date().toISOString(),
      schema_version: 2,
    },
    false,
  );
  const thumbnail = await createThumbnail(entry.image);
  await transaction<void>(
    [STORE_NAME, SUMMARY_STORE],
    'readwrite',
    'save',
    (tx) => {
      tx.objectStore(STORE_NAME).add(stored(entry));
      tx.objectStore(SUMMARY_STORE).add(summaryFor(entry, thumbnail));
    },
  );
  return entry;
}

export async function getSavedInstruction(
  id: string,
): Promise<SavedInstruction> {
  validateId(id);
  const record = await requestValue(STORE_NAME, 'load', (store) =>
    store.get(id),
  );
  if (record === undefined)
    throw new SavedInstructionsError(
      'CORRUPT_DATA',
      'This saved notice is no longer here. Refresh the saved list.',
    );
  return readRecord(record, true);
}

export async function updateSavedProgress(
  id: string,
  checkedDocumentIds: string[],
): Promise<SavedInstruction> {
  validateId(id);
  let checked: string[];
  try {
    checked = progressSchema.parse(checkedDocumentIds);
  } catch (error) {
    throw new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'The document checklist could not be saved. Reopen the notice and try again.',
      { cause: error },
    );
  }
  return transaction<SavedInstruction>(
    [STORE_NAME],
    'readwrite',
    'save',
    (tx, finish, fail) => {
      const store = tx.objectStore(STORE_NAME);
      const request = store.get(id);
      request.onsuccess = () => {
        try {
          const entry = readRecord(request.result, true);
          const updated = {
            ...entry,
            checkedDocumentIds: checkedProgress(entry.result, checked),
          };
          store.put(stored(updated));
          finish(updated);
        } catch (error) {
          // Abort before any write, and preserve a useful domain error.
          const failure =
            error instanceof SavedInstructionsError
              ? error
              : new SavedInstructionsError(
                  'INVALID_PAYLOAD',
                  'The document checklist contains an unavailable document. Reopen the notice and try again.',
                  { cause: error },
                );
          fail(failure);
        }
      };
    },
  );
}

export async function listSavedInstructions(): Promise<SavedLibrary> {
  const records: unknown[] = await requestValue(STORE_NAME, 'load', (store) =>
    store.getAll(),
  );
  const entries: SavedInstruction[] = [];
  const unreadable: SavedLibrary['unreadable'] = [];
  for (const record of records) {
    try {
      entries.push(readRecord(record, true));
    } catch (error) {
      const id =
        record && typeof record === 'object' && 'id' in record
          ? record.id
          : undefined;
      if (!savedIdSchema.safeParse(id).success || typeof id !== 'string')
        throw new SavedInstructionsError(
          'CORRUPT_DATA',
          'A damaged saved entry has no usable identifier and could not be opened safely. Your saved data has not been changed.',
          { cause: error },
        );
      unreadable.push({ id, message: damagedMessage });
    }
  }
  entries.sort(
    (left, right) =>
      right.createdAt.localeCompare(left.createdAt) ||
      right.id.localeCompare(left.id),
  );
  return { entries, unreadable };
}

export async function listSavedInstructionPage(
  options: { limit?: number; cursor?: SavedPageCursor | null } = {},
): Promise<SavedInstructionPage> {
  const parsed = z
    .strictObject({
      limit: z.number().int().min(1).max(50).default(12),
      cursor: z
        .strictObject({ createdAt: z.string(), id: savedIdSchema })
        .nullable()
        .optional(),
    })
    .safeParse(options);
  if (!parsed.success)
    throw new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'This saved-list page is invalid. Refresh the saved list.',
    );
  const { limit, cursor } = parsed.data;
  return transaction<SavedInstructionPage>(
    [SUMMARY_STORE],
    'readonly',
    'load',
    (tx, finish, fail) => {
      const summaries = tx.objectStore(SUMMARY_STORE);
      const entries: SavedInstructionSummary[] = [];
      let total = 0;
      let nextCursor: SavedPageCursor | null = null;
      const count = summaries.count();
      count.onsuccess = () => {
        total = count.result;
        finish({ entries, nextCursor, total });
      };
      const range = cursor
        ? IDBKeyRange.upperBound([cursor.createdAt, cursor.id], true)
        : undefined;
      const request = summaries.index(DATE_INDEX).openCursor(range, 'prev');
      request.onsuccess = () => {
        const item = request.result;
        if (!item) {
          finish({ entries, nextCursor, total });
          return;
        }
        if (entries.length === limit) {
          const last = entries[entries.length - 1];
          nextCursor = { createdAt: last.createdAt, id: last.id };
          finish({ entries, nextCursor, total });
          return;
        }
        const summary = summarySchema.safeParse(item.value);
        if (!summary.success) {
          fail(new SavedInstructionsError('CORRUPT_DATA', damagedMessage));
          return;
        }
        entries.push(summary.data);
        item.continue();
      };
    },
  );
}

function validateId(id: string) {
  if (!savedIdSchema.safeParse(id).success)
    throw new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'This saved notice has an invalid identifier. Refresh the saved list and try again.',
    );
}

export async function deleteSavedInstruction(id: string): Promise<void> {
  validateId(id);
  await transaction<void>(
    [STORE_NAME, SUMMARY_STORE],
    'readwrite',
    'delete',
    (tx) => {
      tx.objectStore(STORE_NAME).delete(id);
      tx.objectStore(SUMMARY_STORE).delete(id);
    },
  );
}

const backupEntrySchema = z.strictObject({
  id: z.string().uuid(),
  createdAt: z.iso.datetime(),
  result: z.unknown(),
  image: z.strictObject({
    mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    data_base64: z
      .string()
      .min(4)
      .max(Math.ceil(MAX_IMAGE_BYTES / 3) * 4),
  }),
  imageName: z.string().trim().min(1).max(255),
  checkedDocumentIds: progressSchema,
});
const backupSchema = z.strictObject({
  format: z.literal('visnotice-backup'),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  entries: z.array(backupEntrySchema).max(MAX_BACKUP_ENTRIES),
});

async function encodeBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 32768)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  return btoa(binary);
}

function decodeImage(encoded: string, type: string): Blob {
  if (encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    throw new Error('Malformed image encoding.');
  const binary = atob(encoded);
  if (
    !binary.length ||
    binary.length > MAX_IMAGE_BYTES ||
    btoa(binary) !== encoded
  )
    throw new Error('Invalid image encoding or size.');
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = [137, 80, 78, 71, 13, 10, 26, 10].every(
    (value, index) => bytes[index] === value,
  );
  const isWebp =
    String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP';
  if (
    !(type === 'image/jpeg' && isJpeg) &&
    !(type === 'image/png' && isPng) &&
    !(type === 'image/webp' && isWebp)
  )
    throw new Error('Image bytes do not match their declared type.');
  return new Blob([bytes], { type });
}

async function validateBackupImage(image: Blob): Promise<void> {
  const checkDimensions = (width: number, height: number) => {
    if (!width || !height || width * height > 60_000_000)
      throw new Error('Invalid or oversized decoded image.');
  };
  if (typeof createImageBitmap !== 'undefined') {
    const bitmap = await createImageBitmap(image);
    try {
      checkDimensions(bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
    return;
  }
  if (typeof Image !== 'undefined') {
    const photo = new Image();
    const url = URL.createObjectURL(image);
    try {
      photo.src = url;
      await photo.decode();
      checkDimensions(photo.naturalWidth, photo.naturalHeight);
    } finally {
      photo.src = '';
      URL.revokeObjectURL(url);
    }
  }
}

/** An explicit local download includes original photos; never sent to a server. */
export async function exportSavedInstructions(): Promise<Blob> {
  const count = await requestValue(STORE_NAME, 'load', (store) =>
    store.count(),
  );
  if (count > MAX_BACKUP_ENTRIES)
    throw new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'This library has too many notices for one backup (100 maximum). Remove some notices before exporting.',
    );
  const library = await listSavedInstructions();
  if (library.unreadable.length)
    throw new SavedInstructionsError(
      'CORRUPT_DATA',
      'A saved notice could not be included in the backup. Remove unreadable entries before exporting.',
    );
  if (
    library.entries.length > MAX_BACKUP_ENTRIES ||
    library.entries.reduce((sum, entry) => sum + entry.image.size, 0) >
      MAX_BACKUP_IMAGE_BYTES
  )
    throw new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'This library is too large for one backup (100 notices or 64 MB of photographs). Remove some notices before exporting.',
    );
  const entries = [];
  for (const entry of library.entries)
    entries.push({
      id: entry.id,
      createdAt: entry.createdAt,
      result: entry.result,
      imageName: entry.imageName,
      checkedDocumentIds: entry.checkedDocumentIds,
      image: {
        mime_type: entry.image.type,
        data_base64: await encodeBase64(entry.image),
      },
    });
  const backup = new Blob(
    [
      JSON.stringify({
        format: 'visnotice-backup',
        version: 1,
        exportedAt: new Date().toISOString(),
        entries,
      }),
    ],
    { type: 'application/json' },
  );
  if (backup.size > MAX_BACKUP_BYTES)
    throw new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'This backup is too large. Remove some notices before exporting.',
    );
  return backup;
}

export async function importSavedInstructions(
  file: Blob,
): Promise<{ imported: number }> {
  let entries: SavedInstruction[];
  try {
    if (
      !(file instanceof Blob) ||
      !file.size ||
      file.size > MAX_BACKUP_BYTES ||
      !['', 'application/json', 'text/plain'].includes(file.type)
    )
      throw new Error('Invalid backup file type or size.');
    const backup = backupSchema.parse(JSON.parse(await file.text()));
    const ids = new Set<string>();
    entries = backup.entries.map((entry) => {
      if (ids.has(entry.id)) throw new Error('Duplicate backup identifiers.');
      ids.add(entry.id);
      return readRecord(
        {
          ...entry,
          schema_version: 2,
          image: decodeImage(entry.image.data_base64, entry.image.mime_type),
        },
        true,
      );
    });
    if (
      entries.reduce((sum, entry) => sum + entry.image.size, 0) >
      MAX_BACKUP_IMAGE_BYTES
    )
      throw new Error('Backup image total exceeds the cap.');
    // Fully decode every image before the transaction; Safari can use Image.decode.
    for (const entry of entries) await validateBackupImage(entry.image);
  } catch (error) {
    throw new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'This is not a valid VisNotice backup, or it contains damaged notices or images. No notices were imported. Choose a VisNotice JSON backup up to 96 MB.',
      { cause: error },
    );
  }
  const thumbnails: Array<Blob | null> = [];
  for (const entry of entries)
    thumbnails.push(await createThumbnail(entry.image));
  await transaction<void>(
    [STORE_NAME, SUMMARY_STORE],
    'readwrite',
    'save',
    (tx) => {
      entries.forEach((entry, index) => {
        tx.objectStore(STORE_NAME).add(stored(entry));
        tx.objectStore(SUMMARY_STORE).add(summaryFor(entry, thumbnails[index]));
      });
    },
  );
  return { imported: entries.length };
}
