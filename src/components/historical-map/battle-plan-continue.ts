import type { BattlePhase } from "./battle-map.types";

/** Limits of the AI service's battle-plan request (BattlePlanOptions.notes, BattlePlanRequest.storySummary). */
export const AI_NOTES_MAX = 500;
export const AI_SUMMARY_MAX = 2000;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`);

/** The "go on from here" instruction put first in the notes, which the AI follows as the author's own words. */
export function continuationInstruction(phases: BattlePhase[]): string {
  const last = clip(oneLine(phases[phases.length - 1]?.title ?? "") || `Giai đoạn ${phases.length}`, 60);
  return (
    `KỂ TIẾP: lược đồ đã có ${phases.length} giai đoạn (liệt kê ở phần tóm tắt), giai đoạn cuối là «${last}». ` +
    "Chỉ lập các giai đoạn diễn ra sau đó, nối tiếp ngay giai đoạn này. Không lập lại bố trí ban đầu hay diễn biến đã có."
  );
}

/** Room left in the notes for the author's own text once the instruction is in. */
export function notesRoom(phases: BattlePhase[]): number {
  return Math.max(0, AI_NOTES_MAX - continuationInstruction(phases).length - 1);
}

/**
 * What to send so a second AI run continues the battle instead of telling it again from the start: the existing
 * phases (titles and narration, shortened evenly to fit) as the summary, and the instruction ahead of the author's
 * notes. The AI's prompt otherwise always opens with the starting positions.
 */
export function continuationRequest(phases: BattlePhase[], authorNotes: string): { notes: string; storySummary: string } {
  const instruction = continuationInstruction(phases);
  const own = authorNotes.trim().slice(0, notesRoom(phases));
  const notes = own ? `${instruction}\n${own}` : instruction;

  const header = "Các giai đoạn đã có trên lược đồ (không lặp lại):";
  const line = (p: BattlePhase, i: number, narrationMax: number) => {
    const title = clip(oneLine(p.title) || `Giai đoạn ${i + 1}`, 60);
    const narration = clip(oneLine(p.narration), narrationMax);
    return narration ? `${i + 1}. ${title}: ${narration}` : `${i + 1}. ${title}`;
  };
  const build = (narrationMax: number) => [header, ...phases.map((p, i) => line(p, i, narrationMax))].join("\n");

  // Longest narration per phase that still fits; titles alone always fit (60 chars × a few dozen phases).
  let narrationMax = 400;
  let summary = build(narrationMax);
  while (summary.length > AI_SUMMARY_MAX && narrationMax > 0) {
    narrationMax = Math.max(0, narrationMax - 20);
    summary = build(narrationMax);
  }
  return { notes, storySummary: summary.slice(0, AI_SUMMARY_MAX) };
}
