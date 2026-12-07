import { countsAsCorrect, type RatingCode } from "@/config/rating-scale";

export type TrialLite = { stage: number; rating: RatingCode };

export type StageStats = { trials: number; correct: number; percentCorrect: number | null };

/** Trials and % correct for one stage. The display only: nothing advances automatically. */
export function stageStats(trials: TrialLite[], stage: number): StageStats {
  const atStage = trials.filter((t) => t.stage === stage);
  const correct = atStage.filter((t) => countsAsCorrect(t.rating)).length;
  return {
    trials: atStage.length,
    correct,
    percentCorrect: atStage.length ? Math.round((correct / atStage.length) * 100) : null,
  };
}

/** Per stage practised, in stage order. */
export function statsByStage(trials: TrialLite[]): (StageStats & { stage: number })[] {
  const stages = [...new Set(trials.map((t) => t.stage))].sort((a, b) => a - b);
  return stages.map((stage) => ({ stage, ...stageStats(trials, stage) }));
}

type ItemLike = { id: string; stage: number };

/**
 * Items to practise at a stage: the ones the SLP planned for it, or every
 * usable item at that stage when none were planned (e.g. after advancing).
 */
export function itemsForStage<T extends ItemLike>(
  usable: T[],
  planned: string[],
  stage: number,
): T[] {
  const atStage = usable.filter((i) => i.stage === stage);
  const plannedSet = new Set(planned);
  const chosen = atStage.filter((i) => plannedSet.has(i.id));
  return chosen.length ? chosen : atStage;
}

/** The item after `currentId`, wrapping round. First item if current is not in the list. */
export function nextItemId(items: ItemLike[], currentId: string | null): string | null {
  if (!items.length) return null;
  const i = items.findIndex((it) => it.id === currentId);
  return items[(i + 1) % items.length].id;
}
