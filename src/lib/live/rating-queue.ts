import type { RatingCode } from "@/config/rating-scale";

/**
 * Offline queue for ratings (PRD section 6). Every rating goes into browser
 * storage (IndexedDB) first and is removed once the database has it, so a
 * rating made while the SLP device is offline, or just before a reload, is
 * synced when the connection returns. Trial ids are made on the device, so
 * sending one twice cannot create a duplicate.
 */

export type PendingRating = {
  id: string;
  sessionId: string;
  itemId: string;
  stage: number;
  rating: RatingCode;
  /** When the SLP tapped the rating, stored as the trial's rated_at. */
  ratedAt: string;
};

export type RatingStore = {
  all(sessionId: string): Promise<PendingRating[]>;
  put(rating: PendingRating): Promise<void>;
  remove(id: string): Promise<void>;
  /** False when ratings are kept only in memory (no IndexedDB): they survive offline, not a reload. */
  readonly persistent: boolean;
};

/** A write that failed because the device could not reach the server; worth retrying. */
export class OfflineError extends Error {
  readonly offline = true;
}

export function isOffline(e: unknown): boolean {
  return e instanceof OfflineError;
}

const byTime = (a: PendingRating, b: PendingRating) => a.ratedAt.localeCompare(b.ratedAt);

export function memoryRatingStore(): RatingStore {
  const items = new Map<string, PendingRating>();
  return {
    persistent: false,
    async all(sessionId) {
      return [...items.values()].filter((r) => r.sessionId === sessionId).sort(byTime);
    },
    async put(r) {
      items.set(r.id, r);
    },
    async remove(id) {
      items.delete(id);
    },
  };
}

const DB_NAME = "articulation-tool";
const STORE = "pending-ratings";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("sessionId", "sessionId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * IndexedDB store. Falls back to memory when IndexedDB is missing or fails
 * to open (for example some private browsing modes).
 */
export function idbRatingStore(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): RatingStore {
  if (!factory) return memoryRatingStore();
  let db: Promise<IDBDatabase> | null = null;
  const fallback = memoryRatingStore();
  let failed = false;

  const withStore = async <T>(
    mode: IDBTransactionMode,
    fn: (s: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    db ??= openDb(factory);
    const tx = (await db).transaction(STORE, mode);
    // A write is only safe once its transaction has committed.
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    done.catch(() => undefined); // readonly: nothing to wait for
    const result = await request(fn(tx.objectStore(STORE)));
    if (mode === "readwrite") await done;
    return result;
  };

  // On any IndexedDB failure keep going in memory rather than lose ratings.
  const guard = async <T>(idb: () => Promise<T>, mem: () => Promise<T>): Promise<T> => {
    if (failed) return mem();
    try {
      return await idb();
    } catch {
      failed = true;
      return mem();
    }
  };

  return {
    get persistent() {
      return !failed;
    },
    all: (sessionId) =>
      guard(
        async () =>
          (await withStore("readonly", (s) => s.index("sessionId").getAll(sessionId))).sort(
            byTime,
          ) as PendingRating[],
        () => fallback.all(sessionId),
      ),
    put: (r) =>
      guard(
        async () => {
          await withStore("readwrite", (s) => s.put(r));
        },
        () => fallback.put(r),
      ),
    remove: (id) =>
      guard(
        async () => {
          await withStore("readwrite", (s) => s.delete(id));
          await fallback.remove(id);
        },
        () => fallback.remove(id),
      ),
  };
}

export type FlushResult = {
  synced: string[];
  /** Ratings the database refused (not a connection problem); removed from the queue. */
  rejected: { rating: PendingRating; message: string }[];
  /** Still queued because the device is offline. */
  remaining: number;
};

/**
 * Sends queued ratings oldest first. Stops at the first connection failure
 * so the rest wait for the next try.
 */
export async function flushRatings(
  store: RatingStore,
  sessionId: string,
  send: (r: PendingRating) => Promise<void>,
): Promise<FlushResult> {
  const queue = await store.all(sessionId);
  const result: FlushResult = { synced: [], rejected: [], remaining: 0 };
  for (let i = 0; i < queue.length; i++) {
    const r = queue[i];
    try {
      await send(r);
      await store.remove(r.id);
      result.synced.push(r.id);
    } catch (e) {
      if (isOffline(e)) {
        result.remaining = queue.length - i;
        break;
      }
      await store.remove(r.id);
      result.rejected.push({ rating: r, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return result;
}
