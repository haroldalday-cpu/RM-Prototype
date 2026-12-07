/**
 * Azure AI Speech text to speech over REST (PRD section 5: a TTS that accepts
 * SSML phoneme tags). Returns 24 kHz 16-bit mono WAV, which Rhubarb reads
 * directly and browsers play. Used only by the clip pipeline script.
 */

export const AZURE_OUTPUT_FORMAT = "riff-24khz-16bit-mono-pcm";

export type AzureConfig = { key: string; region: string };

export function readTtsConfig(
  env: Record<string, string | undefined> = process.env,
): (AzureConfig & { voice: string | null }) | null {
  const provider = (env.TTS_PROVIDER?.trim() || "azure").toLowerCase();
  const key = env.TTS_KEY?.trim();
  const region = env.TTS_REGION?.trim();
  if (provider !== "azure" || !key || !region) return null;
  return { key, region, voice: env.TTS_VOICE?.trim() || null };
}

export async function azureSynthesize(
  ssml: string,
  config: AzureConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array> {
  const res = await fetchImpl(
    `https://${encodeURIComponent(config.region)}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": config.key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": AZURE_OUTPUT_FORMAT,
        "User-Agent": "articulation-clip-pipeline",
      },
      body: ssml,
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new Error(`Azure TTS ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  // "RIFF....WAVE"
  const isWav =
    bytes.length > 44 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WAVE";
  if (!isWav) throw new Error("Azure TTS did not return WAV audio");
  return bytes;
}
