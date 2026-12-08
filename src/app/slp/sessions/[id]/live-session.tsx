"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FormAlert } from "@/components/form";
import { buttonClass } from "@/components/styles";
import { RATING_SCALE, type RatingCode } from "@/config/rating-scale";
import { stageName, STAGES } from "@/config/stages";
import { pictureUrl } from "@/lib/content-shared";
import { useLiveChannel, type OpenChannel } from "@/lib/live/channel";
import { buildPrompt, type SessionItem } from "@/lib/live/prompt";
import { nextSeq, type LiveMessage, type SessionStatus } from "@/lib/live/protocol";
import {
  idbRatingStore,
  isOffline,
  type FlushResult,
  type RatingStore,
} from "@/lib/live/rating-queue";
import { createSessionApi, type SessionApi } from "@/lib/live/session-api";
import { itemsForStage, nextItemId, stageStats } from "@/lib/live/session-logic";
import { useRatingSync } from "@/lib/live/use-rating-sync";
import { PairingPanel } from "./pairing-panel";
import { refreshPredictionForSession } from "../../children/[id]/progress/actions";
import { generateReport } from "./report-actions";

export type LiveTrial = { id: string; content_item_id: string; stage: number; rating: RatingCode };

export type LiveSessionProps = {
  session: {
    id: string;
    pairCode: string;
    status: Exclude<SessionStatus, "ended">;
    currentStage: number;
    currentItemId: string | null;
    remarks: string;
    plannedItemIds: string[];
  };
  childId: string;
  childAlias: string;
  sound: { id: string; ipa: string; label: string };
  slpId: string;
  items: SessionItem[];
  trials: LiveTrial[];
  /** For tests. */
  api?: SessionApi;
  openChannel?: OpenChannel;
  draftReport?: (sessionId: string) => Promise<unknown>;
  updatePrediction?: (sessionId: string) => Promise<unknown>;
  ratingStore?: RatingStore;
};

const MAX_STAGE = STAGES[STAGES.length - 1].stage;

const OFFLINE_MESSAGE =
  "No connection. Ratings are kept on this device and sync when the connection returns. Try this again once you are back online.";

const ratingsWord = (n: number) => (n === 1 ? "1 rating" : `${n} ratings`);

export function LiveSession(props: LiveSessionProps) {
  const { session, items, sound, slpId } = props;
  const router = useRouter();
  const draftReport = props.draftReport ?? generateReport;
  const updatePrediction = props.updatePrediction ?? refreshPredictionForSession;
  const api = useMemo(
    () =>
      props.api ??
      createSessionApi({ sessionId: session.id, childId: props.childId, soundId: sound.id }),
    [props.api, props.childId, session.id, sound.id],
  );

  const [status, setStatus] = useState<SessionStatus>(session.status);
  const [stage, setStage] = useState(session.currentStage);
  const stageItems = useMemo(
    () => itemsForStage(items, session.plannedItemIds, stage),
    [items, session.plannedItemIds, stage],
  );
  const [currentId, setCurrentId] = useState<string | null>(
    stageItems.some((i) => i.id === session.currentItemId)
      ? session.currentItemId
      : (stageItems[0]?.id ?? null),
  );
  const current = items.find((i) => i.id === currentId) ?? null;

  const [trials, setTrials] = useState<LiveTrial[]>(props.trials);
  const [store] = useState(() => props.ratingStore ?? idbRatingStore());
  const [remarks, setRemarks] = useState(session.remarks);
  const [remarksSaved, setRemarksSaved] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<null | "advance" | "end">(null);
  const [busy, setBusy] = useState(false);

  // ---- Offline queue (PRD section 6) ----
  const unsavedPosition = useRef<{ itemId: string; stage: number } | null>(null);
  const savePosition = useCallback(
    async (itemId: string, atStage: number) => {
      try {
        await api.setCurrent({ itemId, stage: atStage });
        unsavedPosition.current = null;
      } catch (e) {
        // Only used to resume after a reload, so it can wait for the connection.
        if (!isOffline(e)) throw e;
        unsavedPosition.current = { itemId, stage: atStage };
      }
    },
    [api],
  );

  const onRejected = useCallback((rejected: FlushResult["rejected"]) => {
    const ids = new Set(rejected.map((r) => r.rating.id));
    setTrials((t) => t.filter((x) => !ids.has(x.id)));
    setError(
      `${rejected.length === 1 ? "A rating" : `${rejected.length} ratings`} could not be saved: ${rejected[0].message}`,
    );
  }, []);

  const sync = useRatingSync({
    sessionId: session.id,
    store,
    send: (r) =>
      api.rate({
        id: r.id,
        itemId: r.itemId,
        stage: r.stage,
        rating: r.rating,
        ratedAt: r.ratedAt,
      }),
    onRejected,
    onRestored: (left) =>
      setTrials((t) => {
        const known = new Set(t.map((x) => x.id));
        return [
          ...t,
          ...left
            .filter((p) => !known.has(p.id))
            .map((p) => ({
              id: p.id,
              content_item_id: p.itemId,
              stage: p.stage,
              rating: p.rating,
            })),
        ];
      }),
    onReconnect: () => {
      const p = unsavedPosition.current;
      if (p) void savePosition(p.itemId, p.stage).catch(() => undefined);
    },
  });

  // ---- Child device link ----
  const seq = useRef(0);
  const sentAt = useRef(new Map<number, number>());
  const [childSeen, setChildSeen] = useState(false);
  const [delayMs, setDelayMs] = useState<number | null>(null);

  const stateRef = useRef({ status, current });
  useEffect(() => {
    stateRef.current = { status, current };
  });

  const sendRef = useRef<(m: LiveMessage) => void>(() => undefined);

  const broadcastState = useCallback(() => {
    const { status: s, current: item } = stateRef.current;
    seq.current = nextSeq(seq.current);
    sentAt.current.set(seq.current, performance.now());
    sendRef.current({
      type: "state",
      seq: seq.current,
      status: s,
      prompt: s === "live" && item ? buildPrompt(item) : null,
    });
  }, []);

  const onMessage = useCallback(
    (msg: LiveMessage) => {
      if (msg.type === "hello") {
        setChildSeen(true);
        broadcastState();
      } else if (msg.type === "ack") {
        const t = sentAt.current.get(msg.seq);
        if (t !== undefined) {
          // Half the round trip approximates SLP action → child view.
          setDelayMs(Math.round((performance.now() - t) / 2));
          sentAt.current.delete(msg.seq);
        }
        setChildSeen(true);
      }
    },
    [broadcastState],
  );

  const { status: link, send } = useLiveChannel(session.pairCode, onMessage, props.openChannel);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  // Re-send whenever what the child should see changes.
  useEffect(() => {
    broadcastState();
  }, [status, currentId, broadcastState]);

  useEffect(() => {
    if (link === "connected") broadcastState();
  }, [link, broadcastState]);

  // ---- Actions ----
  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(
        isOffline(e) ? OFFLINE_MESSAGE : e instanceof Error ? e.message : "Something went wrong.",
      );
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    run(async () => {
      await api.start();
      if (currentId) await api.setCurrent({ itemId: currentId, stage });
      setStatus("live");
    });

  const goTo = (itemId: string, atStage = stage) =>
    run(async () => {
      setCurrentId(itemId);
      await savePosition(itemId, atStage);
    });

  const next = () => {
    const id = nextItemId(stageItems, currentId);
    if (id) void goTo(id);
  };

  const rate = (rating: RatingCode) => {
    if (!current || status !== "live") return;
    const trial: LiveTrial = {
      id: crypto.randomUUID(),
      content_item_id: current.id,
      stage,
      rating,
    };
    setTrials((t) => [...t, trial]);
    setError(null);
    // Queued first, so a rating made offline or just before a reload is not lost.
    void sync.enqueue({
      id: trial.id,
      sessionId: session.id,
      itemId: trial.content_item_id,
      stage,
      rating,
      ratedAt: new Date().toISOString(),
    });
  };

  const playModel = () => {
    if (!current) return;
    seq.current = nextSeq(seq.current);
    send({ type: "play", seq: seq.current, itemId: current.id });
  };

  const reward = () => {
    seq.current = nextSeq(seq.current);
    send({ type: "reward", seq: seq.current });
  };

  const advance = () =>
    run(async () => {
      const to = stage + 1;
      const nextItems = itemsForStage(items, session.plannedItemIds, to);
      await api.advanceStage({ from: stage, to, slpId });
      const first = nextItems[0]?.id ?? null;
      if (first) await savePosition(first, to);
      setStage(to);
      setCurrentId(first);
      setConfirming(null);
    });

  const end = () =>
    run(async () => {
      // Ratings cannot be added once the session has ended, so every queued one goes first.
      const waiting = await sync.flush();
      if (waiting > 0) {
        throw new Error(
          `${ratingsWord(waiting)} not synced yet. Reconnect, then end the session so no rating is lost.`,
        );
      }
      // Remarks go into the report, so save any the SLP has not left the box for.
      if (!remarksSaved) {
        await api.saveRemarks(remarks);
        setRemarksSaved(true);
      }
      await api.end();
      setStatus("ended");
      // Draft the report straight away (F7). If this fails the summary page offers a button.
      await draftReport(session.id).catch(() => undefined);
      // Then the progress prediction (F8), so it is stored before the next session.
      await updatePrediction(session.id).catch(() => undefined);
      setConfirming(null);
      router.refresh();
    });

  const saveRemarks = () => {
    if (remarksSaved) return;
    void run(async () => {
      await api.saveRemarks(remarks);
      setRemarksSaved(true);
    });
  };

  // ---- Derived display ----
  const stats = stageStats(trials, stage);
  const waitingCount = sync.pending.length;
  const nextStageHasItems = itemsForStage(items, [], stage + 1).length > 0;
  const live = status === "live";
  const pic = current?.picture_path && current.stage >= 3 ? pictureUrl(current.picture_path) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <section className="flex flex-col gap-5" aria-label="Session controls">
        <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-2xl font-semibold text-zinc-900">
            <span className="font-mono">{props.childAlias}</span> ·{" "}
            <span className="font-mono">/{sound.ipa}/</span>
          </h1>
          <span className="text-sm text-zinc-700">
            Stage {stage}: {stageName(stage)}
          </span>
          <span
            className={`rounded px-2 py-0.5 text-xs font-semibold ${live ? "bg-green-100 text-green-900" : "bg-zinc-200 text-zinc-800"}`}
          >
            {live ? "Live" : status === "ended" ? "Ended" : "Not started"}
          </span>
          <span role="status" aria-live="polite">
            {sync.offline || waitingCount > 0 ? (
              <span
                className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950"
                data-testid="sync-badge"
              >
                {sync.offline ? "Offline, will sync" : "Syncing"}
                {waitingCount > 0 ? ` · ${ratingsWord(waitingCount)} waiting` : ""}
                {waitingCount > 0 && !sync.persistent ? " · keep this page open" : ""}
              </span>
            ) : null}
          </span>
        </header>

        {error ? <FormAlert error={error} /> : null}

        <div className="flex items-center gap-5 rounded-lg border border-zinc-200 bg-white p-5">
          {pic ? (
            /* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL */
            <img src={pic} alt="" className="size-24 rounded border object-contain" />
          ) : null}
          <div className="flex-1">
            <p className="text-sm text-zinc-700">Current item</p>
            <p className="text-3xl font-semibold text-zinc-900" data-testid="current-item">
              {current?.text ?? "No usable items at this stage"}
            </p>
            {current?.word_position ? (
              <p className="text-sm text-zinc-700">Sound position: {current.word_position}</p>
            ) : null}
          </div>
        </div>

        {!live ? (
          <div className="flex flex-col gap-2 rounded-lg border border-teal-300 bg-teal-50 p-4">
            <p className="text-sm text-teal-950">
              Pair the child device with the code on the right, then start. The child device shows a
              waiting screen until you do.
            </p>
            <div>
              <button
                type="button"
                className={buttonClass("primary")}
                onClick={start}
                disabled={busy || !current}
              >
                Start session
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={playModel}
            disabled={!live || !current}
          >
            Play model
          </button>
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={next}
            disabled={!live || busy || stageItems.length < 2}
          >
            Next item
          </button>
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={reward}
            disabled={!live}
          >
            Reward
          </button>
        </div>

        <fieldset className="flex flex-col gap-2" disabled={!live || !current}>
          <legend className="mb-2 text-sm font-medium text-zinc-900">Rate this production</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {RATING_SCALE.map((r) => (
              <button
                key={r.code}
                type="button"
                onClick={() => rate(r.code)}
                className={`min-h-14 rounded-lg border-2 px-3 py-2 text-left text-sm font-semibold disabled:opacity-50 ${
                  r.countsAsCorrect
                    ? "border-green-700 bg-green-50 text-green-900 hover:bg-green-100"
                    : "border-zinc-400 bg-white text-zinc-900 hover:bg-zinc-100"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </fieldset>

        <dl
          className="grid grid-cols-3 gap-3 rounded-lg border border-zinc-200 bg-white p-4 text-center"
          data-testid="stats"
        >
          <div>
            <dt className="text-xs text-zinc-700">Trials this stage</dt>
            <dd className="text-2xl font-semibold text-zinc-900" data-testid="stage-trials">
              {stats.trials}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-700">% correct this stage</dt>
            <dd className="text-2xl font-semibold text-zinc-900" data-testid="stage-percent">
              {stats.percentCorrect === null ? "—" : `${stats.percentCorrect}%`}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-700">Trials this session</dt>
            <dd className="text-2xl font-semibold text-zinc-900" data-testid="session-trials">
              {trials.length}
            </dd>
          </div>
        </dl>
        <p className="text-xs text-zinc-600">
          % correct is shown for your judgement. The stage only changes when you advance it.
        </p>

        <div className="flex flex-col gap-2">
          <label htmlFor="remarks" className="text-sm font-medium text-zinc-900">
            Remarks
          </label>
          <textarea
            id="remarks"
            rows={3}
            value={remarks}
            onChange={(e) => {
              setRemarks(e.target.value);
              setRemarksSaved(false);
            }}
            onBlur={saveRemarks}
            className="rounded-md border border-zinc-400 bg-white px-3 py-2 text-base text-zinc-900"
            aria-describedby="remarks-hint"
          />
          <p id="remarks-hint" className="text-xs text-zinc-600">
            Saved when you leave the box. {remarksSaved ? "" : "Not saved yet."} Remarks go into the
            session report and its AI summary: do not include names.
          </p>
        </div>
      </section>

      <aside className="flex flex-col gap-5">
        <PairingPanel
          pairCode={session.pairCode}
          link={link}
          childSeen={childSeen}
          delayMs={delayMs}
        />

        <section className="rounded-lg border border-zinc-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-semibold text-zinc-900">Items at stage {stage}</h2>
          <ul className="flex flex-col gap-1">
            {stageItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => goTo(item.id)}
                  disabled={busy}
                  aria-current={item.id === currentId ? "true" : undefined}
                  className={`w-full rounded px-2 py-1 text-left text-sm ${
                    item.id === currentId
                      ? "bg-teal-800 font-semibold text-white"
                      : "text-zinc-900 hover:bg-zinc-100"
                  }`}
                >
                  {item.text}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-white p-4">
          {confirming === "advance" ? (
            <div role="alertdialog" aria-labelledby="advance-q" className="flex flex-col gap-2">
              <p id="advance-q" className="text-sm text-zinc-900">
                Advance {props.childAlias} to stage {stage + 1} ({stageName(stage + 1)}) for /
                {sound.ipa}/?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={buttonClass("primary")}
                  onClick={advance}
                  disabled={busy}
                >
                  Yes, advance
                </button>
                <button
                  type="button"
                  className={buttonClass("secondary")}
                  onClick={() => setConfirming(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className={buttonClass("secondary")}
              onClick={() => setConfirming("advance")}
              disabled={!live || busy || stage >= MAX_STAGE || !nextStageHasItems}
            >
              Advance stage
            </button>
          )}

          {confirming === "end" ? (
            <div role="alertdialog" aria-labelledby="end-q" className="flex flex-col gap-2">
              <p id="end-q" className="text-sm text-zinc-900">
                End this session? Ratings can no longer be added.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={buttonClass("danger")}
                  onClick={end}
                  disabled={busy}
                >
                  Yes, end session
                </button>
                <button
                  type="button"
                  className={buttonClass("secondary")}
                  onClick={() => setConfirming(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className={buttonClass("danger")}
              onClick={() => setConfirming("end")}
              disabled={busy}
            >
              End session
            </button>
          )}
        </section>
      </aside>
    </div>
  );
}
