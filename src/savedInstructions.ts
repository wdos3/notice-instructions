import { z } from 'zod';
import {
  normalizeAnalysis,
  parseSavedResult,
  resultSchema,
  type AnalysisResult,
} from '../shared/schema';

const DATABASE_NAME = 'notice-instructions-saved';
const STORE_NAME = 'instructions';
const SCHEMA_VERSION = 1;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface SavedInstruction {
  id: string;
  createdAt: string;
  result: AnalysisResult;
  image: Blob;
  imageName: string;
}

export interface SaveInstructionInput {
  result: AnalysisResult;
  image: Blob;
  imageName: string;
}

export interface SavedLibrary {
  entries: SavedInstruction[];
  unreadable: Array<{ id: string; message: string }>;
}

const savedIdSchema = z.string().min(1).max(255);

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

const recordSchema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  id: z.string().uuid(),
  createdAt: z.iso.datetime(),
  result: resultSchema,
  image: z.custom<Blob>(
    (value) =>
      value instanceof Blob &&
      value.size > 0 &&
      value.size <= MAX_IMAGE_BYTES &&
      imageTypes.has(value.type),
  ),
  imageName: z.string().trim().min(1).max(255),
});
const readableRecordSchema = recordSchema.extend({ result: z.unknown() });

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
  return new SavedInstructionsError(
    'STORAGE_FAILURE',
    `Your browser could not ${operation} the saved notice${operation === 'load' ? 's' : ''}. Please try again.`,
    { cause: error },
  );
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
      request = indexedDB.open(DATABASE_NAME, SCHEMA_VERSION);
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
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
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

async function transactionRequest<T>(
  mode: IDBTransactionMode,
  operation: 'save' | 'load' | 'delete',
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase(operation);
  try {
    return await new Promise<T>((resolve, reject) => {
      let transaction: IDBTransaction | undefined;
      let result: T;
      let requestError: DOMException | null = null;
      try {
        transaction = database.transaction(STORE_NAME, mode);
        const request = action(transaction.objectStore(STORE_NAME));
        request.onsuccess = () => {
          result = request.result;
        };
        request.onerror = () => {
          requestError = request.error;
        };
        // A successful add request can still fail at commit (for example, quota).
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () =>
          reject(storageError(transaction?.error ?? requestError, operation));
        transaction.onerror = () => {
          requestError ??= transaction?.error ?? null;
        };
      } catch (error) {
        transaction?.abort();
        reject(storageError(error, operation));
      }
    });
  } finally {
    database.close();
  }
}

function readRecord(input: unknown, corrupted: boolean): SavedInstruction {
  try {
    const record = (corrupted ? readableRecordSchema : recordSchema).parse(
      input,
    );
    const result = corrupted
      ? parseSavedResult(record.result)
      : resultSchema.parse(record.result);
    const analysis = corrupted
      ? result.analysis
      : normalizeAnalysis(result.analysis);
    if (analysis.status !== 'readable')
      throw new Error('Only readable instructions can be saved.');
    return {
      id: record.id,
      createdAt: record.createdAt,
      image: record.image,
      imageName: record.imageName,
      result: { ...result, analysis, debug: null },
    };
  } catch (error) {
    throw new SavedInstructionsError(
      corrupted ? 'CORRUPT_DATA' : 'INVALID_PAYLOAD',
      corrupted
        ? 'A saved notice is damaged or incompatible and could not be opened safely. Your saved data has not been changed.'
        : 'This notice could not be saved. Generate valid instructions and choose the original JPG, PNG, or WEBP image (up to 25 MB).',
      { cause: error },
    );
  }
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
  const record = readRecord(
    {
      ...input,
      id,
      createdAt: new Date().toISOString(),
      schema_version: SCHEMA_VERSION,
    },
    false,
  );
  await transactionRequest('readwrite', 'save', (store) =>
    store.add({ ...record, schema_version: SCHEMA_VERSION }),
  );
  return record;
}

export async function listSavedInstructions(): Promise<SavedLibrary> {
  const records: unknown[] = await transactionRequest(
    'readonly',
    'load',
    (store) => store.getAll(),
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
      if (!savedIdSchema.safeParse(id).success || typeof id !== 'string') {
        throw new SavedInstructionsError(
          'CORRUPT_DATA',
          'A damaged saved entry has no usable identifier and could not be opened safely. Your saved data has not been changed.',
          { cause: error },
        );
      }
      // Preserve a deletable placeholder instead of rendering or hiding damaged data.
      unreadable.push({
        id,
        message:
          error instanceof SavedInstructionsError
            ? error.message
            : 'This saved notice could not be opened safely.',
      });
    }
  }
  entries.sort(
    (left, right) =>
      Date.parse(right.createdAt) - Date.parse(left.createdAt) ||
      left.id.localeCompare(right.id),
  );
  return { entries, unreadable };
}

export async function deleteSavedInstruction(id: string): Promise<void> {
  if (!savedIdSchema.safeParse(id).success) {
    throw new SavedInstructionsError(
      'INVALID_PAYLOAD',
      'This saved notice has an invalid identifier. Refresh the saved list and try again.',
    );
  }
  await transactionRequest('readwrite', 'delete', (store) => store.delete(id));
}
