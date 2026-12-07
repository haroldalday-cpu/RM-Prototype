/**
 * Mouth shapes follow Rhubarb Lip Sync's set (PRD section 5):
 *   A  closed (P, B, M)          B  slightly open, teeth (most consonants)
 *   C  open (EH, AE)             D  wide open (AA)
 *   E  rounded (AO, ER)          F  puckered (UW, OW, W)
 *   G  upper teeth on lip (F, V) H  tongue raised (L)
 *   X  rest / idle
 */
export const MOUTH_SHAPES = ["A", "B", "C", "D", "E", "F", "G", "H", "X"] as const;
export type MouthShape = (typeof MOUTH_SHAPES)[number];

export type MouthCue = { t: number; shape: MouthShape };

export function isMouthShape(v: unknown): v is MouthShape {
  return typeof v === "string" && (MOUTH_SHAPES as readonly string[]).includes(v);
}

/** Keeps valid cues, sorted by time. Bad data from storage never breaks the view. */
export function normaliseTrack(raw: unknown): MouthCue[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (c): c is MouthCue =>
        !!c && typeof c === "object" && Number.isFinite(c.t) && c.t >= 0 && isMouthShape(c.shape),
    )
    .map((c) => ({ t: c.t, shape: c.shape }))
    .sort((a, b) => a.t - b.t);
}

/** Shape at time t (seconds): the last cue at or before t; rest before the first cue. */
export function shapeAt(track: MouthCue[], t: number): MouthShape {
  let shape: MouthShape = "X";
  for (const cue of track) {
    if (cue.t > t) break;
    shape = cue.shape;
  }
  return shape;
}

/** How long to animate when there is no audio to time against (placeholder clips). */
export function trackDuration(track: MouthCue[], tail = 0.25): number {
  return track.length ? track[track.length - 1].t + tail : 0;
}
