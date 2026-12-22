import { CORRECT_SCORE, isScoredSymbol, scoreBattleMap, type BattleMapScore, type MatchFault } from "./battle-map-scoring";
import { isLineSymbol, isNoteSymbol, moveSymbol, SYMBOL_LABELS, type BattleFaction, type BattleMap, type BattleSymbol } from "./battle-map.types";

/** The result map draws each match status as its own "side", so the canvas colours it. None of them is red or blue, the usual colours of the two sides. */
export const COMPARE_FACTIONS: BattleFaction[] = [
  { id: "cmp-correct", name: "Đúng", color: "#2E7D32" },
  { id: "cmp-partial", name: "Gần đúng", color: "#C98A00" },
  { id: "cmp-step", name: "Sai giai đoạn", color: "#00ACC1" },
  { id: "cmp-missed", name: "Thiếu", color: "#8E24AA" },
  { id: "cmp-extra", name: "Thừa / sai", color: "#6B7280" },
  { id: "cmp-answer", name: "Đáp án", color: "#9CA3AF" },
];

export const ANSWER_PREFIX = "ans:";
export const ATTEMPT_PREFIX = "you:";

/**
 * Blank sheet for the learner: the admin's background and sides, no symbols. With `story`, the admin's phases
 * (title + narration) are kept, so the challenge walks the learner through the battle one step at a time.
 */
export function toPracticeMap(answer: BattleMap, { story = false }: { story?: boolean } = {}): BattleMap {
  return {
    version: 1,
    mode: "custom",
    imageUrl: answer.imageUrl,
    imageSource: answer.imageSource,
    factions: answer.factions,
    symbols: [],
    ...(story && answer.phases?.length && { phases: answer.phases.map(p => ({ ...p })) }),
  };
}

/**
 * The graded symbols handed to the learner in "Thử thách trí nhớ": type, side, shape, size and step are given, only
 * the place has to be remembered. Sorted by side then type, so the order says nothing about the place. Notes are
 * cleared: an author's note can name the spot.
 */
export function practicePieces(answer: BattleMap): BattleSymbol[] {
  const side = (s: BattleSymbol) => answer.factions.findIndex(f => f.id === s.factionId);
  return answer.symbols.filter(isScoredSymbol).map(s => ({ ...s, label: "" }))
    .sort((a, b) => side(a) - side(b) || a.type.localeCompare(b.type) || a.id.localeCompare(b.id));
}

/** Rebuilds a stored drawing from the pieces, keeping only where each one was put (the original map may have changed since). */
export function restorePieces(pieces: BattleSymbol[], stored: BattleSymbol[]): BattleSymbol[] {
  return stored.flatMap(s => {
    const piece = pieces.find(p => p.id === s.id);
    return piece ? [moveSymbol(piece, s.x, s.y)] : [];
  });
}

/**
 * The attempt with the learner's own steps named after the original's, so the two can be compared. Steps are paired
 * by what was drawn in them, keeping their order: a step left out or added does not push the later ones out of place.
 * `aspect` is the image width / height.
 */
export function alignSteps(answer: BattleMap, attempt: BattleMap, aspect = 1): BattleMap {
  const original = (answer.phases ?? []).map(phase => phase.id);
  const own = (attempt.phases ?? []).map(phase => phase.id);
  if (!original.length || !own.length) return attempt;

  // How much of each own step was drawn like each original step, ignoring steps altogether.
  const answerStep = new Map(answer.symbols.map(s => [s.id, original.indexOf(s.phaseId ?? "")]));
  const ownStep = new Map(attempt.symbols.map(s => [s.id, own.indexOf(s.phaseId ?? "")]));
  const alike = own.map(() => original.map(() => 0));
  for (const m of scoreBattleMap({ ...answer, phases: undefined }, attempt, aspect).matches) {
    const o = ownStep.get(m.attemptId) ?? -1, a = answerStep.get(m.answerId) ?? -1;
    if (o >= 0 && a >= 0) alike[o][a] += m.score;
  }

  // best[o][a]: the most alike pairing of own steps from o on with original steps from a on, order kept.
  const best = Array.from({ length: own.length + 1 }, () => new Array<number>(original.length + 1).fill(0));
  for (let o = own.length - 1; o >= 0; o--)
    for (let a = original.length - 1; a >= 0; a--)
      best[o][a] = Math.max(best[o + 1][a], best[o][a + 1], alike[o][a] + best[o + 1][a + 1]);
  const pairOf = new Map<string, string>();
  for (let o = 0, a = 0; o < own.length && a < original.length;) {
    if (alike[o][a] > 0 && best[o][a] === alike[o][a] + best[o + 1][a + 1]) pairOf.set(own[o++], original[a++]);
    else if (best[o][a] === best[o + 1][a]) o++;
    else a++;
  }
  return { ...attempt, symbols: attempt.symbols.map(s => ({ ...s, phaseId: s.phaseId && pairOf.get(s.phaseId) })) };
}

/**
 * Points of both levels: every original symbol is worth the same share, earned only when it is in its place. Near,
 * misplaced, missing and extra ones are only reported. With `steps` (hard level), a symbol that is right except for
 * its step of the battle earns half its share; on the easy level steps are given, so they are never a mistake.
 */
export function scorePlacement(score: BattleMapScore, { steps = false }: { steps?: boolean } = {}): BattleMapScore {
  // The match score of a wrong step is already halved: double it to see whether everything else is right.
  const matches = score.matches.map(m => ({ ...m, wrongStep: steps && m.wrongStep && m.score * 2 >= CORRECT_SCORE ? true : undefined }));
  const correct = matches.filter(m => m.score >= CORRECT_SCORE).length;
  const wrongStep = matches.filter(m => m.wrongStep).length;
  return {
    ...score,
    matches,
    percent: score.answerCount ? Math.round((1000 * (correct + wrongStep / 2)) / score.answerCount) / 10 : 0,
  };
}

/** Background layer key in {@link practiceStepTargets}. */
export const BACKGROUND_STEP = "";

/**
 * Graded symbols the learner should draw in each step: keyed by phase id, symbols outside any known phase
 * (the "always shown" layer: forts, camps…) under {@link BACKGROUND_STEP}. Steps with nothing to draw are left out.
 */
export function practiceStepTargets(answer: BattleMap): Record<string, number> {
  const known = new Set((answer.phases ?? []).map(p => p.id));
  const targets: Record<string, number> = {};
  for (const s of answer.symbols.filter(isScoredSymbol)) {
    const key = s.phaseId && known.has(s.phaseId) ? s.phaseId : BACKGROUND_STEP;
    targets[key] = (targets[key] ?? 0) + 1;
  }
  return targets;
}

/** A few graded symbols for the intro animation, routes first and about half units when the map has both. */
export function pickPreviewSymbols(map: BattleMap, limit = 6): BattleSymbol[] {
  const scored = map.symbols.filter(isScoredSymbol);
  const allLines = scored.filter(s => isLineSymbol(s.type));
  const allUnits = scored.filter(s => !isLineSymbol(s.type));
  const lines = allLines.slice(0, limit - Math.min(allUnits.length, Math.floor(limit / 2)));
  return [...lines, ...allUnits.slice(0, limit - lines.length)];
}

/** "Gần đúng: sai phe (đáp án là Quân Pháp), lệch vị trí" for a near miss against `target`, the answer symbol. */
export function partialReason(faults: MatchFault[], target: BattleSymbol, factions: BattleFaction[]): string {
  const side = factions.find(f => f.id === target.factionId)?.name;
  const text: Record<MatchFault, string> = {
    side: side ? `sai phe (đáp án là ${side})` : "sai phe",
    type: `khác loại (đáp án là ${SYMBOL_LABELS[target.type].toLowerCase()})`,
    step: "sai giai đoạn",
    place: "lệch vị trí",
  };
  const order: MatchFault[] = ["side", "type", "step", "place"];
  const parts = order.filter(f => faults.includes(f)).map(f => text[f]);
  return parts.length ? `Gần đúng: ${parts.join(", ")}` : "Gần đúng";
}

/**
 * One map showing the result: the learner's symbols coloured by status (correct, partial, wrong step, extra), the answer
 * symbols they missed in purple, and the rest of the answer (matched symbols, text, steps) faded as context.
 * The learner's own text and step numbers are not graded, so they are left out. Legend notes are cleared, so
 * the legend reads "type (status)" instead of repeating the admin's notes; a near miss gets its reason instead.
 */
export function buildCompareMap(answer: BattleMap, attempt: BattleMap, score: BattleMapScore): BattleMap {
  const matchOf = new Map(score.matches.map(m => [m.attemptId, m]));
  const missed = new Set(score.missedIds);
  const withoutNote = (s: BattleSymbol) => (isNoteSymbol(s.type) ? { ...s, label: "" } : s);
  return {
    version: 1,
    mode: "custom",
    imageUrl: answer.imageUrl,
    imageSource: answer.imageSource,
    factions: COMPARE_FACTIONS,
    symbols: [
      ...answer.symbols.map(s => ({
        ...withoutNote(s),
        id: ANSWER_PREFIX + s.id,
        factionId: missed.has(s.id) ? "cmp-missed" : "cmp-answer",
        phaseId: undefined,
      })),
      ...attempt.symbols.filter(isScoredSymbol).map(s => {
        const match = matchOf.get(s.id);
        const status = !match ? "cmp-extra" : match.wrongStep ? "cmp-step" : match.score >= CORRECT_SCORE ? "cmp-correct" : "cmp-partial";
        const target = match && answer.symbols.find(a => a.id === match.answerId);
        return {
          ...withoutNote(s),
          // A near miss says what was off (hover and legend), else "Gần đúng" alone cannot tell a wrong side from a wrong spot.
          ...(status === "cmp-partial" && match && target && { label: partialReason(match.faults ?? [], target, answer.factions) }),
          id: ATTEMPT_PREFIX + s.id,
          factionId: status,
          phaseId: undefined,
        };
      }),
    ],
  };
}
