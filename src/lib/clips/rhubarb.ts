import { isMouthShape, type MouthCue } from "@/lib/mascot/lipsync";

/**
 * Rhubarb Lip Sync (https://github.com/DanielSWolf/rhubarb-lip-sync), run
 * offline on the TTS audio. Its JSON output lists mouth cues with Preston
 * Blair shapes A to F plus the extended G, H and X, the same letters the
 * mascot draws.
 */

/** Command-line arguments: phonetic recogniser (works for isolated sounds), JSON out. */
export function rhubarbArgs(wavPath: string, dialogPath: string | null): string[] {
  return [
    "--recognizer",
    "phonetic",
    "--exportFormat",
    "json",
    "--extendedShapes",
    "GHX",
    ...(dialogPath ? ["--dialogFile", dialogPath] : []),
    "--machineReadable",
    wavPath,
  ];
}

type RhubarbJson = { mouthCues?: { start?: unknown; value?: unknown }[] };

/** Rhubarb JSON to the stored mouth_track: [{ t, shape }], sorted, starting at 0. */
export function parseRhubarb(json: string | RhubarbJson): MouthCue[] {
  const data: RhubarbJson = typeof json === "string" ? JSON.parse(json) : json;
  if (!Array.isArray(data.mouthCues)) throw new Error("Rhubarb output has no mouthCues");
  const cues = data.mouthCues.map((c, i) => {
    const t = Number(c.start);
    if (!Number.isFinite(t) || t < 0) throw new Error(`Rhubarb cue ${i} has a bad start time`);
    if (!isMouthShape(c.value)) throw new Error(`Rhubarb cue ${i} has an unknown shape`);
    return { t: Math.round(t * 1000) / 1000, shape: c.value };
  });
  if (!cues.length) throw new Error("Rhubarb produced no mouth cues");
  cues.sort((a, b) => a.t - b.t);
  if (cues[0].t > 0) cues.unshift({ t: 0, shape: "X" });
  return cues;
}
