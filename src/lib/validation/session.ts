import { isStage, type Stage } from "@/config/stages";
import type { Parsed } from "./common";
import { readString } from "./common";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SessionSetupInput = {
  childId: string;
  soundId: string;
  stage: Stage;
  itemIds: string[];
};
export type SessionSetupField = "childId" | "soundId" | "stage" | "itemIds";

export function parseSessionSetup(form: FormData): Parsed<SessionSetupInput, SessionSetupField> {
  const childId = readString(form, "childId");
  const soundId = readString(form, "soundId");
  const stageNum = Number(readString(form, "stage"));
  const itemIds = [
    ...new Set(form.getAll("itemIds").filter((v): v is string => typeof v === "string")),
  ];

  const errors: Partial<Record<SessionSetupField, string>> = {};
  if (!UUID_RE.test(childId)) errors.childId = "Choose a child.";
  if (!UUID_RE.test(soundId)) errors.soundId = "Choose a target sound.";
  if (!isStage(stageNum)) errors.stage = "Choose a starting stage.";
  if (!itemIds.length) errors.itemIds = "Choose at least one item.";
  else if (!itemIds.every((id) => UUID_RE.test(id))) errors.itemIds = "Choose items from the list.";

  if (Object.keys(errors).length || !isStage(stageNum)) return { ok: false, errors };
  return { ok: true, data: { childId, soundId, stage: stageNum, itemIds } };
}
