/**
 * Mascot clip pipeline (PRD F4).
 *
 *   npm run clips:build -- [--dry-run] [--sound p] [--item <uuid>]... [--include-placeholders] [--limit N]
 *
 * For each content item that needs a clip (none yet, or the last one was
 * rejected): builds SSML with an IPA phoneme tag, calls the TTS, runs Rhubarb
 * Lip Sync on the audio for the mouth track, uploads the audio to the
 * mascot-clips bucket and links a NEW, UNAPPROVED clip to the item. The item
 * cannot be used in a session until a content reviewer approves the clip.
 *
 * Needs (from .env.local): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * TTS_PROVIDER=azure, TTS_KEY, TTS_REGION, optional TTS_VOICE, and Rhubarb Lip
 * Sync on PATH or at RHUBARB_PATH. --dry-run needs only the Supabase settings
 * and prints the SSML without calling anything else.
 */
import { createClient } from "@supabase/supabase-js";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, promisify } from "node:util";
import { CLIP_BUCKET } from "../src/lib/content-shared";
import { azureSynthesize, readTtsConfig } from "../src/lib/clips/azure-tts";
import {
  clipState,
  runPipeline,
  selectItems,
  type PipelineDeps,
  type PipelineItem,
} from "../src/lib/clips/pipeline";
import { parseRhubarb, rhubarbArgs } from "../src/lib/clips/rhubarb";
import { DEFAULT_VOICE, buildSsml } from "../src/lib/clips/ssml";

const run = promisify(execFile);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const { values: args } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    sound: { type: "string" },
    item: { type: "string", multiple: true },
    "include-placeholders": { type: "boolean", default: false },
    limit: { type: "string" },
    help: { type: "boolean", default: false },
  },
});
if (args.help) {
  console.log(
    "npm run clips:build -- [--dry-run] [--sound p] [--item <uuid>]... [--include-placeholders] [--limit N]",
  );
  process.exit(0);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !serviceKey) {
  fail("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.");
}
// Service role: the pipeline links clips to items, which signed-in SLPs cannot do.
const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });

type Row = {
  id: string;
  text: string;
  ipa: string | null;
  stage: number;
  active: boolean;
  sound: { ipa: string; tongue_view_key: string };
  clip: {
    id: string;
    audio_path: string;
    slp_approved: boolean;
    clip_review: { decision: "approved" | "rejected"; reviewed_at: string }[];
  } | null;
};

const { data, error } = await supabase
  .from("content_item")
  .select(
    "id, text, ipa, stage, active, sound:target_sound(ipa, tongue_view_key), clip:mascot_clip(id, audio_path, slp_approved, clip_review(decision, reviewed_at))",
  )
  .order("target_sound_id")
  .order("stage")
  .order("sort_order");
if (error) fail(`Could not load content items: ${error.message}`);

const all: PipelineItem[] = (data as unknown as Row[])
  .filter((r) => !args.sound || r.sound.ipa === args.sound)
  .map((r) => ({
    id: r.id,
    text: r.text,
    ipa: r.ipa,
    stage: r.stage,
    active: r.active,
    sound: { ipa: r.sound.ipa, tongueViewKey: r.sound.tongue_view_key },
    clip: r.clip
      ? {
          id: r.clip.id,
          audioPath: r.clip.audio_path,
          approved: r.clip.slp_approved,
          reviews: r.clip.clip_review.map((v) => ({
            decision: v.decision,
            reviewedAt: v.reviewed_at,
          })),
        }
      : null,
  }));

const limit = args.limit ? Number.parseInt(args.limit, 10) : undefined;
const items = selectItems(all, {
  itemIds: args.item,
  includePlaceholders: args["include-placeholders"],
  limit: Number.isFinite(limit) ? limit : undefined,
});

const tts = readTtsConfig();
const voice = { ...DEFAULT_VOICE, ...(tts?.voice ? { name: tts.voice } : {}) };

console.log(`${items.length} of ${all.length} items need a clip.`);
if (!items.length) process.exit(0);

if (args["dry-run"]) {
  for (const item of items) {
    const ssml = buildSsml(
      { text: item.text, ipa: item.ipa, stage: item.stage, soundIpa: item.sound.ipa },
      voice,
    );
    console.log(
      `\n/${item.sound.ipa}/ stage ${item.stage} ${JSON.stringify(item.text)} [${clipState(item)}]\n${ssml}`,
    );
  }
  process.exit(0);
}

if (!tts) fail("Set TTS_PROVIDER=azure, TTS_KEY and TTS_REGION in .env.local (or use --dry-run).");
const rhubarb = process.env.RHUBARB_PATH?.trim() || "rhubarb";
try {
  await run(rhubarb, ["--version"]);
} catch {
  fail(`Rhubarb Lip Sync not found at "${rhubarb}". Install it and set RHUBARB_PATH.`);
}

const work = await mkdtemp(join(tmpdir(), "clips-"));

const deps: PipelineDeps = {
  synthesize: (ssml) => azureSynthesize(ssml, tts),
  async lipSync(wav, dialog) {
    const id = randomUUID();
    const wavPath = join(work, `${id}.wav`);
    const dialogPath = join(work, `${id}.txt`);
    const outPath = join(work, `${id}.json`);
    await writeFile(wavPath, wav);
    await writeFile(dialogPath, dialog, "utf8");
    await run(rhubarb, [...rhubarbArgs(wavPath, dialogPath), "--output", outPath], {
      timeout: 120_000,
    });
    return parseRhubarb(await readFile(outPath, "utf8"));
  },
  async upload(path, wav) {
    const { error } = await supabase.storage
      .from(CLIP_BUCKET)
      .upload(path, wav, { contentType: "audio/wav", upsert: false });
    if (error) throw new Error(error.message);
  },
  async removeUpload(path) {
    await supabase.storage.from(CLIP_BUCKET).remove([path]);
  },
  async attach(c) {
    const { error } = await supabase.rpc("attach_new_clip", {
      p_item_id: c.itemId,
      p_clip_id: c.clipId,
      p_ssml: c.ssml,
      p_audio_path: c.audioPath,
      p_mouth_track: c.mouthTrack,
      p_tongue_view_key: c.tongueViewKey,
    });
    if (error) throw new Error(error.message);
  },
  newId: randomUUID,
  log: (line) => console.log(line),
};

try {
  const results = await runPipeline(items, deps, voice);
  const failed = results.filter((r) => !r.ok).length;
  console.log(
    `\nDone: ${results.length - failed} clips waiting for review, ${failed} failed. ` +
      "A content reviewer approves them at /slp/library/review.",
  );
  process.exitCode = failed ? 1 : 0;
} finally {
  await rm(work, { recursive: true, force: true });
}
