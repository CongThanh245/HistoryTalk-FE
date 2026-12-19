import { describe, expect, test } from "bun:test";
import { isPersonName } from "@/lib/utils/content-validation";
import { isSymbolInYear } from "@/components/historical-map/battle-map.types";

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
