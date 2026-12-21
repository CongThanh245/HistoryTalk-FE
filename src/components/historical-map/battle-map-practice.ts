import { CORRECT_SCORE, isScoredSymbol, type BattleMapScore } from "./battle-map-scoring";
import { isLineSymbol, isNoteSymbol, moveSymbol, type BattleFaction, type BattleMap, type BattleSymbol } from "./battle-map.types";

/** The result map draws each match status as its own "side", so the canvas colours it. None of them is red or blue, the usual colours of the two sides. */
export const COMPARE_FACTIONS: BattleFaction[] = [
  { id: "cmp-correct", name: "Đúng", color: "#2E7D32" },
  { id: "cmp-partial", name: "Gần đúng", color: "#C98A00" },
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
 * The answer as the hard level grades it: learners split their own drawing into steps, whose ids never match the
 * original's, so steps are left out instead of costing half of every symbol.
 */
export function withoutSteps(answer: BattleMap): BattleMap {
  return { ...answer, phases: undefined };
}

/** Every symbol is worth the same share. Nothing extra can be drawn, so the percent is simply points over symbols. */
export function scorePlacement(score: BattleMapScore): BattleMapScore {
  const sum = score.matches.reduce((total, m) => total + m.score, 0);
  return { ...score, percent: score.answerCount ? Math.round((1000 * sum) / score.answerCount) / 10 : 0 };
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

/**
 * One map showing the result: the learner's symbols coloured by status (correct, partial, extra), the answer
 * symbols they missed in purple, and the rest of the answer (matched symbols, text, steps) faded as context.
 * The learner's own text and step numbers are not graded, so they are left out. Legend notes are cleared, so
 * the legend reads "type (status)" instead of repeating the admin's notes.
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
        return {
          ...withoutNote(s),
          id: ATTEMPT_PREFIX + s.id,
          factionId: !match ? "cmp-extra" : match.score >= CORRECT_SCORE ? "cmp-correct" : "cmp-partial",
          phaseId: undefined,
        };
      }),
    ],
  };
}
