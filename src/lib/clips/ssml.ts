/**
 * SSML for the mascot model (PRD F4). Pure, shared by the clip pipeline
 * script and its tests. The phoneme tag carries the exact IPA so the TTS
 * says the target sound precisely (e.g. an isolated /p/).
 */

export type ClipVoice = { name: string; lang: string; rate: string };

export const DEFAULT_VOICE: ClipVoice = {
  // A child-like English neural voice; set TTS_VOICE to change it.
  name: "en-US-AnaNeural",
  lang: "en-US",
  // Slower than normal speech, for young children. To confirm with the SLP consultant.
  rate: "-20%",
};

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export type ClipSource = {
  text: string;
  /** The item's own pronunciation, if set. */
  ipa: string | null;
  stage: number;
  /** The target sound's IPA, used for stage 1 items with no pronunciation of their own. */
  soundIpa: string;
};

/** The IPA to put in the phoneme tag, or null to read the text as written. */
export function pronunciationFor(item: ClipSource): string | null {
  const own = item.ipa?.trim();
  if (own) return own;
  return item.stage === 1 ? item.soundIpa : null;
}

export function buildSsml(item: ClipSource, voice: ClipVoice = DEFAULT_VOICE): string {
  const ipa = pronunciationFor(item);
  const text = escapeXml(item.text.trim());
  const body = ipa ? `<phoneme alphabet="ipa" ph="${escapeXml(ipa)}">${text}</phoneme>` : text;
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${escapeXml(voice.lang)}">` +
    `<voice name="${escapeXml(voice.name)}"><prosody rate="${escapeXml(voice.rate)}">${body}</prosody></voice>` +
    `</speak>`
  );
}

/** Plain text of the utterance, given to Rhubarb as dialog to guide recognition. */
export function dialogText(item: ClipSource): string {
  return item.text.trim();
}
