import { describe, expect, test } from "bun:test";
import type { BattleMap, BattleSymbol, BattleSymbolType } from "./battle-map.types";
import { scoreBattleMap } from "./battle-map-scoring";
import { alignSteps, BACKGROUND_STEP, buildCompareMap, COMPARE_FACTIONS, pickPreviewSymbols, practicePieces, practiceStepTargets, restorePieces, scorePlacement, toPracticeMap } from "./battle-map-practice";

const map = (symbols: BattleSymbol[], extra: Partial<BattleMap> = {}): BattleMap => ({
  version: 1, mode: "custom", imageUrl: "x.png", imageSource: "Nguồn",
  factions: [{ id: "a", name: "A", color: "#B8321F" }, { id: "b", name: "B", color: "#1F4E8C" }],
  symbols, ...extra,
});
const pt = (id: string, type: BattleSymbolType, x: number, y: number, factionId = "a"): BattleSymbol =>
  ({ id, type, factionId, label: "", x, y, size: 7, rotation: 0 });
const factionOf = (m: BattleMap, id: string) => m.symbols.find(s => s.id === id)?.factionId;

describe("toPracticeMap", () => {
  test("toPracticeMap_keepsBackgroundAndFactions_clearsSymbols", () => {
    const answer = map([pt("a1", "infantry", 50, 50, "a")], { phases: [{ id: "p", title: "P", narration: "", camera: "auto" }] });
    const sheet = toPracticeMap(answer);
    expect(sheet.imageUrl).toBe(answer.imageUrl);
    expect(sheet.imageSource).toBe(answer.imageSource);
    expect(sheet.factions).toEqual(answer.factions);
    expect(sheet.symbols).toEqual([]);
    expect(sheet.phases).toBeUndefined();
    expect(sheet.mode).toBe("custom");
  });

  test("toPracticeMap_story_keepsPhasesNarration", () => {
    const phases = [{ id: "p", title: "P", narration: "Năm 1288 quân Nguyên tiến vào sông.", camera: "auto" as const }];
    const sheet = toPracticeMap(map([pt("a1", "infantry", 50, 50)], { phases }), { story: true });
    expect(sheet.symbols).toEqual([]);
    expect(sheet.phases).toEqual(phases);
  });
});

describe("practiceStepTargets", () => {
  test("practiceStepTargets_countsScoredSymbolsPerPhase_unknownPhaseIsBackground", () => {
    const phases = [{ id: "p1", title: "1", narration: "", camera: "auto" as const }, { id: "p2", title: "2", narration: "", camera: "auto" as const }];
    const answer = map([
      pt("f", "fort", 10, 10),
      { ...pt("x", "camp", 20, 20), phaseId: "gone" },
      { ...pt("a", "arrow", 30, 30), phaseId: "p1" },
      { ...pt("b", "infantry", 40, 40), phaseId: "p1" },
      { ...pt("t", "label", 40, 40), phaseId: "p2" },
    ], { phases });
    expect(practiceStepTargets(answer)).toEqual({ [BACKGROUND_STEP]: 2, p1: 2 });
  });
});

describe("pickPreviewSymbols", () => {
  const ids = (m: BattleMap) => pickPreviewSymbols(m, 6).map(s => s.id);
  const lines = (n: number) => Array.from({ length: n }, (_, i) => pt(`l${i}`, "arrow", 10, 10));
  const units = (n: number) => Array.from({ length: n }, (_, i) => pt(`u${i}`, "infantry", 20, 20));

  test("pickPreviewSymbols_mixesRoutesAndUnits", () => {
    expect(ids(map([...units(5), ...lines(5)]))).toEqual(["l0", "l1", "l2", "u0", "u1", "u2"]);
  });
  test("pickPreviewSymbols_fillsWithRoutesWhenFewUnits", () => {
    expect(ids(map([...units(1), ...lines(8)]))).toEqual(["l0", "l1", "l2", "l3", "l4", "u0"]);
  });
  test("pickPreviewSymbols_fillsWithUnitsWhenFewRoutes", () => {
    expect(ids(map([...units(8), ...lines(1)]))).toEqual(["l0", "u0", "u1", "u2", "u3", "u4"]);
  });
  test("pickPreviewSymbols_skipsNotes", () => {
    expect(ids(map([pt("t", "label", 1, 1), pt("n", "step", 2, 2), ...units(1)]))).toEqual(["u0"]);
  });
});

describe("buildCompareMap", () => {
  const answer = map([pt("A1", "infantry", 50, 50), pt("A2", "fort", 20, 20)]);

  test("buildCompareMap_coloursByStatus", () => {
    const attempt = map([pt("U1", "infantry", 60, 50), pt("U2", "cavalry", 80, 80)]);
    const result = buildCompareMap(answer, attempt, scoreBattleMap(answer, attempt));
    expect(factionOf(result, "you:U1")).toBe("cmp-partial");
    expect(factionOf(result, "you:U2")).toBe("cmp-extra");
    expect(factionOf(result, "ans:A2")).toBe("cmp-missed");
    expect(factionOf(result, "ans:A1")).toBe("cmp-answer");
    expect(result.factions).toEqual(COMPARE_FACTIONS);
    expect(result.phases).toBeUndefined();
  });

  test("buildCompareMap_exactMatchIsCorrect", () => {
    const attempt = map([pt("U1", "infantry", 50, 50)]);
    const result = buildCompareMap(answer, attempt, scoreBattleMap(answer, attempt));
    expect(factionOf(result, "you:U1")).toBe("cmp-correct");
  });

  test("buildCompareMap_keepsLabelsAsAnswerContext", () => {
    const withLabel = map([...answer.symbols, { ...pt("L", "label", 10, 10), label: "Sông Như Nguyệt" }]);
    const attempt = map([pt("U1", "infantry", 50, 50)]);
    const result = buildCompareMap(withLabel, attempt, scoreBattleMap(withLabel, attempt));
    expect(factionOf(result, "ans:L")).toBe("cmp-answer");
  });

  test("buildCompareMap_dropsLearnerTextAndSteps", () => {
    const attempt = map([pt("U1", "infantry", 50, 50), pt("T", "label", 5, 5), pt("S", "step", 6, 6)]);
    const result = buildCompareMap(answer, attempt, scoreBattleMap(answer, attempt));
    expect(result.symbols.some(s => s.id === "you:T" || s.id === "you:S")).toBe(false);
  });

  test("buildCompareMap_dropsPhases", () => {
    const phased = map([{ ...pt("A1", "infantry", 50, 50), phaseId: "p" }], { phases: [{ id: "p", title: "P", narration: "", camera: "auto" }] });
    const attempt = map([pt("U1", "infantry", 50, 50)]);
    const result = buildCompareMap(phased, attempt, scoreBattleMap(phased, attempt));
    expect(result.symbols.every(s => s.phaseId === undefined)).toBe(true);
  });
});

test("buildCompareMap_clearsLegendNotesButKeepsMapText", () => {
  const answer = map([{ ...pt("A1", "infantry", 50, 50), label: "Quân Tống" }, { ...pt("L", "label", 10, 10), label: "Sông Cầu" }]);
  const attempt = map([{ ...pt("U1", "infantry", 50, 50), label: "Quân ta" }]);
  const result = buildCompareMap(answer, attempt, scoreBattleMap(answer, attempt));
  expect(result.symbols.find(s => s.id === "ans:A1")?.label).toBe("");
  expect(result.symbols.find(s => s.id === "you:U1")?.label).toBe("");
  expect(result.symbols.find(s => s.id === "ans:L")?.label).toBe("Sông Cầu");
});

test("buildCompareMap_nearMissSaysWhy", () => {
  // A fort right on the spot but drawn for the wrong side is "Gần đúng": the result has to say it is the side.
  const answer = map([pt("A1", "fort", 37, 42.8, "b"), pt("A2", "infantry", 50, 50)]);
  const attempt = map([pt("U1", "fort", 37, 42.8, "a"), pt("U2", "cavalry", 60, 50)]);
  const result = buildCompareMap(answer, attempt, scoreBattleMap(answer, attempt));
  expect(factionOf(result, "you:U1")).toBe("cmp-partial");
  expect(result.symbols.find(s => s.id === "you:U1")?.label).toBe("Gần đúng: sai phe (đáp án là B)");
  expect(result.symbols.find(s => s.id === "you:U2")?.label).toBe("Gần đúng: khác loại (đáp án là bộ binh), lệch vị trí");
});

test("compareFactions_validColours", () => {
  for (const f of COMPARE_FACTIONS) expect(f.color).toMatch(/^#[0-9a-f]{6}$/i);
});

describe("given pieces", () => {
  const answer = map([
    { ...pt("b1", "infantry", 80, 20, "b"), label: "Ở bờ bắc" }, pt("t", "label", 5, 5),
    { ...pt("a1", "arrow", 20, 20), points: [{ x: 10, y: 10 }, { x: 30, y: 30 }] }, pt("a2", "fort", 50, 70),
  ]);

  test("practicePieces_gradedOnly_sortedBySide_withoutNotes", () => {
    const pieces = practicePieces(answer);
    expect(pieces.map(p => p.id)).toEqual(["a1", "a2", "b1"]);
    expect(pieces.every(p => p.label === "")).toBe(true);
  });

  test("restorePieces_keepsPlaceOnly_dropsUnknown", () => {
    const pieces = practicePieces(answer);
    const restored = restorePieces(pieces, [{ ...pt("a1", "retreat", 40, 40, "b") }, pt("old", "fort", 1, 1)]);
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ id: "a1", type: "arrow", factionId: "a", x: 40, y: 40, points: [{ x: 30, y: 30 }, { x: 50, y: 50 }] });
  });

  test("scorePlacement_eachSymbolIsAnEqualShare", () => {
    const pieces = practicePieces(answer);
    const percent = (symbols: BattleSymbol[]) => scorePlacement(scoreBattleMap(answer, map(symbols))).percent;
    expect(percent(pieces)).toBe(100);
    expect(percent(pieces.slice(0, 1))).toBe(33.3);
    expect(percent([])).toBe(0);
    expect(percent(pieces.map(p => p.id === "a2" ? { ...p, x: 5, y: 5 } : p))).toBe(66.7);
  });
});

describe("easy level", () => {
  test("scorePlacement_onlyCorrectSymbolsEarnPoints", () => {
    const answer = map([pt("a1", "infantry", 20, 20), pt("a2", "cavalry", 60, 60)]);
    // a1 is in place, a2 is near (10% off).
    const score = scorePlacement(scoreBattleMap(answer, map([pt("a1", "infantry", 21, 20), pt("a2", "cavalry", 70, 60)])));
    expect(score.matches).toHaveLength(2);
    expect(score.percent).toBe(50);
  });
});

describe("hard level steps", () => {
  const phase = (id: string, title = id) => ({ id, title, narration: "Lời kể", camera: "auto" as const });
  const answer = map([{ ...pt("a1", "infantry", 20, 20), phaseId: "p1" }, { ...pt("a2", "infantry", 70, 70), phaseId: "p2" }, pt("a3", "fort", 50, 20)],
    { phases: [phase("p1"), phase("p2")] });
  const grade = (attempt: BattleMap) => scorePlacement(scoreBattleMap(answer, alignSteps(answer, attempt)), { steps: true });

  test("wrongStep_halvesThatSymbolOnly_andIsReported", () => {
    const score = grade({ ...answer, symbols: answer.symbols.map(s => s.id === "a2" ? { ...s, phaseId: "p1" } : s) });
    expect(score.matches.map(m => m.score)).toEqual([1, 0.5, 1]);
    expect(score.matches.filter(m => m.wrongStep).map(m => m.answerId)).toEqual(["a2"]);
    expect(score.percent).toBe(83.3);
    expect(factionOf(buildCompareMap(answer, answer, score), "you:a2")).toBe("cmp-step");
  });

  test("nearAndExtraSymbols_earnNothing", () => {
    // a2 is near, one symbol is extra; a1 and a3 are right.
    const attempt = { ...answer, symbols: [...answer.symbols.map(s => s.id === "a2" ? { ...s, x: s.x + 10 } : s), pt("extra", "cavalry", 95, 95)] };
    const score = grade(attempt);
    expect(score.matches).toHaveLength(3);
    expect(score.extraIds).toEqual(["extra"]);
    expect(score.percent).toBe(66.7);
  });

  test("nearAndWrongStep_isOnlyNear", () => {
    const score = grade({ ...answer, symbols: answer.symbols.map(s => s.id === "a2" ? { ...s, x: s.x + 10, phaseId: "p1" } : s) });
    expect(score.matches.some(m => m.wrongStep)).toBe(false);
    expect(score.percent).toBe(66.7);
  });

  /** The learner's own steps: `split` maps each symbol to one of them ("" = always shown). */
  const drawn = (steps: string[], split: Record<string, string>) =>
    ({ ...answer, phases: steps.map(id => phase(id)), symbols: answer.symbols.map(s => ({ ...s, phaseId: split[s.id] || undefined })) });
  const wrong = (attempt: BattleMap) => grade(attempt).matches.filter(m => m.wrongStep).map(m => m.answerId);

  test("ownSteps_sameSplit_fullScore", () => {
    expect(grade(drawn(["x", "y"], { a1: "x", a2: "y" })).percent).toBe(100);
  });

  test("ownSteps_extraOrMissingStep_doesNotShiftTheOthers", () => {
    expect(wrong(drawn(["empty", "x", "y"], { a1: "x", a2: "y" }))).toEqual([]);
    expect(wrong(drawn(["y"], { a2: "y" }))).toEqual(["a1"]);
  });

  test("ownSteps_wrongOrder_orMergedSteps_areReported", () => {
    expect(wrong(drawn(["x", "y"], { a1: "y", a2: "x" }))).toHaveLength(1);
    expect(wrong(drawn(["x"], { a1: "x", a2: "x" }))).toHaveLength(1);
  });

  test("noOwnSteps_everySteppedSymbolIsWrongStep", () => {
    expect(wrong(drawn([], {}))).toEqual(["a1", "a2"]);
  });
});
