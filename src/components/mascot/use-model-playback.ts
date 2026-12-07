"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Prompt } from "@/lib/live/protocol";
import { normaliseTrack, shapeAt, trackDuration, type MouthShape } from "@/lib/mascot/lipsync";

// 0.1 s of silence. Playing it inside the first tap unlocks audio on tablets.
const SILENCE =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQQAAACAgICA";

/** play() returns a promise in modern browsers, but not everywhere; never let it throw. */
function safePlay(el: HTMLAudioElement) {
  try {
    void Promise.resolve(el.play()).catch(() => undefined);
  } catch {
    // Autoplay blocked or not supported: the mouth still animates.
  }
}

type Frame = { itemId: string; shape: MouthShape; playing: boolean };

/**
 * Plays a prompt's model: the approved clip audio, with the mouth following
 * the clip's mouth_track against the audio clock. Placeholder clips with no
 * audio animate the mouth on a timer instead. Output only: never records.
 */
export function useModelPlayback(prompt: Prompt | null) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [frame, setFrame] = useState<Frame | null>(null);

  /** Call from a tap: browsers only allow audio after a user gesture. */
  const unlock = useCallback(() => {
    const el = audioRef.current ?? new Audio();
    el.src = SILENCE;
    safePlay(el);
    audioRef.current = el;
    setUnlocked(true);
  }, []);

  // Preload the clip's audio so playback starts at once (the browser caches media).
  useEffect(() => {
    const el = audioRef.current;
    if (el && prompt?.clip.audioUrl) {
      el.src = prompt.clip.audioUrl;
      el.preload = "auto";
      el.load();
    }
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [prompt, unlocked]);

  const play = useCallback(() => {
    if (!prompt) return;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    const itemId = prompt.itemId;
    const track = normaliseTrack(prompt.clip.mouthTrack);
    const fallbackEnd = trackDuration(track);
    // Called from a click (e.g. the reviewer preview), play() may come before unlock():
    // create the element here, inside the user gesture, and point it at this clip.
    const url = prompt.clip.audioUrl;
    if (url && !audioRef.current) audioRef.current = new Audio();
    const el = audioRef.current;
    if (url && el && el.src !== url) el.src = url;
    const started = performance.now();
    const elapsed = () => (performance.now() - started) / 1000;

    const withAudio = !!(el && prompt.clip.audioUrl);
    if (withAudio && el) {
      el.currentTime = 0;
      safePlay(el);
    }
    const clock = () => (withAudio && el ? el.currentTime : elapsed());
    const done = () =>
      withAudio && el
        ? el.ended ||
          el.error !== null ||
          // If the audio never starts (blocked or missing), stop after the track.
          (el.paused && elapsed() > fallbackEnd + 1)
        : elapsed() > fallbackEnd;

    const tick = () => {
      if (done()) {
        rafRef.current = null;
        setFrame({ itemId, shape: "X", playing: false });
        return;
      }
      setFrame({ itemId, shape: shapeAt(track, clock()), playing: true });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [prompt]);

  // A frame from a previous item never shows on the next one.
  const current = frame && prompt && frame.itemId === prompt.itemId ? frame : null;
  return {
    shape: current?.shape ?? ("X" as MouthShape),
    playing: current?.playing ?? false,
    play,
    unlock,
    unlocked,
  };
}
