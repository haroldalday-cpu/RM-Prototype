import { describe, expect, it, vi } from "vitest";
import { azureSynthesize, readTtsConfig } from "./azure-tts";
import {
  buildClip,
  clipAudioPath,
  clipState,
  runPipeline,
  selectItems,
  type PipelineDeps,
  type PipelineItem,
} from "./pipeline";
import { parseRhubarb, rhubarbArgs } from "./rhubarb";
import { buildSsml, escapeXml, pronunciationFor } from "./ssml";

const item = (over: Partial<PipelineItem> = {}): PipelineItem => ({
  id: "item-1",
  text: "pa",
  ipa: "pɑ",
  stage: 2,
  active: true,
  sound: { ipa: "p", tongueViewKey: "bilabial-stop" },
  clip: null,
  ...over,
});

describe("SSML", () => {
  it("wraps the text in an IPA phoneme tag inside the voice and a slower prosody", () => {
    expect(buildSsml({ text: "pa", ipa: "pɑ", stage: 2, soundIpa: "p" })).toBe(
      '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">' +
        '<voice name="en-US-AnaNeural"><prosody rate="-20%">' +
        '<phoneme alphabet="ipa" ph="pɑ">pa</phoneme></prosody></voice></speak>',
    );
  });

  it("uses the target sound for a stage 1 item with no IPA of its own", () => {
    expect(pronunciationFor({ text: "g", ipa: null, stage: 1, soundIpa: "ɡ" })).toBe("ɡ");
    expect(buildSsml({ text: "g", ipa: null, stage: 1, soundIpa: "ɡ" })).toContain(
      '<phoneme alphabet="ipa" ph="ɡ">g</phoneme>',
    );
  });

  it("reads words and phrases as text when they have no IPA", () => {
    const ssml = buildSsml({ text: "Pick up the cup.", ipa: null, stage: 4, soundIpa: "p" });
    expect(ssml).not.toContain("<phoneme");
    expect(ssml).toContain(">Pick up the cup.</prosody>");
  });

  it("escapes text and attributes so an item cannot break the SSML", () => {
    expect(escapeXml(`a<b>&"'`)).toBe("a&lt;b&gt;&amp;&quot;&apos;");
    const ssml = buildSsml({ text: "Tom & <Jerry>", ipa: 'x" y', stage: 4, soundIpa: "t" });
    expect(ssml).toContain('ph="x&quot; y">Tom &amp; &lt;Jerry&gt;</phoneme>');
  });

  it("takes the voice name from settings", () => {
    expect(
      buildSsml(
        { text: "pa", ipa: "pɑ", stage: 2, soundIpa: "p" },
        {
          name: "en-PH-RosaNeural",
          lang: "en-PH",
          rate: "-10%",
        },
      ),
    ).toContain('<voice name="en-PH-RosaNeural"><prosody rate="-10%">');
  });
});

describe("Rhubarb", () => {
  it("builds the command line", () => {
    expect(rhubarbArgs("a.wav", "a.txt")).toEqual([
      "--recognizer",
      "phonetic",
      "--exportFormat",
      "json",
      "--extendedShapes",
      "GHX",
      "--dialogFile",
      "a.txt",
      "--machineReadable",
      "a.wav",
    ]);
  });

  it("turns mouth cues into the stored track", () => {
    const json = JSON.stringify({
      metadata: { soundFile: "a.wav", duration: 0.6 },
      mouthCues: [
        { start: 0.08, end: 0.2, value: "A" },
        { start: 0.0, end: 0.08, value: "X" },
        { start: 0.2, end: 0.6, value: "D" },
      ],
    });
    expect(parseRhubarb(json)).toEqual([
      { t: 0, shape: "X" },
      { t: 0.08, shape: "A" },
      { t: 0.2, shape: "D" },
    ]);
  });

  it("starts at rest if the first cue is late, and refuses bad output", () => {
    expect(parseRhubarb({ mouthCues: [{ start: 0.1, value: "B" }] })[0]).toEqual({
      t: 0,
      shape: "X",
    });
    expect(() => parseRhubarb({ mouthCues: [] })).toThrow(/no mouth cues/);
    expect(() => parseRhubarb({ mouthCues: [{ start: 0, value: "Q" }] })).toThrow(/unknown shape/);
    expect(() => parseRhubarb({})).toThrow(/no mouthCues/);
  });
});

describe("which items need a clip", () => {
  const clip = (over: Partial<NonNullable<PipelineItem["clip"]>>) => ({
    id: "c",
    audioPath: "clips/x/c.wav",
    approved: false,
    reviews: [],
    ...over,
  });
  const none = item({ id: "none" });
  const placeholder = item({
    id: "placeholder",
    clip: clip({ audioPath: "placeholder/p.mp3", approved: true }),
  });
  const approved = item({ id: "approved", clip: clip({ approved: true }) });
  const pending = item({ id: "pending", clip: clip({}) });
  const rejected = item({
    id: "rejected",
    clip: clip({
      reviews: [
        { decision: "approved", reviewedAt: "2026-12-01T00:00:00Z" },
        { decision: "rejected", reviewedAt: "2026-12-02T00:00:00Z" },
      ],
    }),
  });
  const all = [none, placeholder, approved, pending, rejected];

  it("knows each clip's state", () => {
    expect(all.map(clipState)).toEqual(["none", "placeholder", "approved", "pending", "rejected"]);
    expect(clipState(item({ clip: clip({ audioPath: "placeholder/demo.wav" }) }))).toBe("pending");
  });

  it("builds for items with no clip or a rejected one; pending clips wait for review", () => {
    expect(selectItems(all).map((i) => i.id)).toEqual(["none", "rejected"]);
    expect(selectItems(all, { includePlaceholders: true }).map((i) => i.id)).toEqual([
      "none",
      "placeholder",
      "rejected",
    ]);
    expect(selectItems(all, { itemIds: ["approved"] }).map((i) => i.id)).toEqual(["approved"]);
    expect(selectItems(all, { limit: 1 })).toHaveLength(1);
  });
});

function fakeDeps(over: Partial<PipelineDeps> = {}) {
  const calls: string[] = [];
  const deps: PipelineDeps = {
    synthesize: vi.fn(async (ssml: string) => {
      calls.push(`tts:${ssml.includes('ph="pɑ"')}`);
      return new Uint8Array([1, 2, 3]);
    }),
    lipSync: vi.fn(async (_wav: Uint8Array, dialog: string) => {
      calls.push(`lipsync:${dialog}`);
      return [
        { t: 0, shape: "X" as const },
        { t: 0.1, shape: "A" as const },
      ];
    }),
    upload: vi.fn(async (path: string) => {
      calls.push(`upload:${path}`);
    }),
    removeUpload: vi.fn(async (path: string) => {
      calls.push(`remove:${path}`);
    }),
    attach: vi.fn(async (c) => {
      calls.push(`attach:${c.clipId}`);
    }),
    newId: () => "clip-1",
    log: () => undefined,
    ...over,
  };
  return { deps, calls };
}

describe("buildClip", () => {
  it("runs TTS, lip sync, upload, then links a new clip with the cutaway of the sound", async () => {
    const { deps, calls } = fakeDeps();
    const r = await buildClip(item(), deps);
    expect(r).toEqual({
      itemId: "item-1",
      ok: true,
      clipId: "clip-1",
      audioPath: "clips/item-1/clip-1.wav",
      cues: 2,
    });
    expect(calls).toEqual([
      "tts:true",
      "lipsync:pa",
      "upload:clips/item-1/clip-1.wav",
      "attach:clip-1",
    ]);
    const attached = vi.mocked(deps.attach).mock.calls[0][0];
    expect(attached).toMatchObject({ itemId: "item-1", tongueViewKey: "bilabial-stop" });
    // Nothing in the pipeline can approve: approval only happens in review_clip().
    expect(Object.keys(attached)).not.toContain("approved");
    expect(clipAudioPath("i", "c")).toBe("clips/i/c.wav");
  });

  it("stops at the failing step, and removes the audio if the clip cannot be saved", async () => {
    const tts = fakeDeps({ synthesize: async () => Promise.reject(new Error("401")) });
    expect(await buildClip(item(), tts.deps)).toMatchObject({ ok: false, step: "tts" });
    expect(tts.calls).toEqual([]);

    const lip = fakeDeps({ lipSync: async () => Promise.reject(new Error("no rhubarb")) });
    expect(await buildClip(item(), lip.deps)).toMatchObject({ ok: false, step: "lipsync" });
    expect(lip.calls.some((c) => c.startsWith("upload"))).toBe(false);

    const save = fakeDeps({ attach: async () => Promise.reject(new Error("db")) });
    expect(await buildClip(item(), save.deps)).toMatchObject({ ok: false, step: "save" });
    expect(save.calls).toContain("remove:clips/item-1/clip-1.wav");
  });

  it("keeps going after one item fails", async () => {
    let n = 0;
    const { deps } = fakeDeps({
      synthesize: async () => {
        n += 1;
        if (n === 1) throw new Error("boom");
        return new Uint8Array([1]);
      },
    });
    const results = await runPipeline([item({ id: "a" }), item({ id: "b" })], deps);
    expect(results.map((r) => r.ok)).toEqual([false, true]);
  });
});

describe("Azure TTS", () => {
  const wav = new Uint8Array(64);
  wav.set(
    [..."RIFF"].map((c) => c.charCodeAt(0)),
    0,
  );
  wav.set(
    [..."WAVE"].map((c) => c.charCodeAt(0)),
    8,
  );

  it("reads its settings", () => {
    expect(readTtsConfig({})).toBeNull();
    expect(readTtsConfig({ TTS_KEY: "k", TTS_REGION: "southeastasia" })).toEqual({
      key: "k",
      region: "southeastasia",
      voice: null,
    });
    expect(readTtsConfig({ TTS_PROVIDER: "other", TTS_KEY: "k", TTS_REGION: "r" })).toBeNull();
  });

  it("posts the SSML and returns WAV bytes", async () => {
    const fetchImpl = vi.fn(async () => new Response(wav, { status: 200 }));
    const out = await azureSynthesize("<speak/>", { key: "k", region: "southeastasia" }, fetchImpl);
    expect(out).toHaveLength(64);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1");
    expect(init.headers).toMatchObject({
      "Ocp-Apim-Subscription-Key": "k",
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
    });
    expect(init.body).toBe("<speak/>");
  });

  it("fails on an error status or non-WAV audio", async () => {
    await expect(
      azureSynthesize(
        "<speak/>",
        { key: "k", region: "r" },
        async () => new Response("bad key", { status: 401 }),
      ),
    ).rejects.toThrow(/Azure TTS 401: bad key/);
    await expect(
      azureSynthesize(
        "<speak/>",
        { key: "k", region: "r" },
        async () => new Response(new Uint8Array(100), { status: 200 }),
      ),
    ).rejects.toThrow(/did not return WAV/);
  });
});
