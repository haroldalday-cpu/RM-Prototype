"use client";

import { useActionState, useMemo } from "react";
import { useFormStatus } from "react-dom";
import { FormAlert, buttonClass, describedBy, inputClass } from "@/components/form";
import { MascotFront } from "@/components/mascot/mascot-front";
import { TongueCutaway } from "@/components/mascot/tongue-cutaway";
import { useModelPlayback } from "@/components/mascot/use-model-playback";
import type { FormState } from "@/lib/form-state";
import type { Prompt, TongueViewKey } from "@/lib/live/protocol";
import type { MouthCue } from "@/lib/mascot/lipsync";
import type { ClipReviewField } from "@/lib/validation/review";
import { reviewClip } from "./actions";

export type ClipForReview = {
  clipId: string;
  itemId: string;
  stage: number;
  audioUrl: string | null;
  mouthTrack: MouthCue[];
  tongueViewKey: string;
};

type Action = (s: FormState<ClipReviewField>, f: FormData) => Promise<FormState<ClipReviewField>>;

/** Plays a clip with both mascot views, then Approve or Reject with a note (F4). */
export function ClipReview({
  clip,
  action = reviewClip,
}: {
  clip: ClipForReview;
  action?: Action;
}) {
  const prompt = useMemo<Prompt>(
    () => ({
      itemId: clip.itemId,
      stage: clip.stage,
      pictureUrl: null,
      clip: {
        audioUrl: clip.audioUrl,
        mouthTrack: clip.mouthTrack,
        tongueViewKey: clip.tongueViewKey as TongueViewKey,
      },
    }),
    [clip],
  );
  const { shape, playing, play } = useModelPlayback(prompt);
  const [state, formAction] = useActionState(action, {});
  const noteId = `note-${clip.clipId}`;
  const error = state.errors?.note;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid grid-cols-2 gap-3" data-testid="clip-preview">
          <div className="rounded-xl bg-sky-50 p-2">
            <MascotFront shape={shape} className="w-36" />
          </div>
          <div className="rounded-xl bg-sky-50 p-2">
            <TongueCutaway
              viewKey={clip.tongueViewKey as TongueViewKey}
              active={playing}
              className="w-36"
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <button type="button" onClick={play} className={buttonClass("secondary")}>
            {playing ? "Playing…" : "Play clip"}
          </button>
          {!clip.audioUrl ? (
            <p className="text-xs text-amber-900">No audio file: only the mouth moves.</p>
          ) : null}
        </div>
      </div>

      <form action={formAction} className="flex max-w-xl flex-col gap-2">
        <input type="hidden" name="clipId" value={clip.clipId} />
        <label htmlFor={noteId} className="text-sm font-medium text-zinc-900">
          Note (needed to reject)
        </label>
        <textarea
          id={noteId}
          name="note"
          rows={2}
          defaultValue={state.values?.note}
          className={inputClass}
          {...describedBy(noteId, { error })}
        />
        {error ? (
          <p id={`${noteId}-error`} className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <FormAlert error={state.error} success={state.success} />
        <div className="flex gap-3">
          <Decision intent="approve">Approve</Decision>
          <Decision intent="reject">Reject</Decision>
        </div>
      </form>
    </div>
  );
}

function Decision({ intent, children }: { intent: "approve" | "reject"; children: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      className={buttonClass(intent === "approve" ? "primary" : "danger")}
    >
      {children}
    </button>
  );
}
