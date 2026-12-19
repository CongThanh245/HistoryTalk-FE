import { describe, expect, test } from "bun:test";
import { answersOpenAt } from "./answers-open-at";
import { isPersonName } from "@/lib/utils/content-validation";
import { isSymbolInYear } from "@/components/historical-map/battle-map.types";
import { canAskForBoost } from "./school-pool";

test("answers stay closed until the deadline", () => {
  const now = Date.parse("2026-12-19T10:00:00Z");
  expect(answersOpenAt("2026-12-20T10:00:00Z", now)?.toISOString()).toBe("2026-12-20T10:00:00.000Z");
  expect(answersOpenAt("2026-12-19T09:59:00Z", now)).toBeNull();
  expect(answersOpenAt(null, now)).toBeNull();
});

describe("person names", () => {
  for (const ok of ["Nguyễn Thị Minh Khai", "H'Hen Niê", "Y Ban", "Đỗ Thị Hà", "Nguyễn Thị Hà".normalize("NFD")])
    test(`accepts ${ok}`, () => expect(isPersonName(ok)).toBe(true));
  for (const bad of ["123 @@@", "Nguyễn Văn 1", "@An", ""]) test(`rejects "${bad}"`, () => expect(isPersonName(bad)).toBe(false));
});

test("modern forces are not offered for ancient battles", () => {
  expect(isSymbolInYear("airforce", 938)).toBe(false);
  expect(isSymbolInYear("artillery", -208)).toBe(false);
  expect(isSymbolInYear("artillery", 1789)).toBe(true);
  expect(isSymbolInYear("armor", 1954)).toBe(true);
  expect(isSymbolInYear("cavalry", 938)).toBe(true);
  expect(isSymbolInYear("airforce")).toBe(true);
});

test("more tokens can be asked for from 80% used, or when the school pool is empty", () => {
  const q = { quota: 5000, baseQuota: 5000, bonus: 0 };
  expect(canAskForBoost({ ...q, used: 0, remaining: 5000 })).toBe(false);
  expect(canAskForBoost({ ...q, used: 4000, remaining: 1000 })).toBe(true);
  expect(canAskForBoost({ ...q, used: 10, remaining: 0 })).toBe(true);
});
