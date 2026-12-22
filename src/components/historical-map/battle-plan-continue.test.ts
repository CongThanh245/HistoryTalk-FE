import { describe, expect, test } from "bun:test";
import type { BattlePhase } from "./battle-map.types";
import { AI_NOTES_MAX, AI_SUMMARY_MAX, continuationRequest, notesRoom } from "./battle-plan-continue";

const phase = (title: string, narration = ""): BattlePhase => ({ id: title, title, narration, camera: "auto" });

describe("continuationRequest", () => {
  test("continuationRequest_existingPhases_namesTheLastOneAndListsAll", () => {
    const { notes, storySummary } = continuationRequest(
      [phase("Bố trí", "Lý Thường Kiệt đắp phòng tuyến bờ nam."), phase("Quân Tống vượt sông", "Quách Quỳ cho bắc cầu phao.")],
      "",
    );
    expect(notes).toContain("đã có 2 giai đoạn");
    expect(notes).toContain("«Quân Tống vượt sông»");
    expect(storySummary).toContain("1. Bố trí: Lý Thường Kiệt đắp phòng tuyến bờ nam.");
    expect(storySummary).toContain("2. Quân Tống vượt sông: Quách Quỳ cho bắc cầu phao.");
  });

  test("continuationRequest_authorNotes_keptAfterTheInstruction", () => {
    const { notes } = continuationRequest([phase("Bố trí")], "Nhấn mạnh trận phản công đêm");
    expect(notes.split("\n")[1]).toBe("Nhấn mạnh trận phản công đêm");
  });

  test("continuationRequest_longNotes_cutToTheServiceLimit", () => {
    const phases = [phase("Bố trí")];
    const { notes } = continuationRequest(phases, "x".repeat(800));
    expect(notes.length).toBeLessThanOrEqual(AI_NOTES_MAX);
    expect(notes.endsWith("x".repeat(notesRoom(phases)))).toBe(true);
  });

  test("continuationRequest_manyLongPhases_summaryFitsWithEveryTitle", () => {
    const phases = Array.from({ length: 15 }, (_, i) => phase(`Diễn biến ${i + 1}`, "Quân hai bên giao chiến ác liệt. ".repeat(40)));
    const { storySummary } = continuationRequest(phases, "");
    expect(storySummary.length).toBeLessThanOrEqual(AI_SUMMARY_MAX);
    expect(storySummary).toContain("15. Diễn biến 15");
  });
});
