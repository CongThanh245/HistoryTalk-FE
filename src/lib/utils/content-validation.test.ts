import { describe, expect, test } from "bun:test";
import { accountProfileError, documentError, normalizeMobile, validateCharacterDraft, validateContextDraft } from "./content-validation";

const context = { name: "Thời Hồng Bàng", description: "Nhà nước đầu tiên của người Việt.", era: "ANCIENT", year: "938", location: "Phú Thọ", imageUrl: "", videoUrl: "" };
const character = {
  name: "Ngô Quyền", title: "Vua", background: "Tiểu sử", personality: "Quyết đoán", image: "", modelUrl: "",
  bornDay: "", bornMonth: "", bornYear: "", isBornBc: false, deathDay: "", deathMonth: "", deathYear: "", isDeathBc: false,
};

describe("validateContextDraft", () => {
  test("bcYearLaterThanCurrentYear_isValid", () => {
    expect(validateContextDraft({ ...context, year: "2879", isBC: true })).toEqual({});
    expect(validateContextDraft({ ...context, year: "2879" }).year).toBeDefined();
  });
  test.each([["ANCIENT", "1500"], ["MEDIEVAL", "40"], ["MODERN", "1954"], ["CONTEMPORARY", "1288"]])("%s with year %s is rejected", (era, year) => {
    expect(validateContextDraft({ ...context, era, year }).year).toContain("thời đại");
  });
  test.each([["ANCIENT", "938"], ["MEDIEVAL", "938"], ["MEDIEVAL", "1858"], ["MODERN", "1858"], ["MODERN", "1945"], ["CONTEMPORARY", "1945"]])("%s accepts its boundary year %s", (era, year) => {
    expect(validateContextDraft({ ...context, era, year }).year).toBeUndefined();
  });
  test.each(["", "0", "-938", "938.5", "5001"])("year %p is rejected", (year) => {
    expect(validateContextDraft({ ...context, year, isBC: true }).year).toBeDefined();
  });
  test("whitespaceOnlyName_isRequired", () => expect(validateContextDraft({ ...context, name: "   " }).name).toBeDefined());
  test("nameLengthBounds", () => {
    expect(validateContextDraft({ ...context, name: "a".repeat(100) }).name).toBeUndefined();
    expect(validateContextDraft({ ...context, name: "a".repeat(101) }).name).toBeDefined();
  });
});

describe("validateCharacterDraft", () => {
  const errors = (patch: Partial<typeof character>) => validateCharacterDraft({ ...character, ...patch });
  test("validCharacter_noErrors", () => expect(errors({})).toEqual({}));
  test("lengthLimits", () => {
    expect(errors({ title: "a".repeat(151) }).title).toBeDefined();
    expect(errors({ personality: "a".repeat(501) }).personality).toBeDefined();
    expect(errors({ name: "a" }).name).toBeDefined();
  });
  test("impossibleDates", () => {
    expect(errors({ bornDay: "31", bornMonth: "4", bornYear: "1900" }).bornDay).toBeDefined();
    expect(errors({ bornDay: "29", bornMonth: "2", bornYear: "2023" }).bornDay).toBeDefined();
    expect(errors({ bornDay: "29", bornMonth: "2", bornYear: "2024" })).toEqual({});
    expect(errors({ bornDay: "5" }).bornMonth).toBeDefined();
  });
  test("deathBeforeBirth", () => {
    expect(errors({ bornYear: "944", deathYear: "898" }).deathYear).toBeDefined();
    expect(errors({ bornYear: "43", isBornBc: true, deathYear: "14" })).toEqual({});
    expect(errors({ bornYear: "1900", bornMonth: "5", deathYear: "1900", deathMonth: "3" }).deathMonth).toBeDefined();
  });
});

describe("account and document rules", () => {
  test("phone", () => {
    expect(normalizeMobile("0901 234.567")).toBe("0901234567");
    expect(accountProfileError({ userName: "lan", phoneNumber: "0901 234 567" })).toBeNull();
    expect(accountProfileError({ userName: "lan", phoneNumber: "" })).toBeNull();
    expect(accountProfileError({ userName: "lan", phoneNumber: "abc" })).toContain("Số điện thoại");
    expect(accountProfileError({ userName: "la" })).toContain("Tên người dùng");
  });
  test("document", () => {
    expect(documentError("ab", "a".repeat(10))).toContain("Tiêu đề");
    expect(documentError("abc", "   ngắn   ")).toContain("Nội dung");
    expect(documentError("abc", "a".repeat(10))).toBeNull();
  });
});
