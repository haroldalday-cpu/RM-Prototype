import {
  isStage,
  positionRule,
  stageHasPicture,
  WORD_POSITIONS,
  type Stage,
  type WordPosition,
} from "@/config/stages";
import { PICTURE_MAX_BYTES, PICTURE_TYPES } from "@/lib/content-shared";
import { compact, type Parsed, readCheckbox, readString } from "./common";

export const ITEM_TEXT_MAX = 120;

export type ItemInput = {
  stage: Stage;
  text: string;
  wordPosition: WordPosition | null;
  active: boolean;
  /** A new picture to upload, or null to keep the current one. */
  picture: File | null;
  removePicture: boolean;
};
export type ItemField = "stage" | "text" | "wordPosition" | "picture";
/** Fields a form echoes back after an error (errors use ItemField). */
export type ItemFormField = ItemField | "active";

export function validatePicture(file: File): string | undefined {
  if (!(file.type in PICTURE_TYPES)) return "Use a PNG, JPEG or WebP picture.";
  if (file.size > PICTURE_MAX_BYTES) return "Use a picture of 2 MB or less.";
  return undefined;
}

export function parseContentItem(form: FormData): Parsed<ItemInput, ItemField> {
  const stageNum = Number(readString(form, "stage"));
  const stage = isStage(stageNum) ? stageNum : null;
  const text = readString(form, "text").replace(/\s+/g, " ");
  const positionRaw = readString(form, "wordPosition");
  const rule = stage ? positionRule(stage) : "none";
  const position = (WORD_POSITIONS as readonly string[]).includes(positionRaw)
    ? (positionRaw as WordPosition)
    : null;

  const fileEntry = form.get("picture");
  const picture =
    fileEntry instanceof File && fileEntry.size > 0 && stage && stageHasPicture(stage)
      ? fileEntry
      : null;

  const errors = compact<ItemField>({
    stage: stage ? undefined : "Choose a stage.",
    text: !text
      ? "Enter the text the mascot will say."
      : text.length > ITEM_TEXT_MAX
        ? `Use at most ${ITEM_TEXT_MAX} characters.`
        : undefined,
    wordPosition:
      rule === "required" && !position
        ? "Choose where the target sound is in the word."
        : positionRaw && !position && rule !== "none"
          ? "Choose initial, medial or final."
          : undefined,
    picture: picture ? validatePicture(picture) : undefined,
  });
  if (Object.keys(errors).length || !stage) return { ok: false, errors };

  return {
    ok: true,
    data: {
      stage,
      text,
      wordPosition: rule === "none" ? null : position,
      active: readCheckbox(form, "active"),
      picture,
      removePicture: !picture && readCheckbox(form, "removePicture"),
    },
  };
}
