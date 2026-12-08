"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  flushRatings,
  type FlushResult,
  type PendingRating,
  type RatingStore,
} from "./rating-queue";

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** How often to retry while ratings are waiting (the browser's online event also retries). */
export const RETRY_MS = 10_000;

/**
 * Keeps the SLP device's ratings safe through connection drops (PRD
 * section 6): ratings wait in the store until the database has them.
 */
export function useRatingSync(opts: {
  sessionId: string;
  store: RatingStore;
  send: (r: PendingRating) => Promise<void>;
  onRejected: (rejected: FlushResult["rejected"]) => void;
  /** Ratings found in the store when the page opens (made before a reload). */
  onRestored?: (left: PendingRating[]) => void;
  /** Runs after a try that reached the server, for other writes that waited. */
  onReconnect?: () => void;
}) {
  const { sessionId, store } = opts;
  const [pending, setPending] = useState<PendingRating[]>([]);
  // Offline when the browser says so, or when the last try could not reach the server.
  const browserOnline = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [unreachable, setUnreachable] = useState(false);
  const latest = useRef(opts);
  useEffect(() => {
    latest.current = opts;
  });

  const running = useRef<Promise<number> | null>(null);

  /** Sends what is queued; resolves to how many ratings are still waiting. */
  const flush = useCallback((): Promise<number> => {
    running.current ??= (async () => {
      try {
        const result = await flushRatings(store, sessionId, (r) => latest.current.send(r));
        setPending(await store.all(sessionId));
        const stillOffline = result.remaining > 0;
        setUnreachable(stillOffline);
        if (result.rejected.length) latest.current.onRejected(result.rejected);
        if (!stillOffline) latest.current.onReconnect?.();
        return result.remaining;
      } finally {
        running.current = null;
      }
    })();
    return running.current;
  }, [store, sessionId]);

  const enqueue = useCallback(
    async (r: PendingRating) => {
      setPending((p) => [...p, r]);
      await store.put(r);
      // A flush already running may have read the queue before this rating.
      await running.current;
      return flush();
    },
    [store, flush],
  );

  // Ratings left from before a reload: show them and send them.
  useEffect(() => {
    let cancelled = false;
    void store.all(sessionId).then((left) => {
      if (cancelled) return;
      if (left.length) latest.current.onRestored?.(left);
      setPending((p) => [...left, ...p.filter((x) => !left.some((l) => l.id === x.id))]);
      if (left.length) void flush();
    });
    return () => {
      cancelled = true;
    };
  }, [store, sessionId, flush]);

  useEffect(() => {
    const goOnline = () => void flush();
    window.addEventListener("online", goOnline);
    return () => window.removeEventListener("online", goOnline);
  }, [flush]);

  const waiting = pending.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void flush(), RETRY_MS);
    return () => clearInterval(t);
  }, [waiting, flush]);

  const offline = !browserOnline || unreachable;
  return { pending, offline, flush, enqueue, persistent: store.persistent };
}
