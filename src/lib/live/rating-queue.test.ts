import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import {
  flushRatings,
  idbRatingStore,
  memoryRatingStore,
  OfflineError,
  type PendingRating,
} from "./rating-queue";
import { isConnectionError } from "./session-api";

const rating = (id: string, ratedAt: string, sessionId = "sess"): PendingRating => ({
  id,
  sessionId,
  itemId: "item",
  stage: 1,
  rating: "correct",
  ratedAt,
});

describe("IndexedDB rating store", () => {
  it("keeps ratings across a reload (a new store on the same database)", async () => {
    const factory = new IDBFactory();
    const first = idbRatingStore(factory);
    await first.put(rating("b", "2026-12-08T01:00:02Z"));
    await first.put(rating("a", "2026-12-08T01:00:01Z"));
    await first.put(rating("other", "2026-12-08T01:00:00Z", "another-session"));

    const afterReload = idbRatingStore(factory);
    expect(afterReload.persistent).toBe(true);
    expect((await afterReload.all("sess")).map((r) => r.id)).toEqual(["a", "b"]);
    await afterReload.remove("a");
    expect((await idbRatingStore(factory).all("sess")).map((r) => r.id)).toEqual(["b"]);
  });

  it("falls back to memory without IndexedDB", async () => {
    const store = idbRatingStore(undefined);
    expect(store.persistent).toBe(false);
    await store.put(rating("a", "2026-12-08T01:00:00Z"));
    expect(await store.all("sess")).toHaveLength(1);
  });

  it("falls back to memory if IndexedDB fails to open", async () => {
    const broken = {
      open: () => {
        throw new Error("blocked");
      },
    } as unknown as IDBFactory;
    const store = idbRatingStore(broken);
    await store.put(rating("a", "2026-12-08T01:00:00Z"));
    expect(store.persistent).toBe(false);
    expect(await store.all("sess")).toHaveLength(1);
  });
});

describe("flushRatings", () => {
  it("sends oldest first and stops at the first connection failure", async () => {
    const store = memoryRatingStore();
    for (const [id, t] of [
      ["r1", "01"],
      ["r2", "02"],
      ["r3", "03"],
    ]) {
      await store.put(rating(id, `2026-12-08T01:00:${t}Z`));
    }
    const sent: string[] = [];
    const result = await flushRatings(store, "sess", async (r) => {
      if (r.id === "r2") throw new OfflineError("no connection");
      sent.push(r.id);
    });
    expect(sent).toEqual(["r1"]);
    expect(result).toEqual({ synced: ["r1"], rejected: [], remaining: 2 });
    expect((await store.all("sess")).map((r) => r.id)).toEqual(["r2", "r3"]);
  });

  it("drops ratings the database refuses and carries on", async () => {
    const store = memoryRatingStore();
    await store.put(rating("r1", "2026-12-08T01:00:01Z"));
    await store.put(rating("r2", "2026-12-08T01:00:02Z"));
    const result = await flushRatings(store, "sess", async (r) => {
      if (r.id === "r1") throw new Error("This session has ended");
    });
    expect(result.synced).toEqual(["r2"]);
    expect(result.rejected).toEqual([
      { rating: expect.objectContaining({ id: "r1" }), message: "This session has ended" },
    ]);
    expect(await store.all("sess")).toEqual([]);
  });
});

describe("isConnectionError", () => {
  it("tells a failed fetch from a database refusal", () => {
    expect(isConnectionError({ message: "TypeError: Failed to fetch", code: "" })).toBe(true);
    expect(isConnectionError({ message: "TypeError: Load failed" })).toBe(true);
    expect(isConnectionError({ message: "NetworkError when attempting to fetch resource." })).toBe(
      true,
    );
    expect(isConnectionError({ message: "This session has ended", code: "23514" })).toBe(false);
    expect(isConnectionError({ message: "permission denied", code: "42501" })).toBe(false);
  });
});
