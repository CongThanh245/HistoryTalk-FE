import { describe, expect, test } from "bun:test";
import { findDocumentForQuote, locateQuote, splitContentByQuote } from "./quote-match";

const DOC = [
  "## Sự nghiệp",
  "",
  "### Bối cảnh",
  "",
  "Thời bấy giờ nhà Đường ở Trung Quốc cai trị nước Việt.",
  "Ngô Quyền lớn lên làm nha tướng cho Dương Đình Nghệ, được Dương Đình Nghệ gả con gái và giao quyền cai quản Ái châu.",
  "",
  "## Tưởng niệm",
  "",
  "Hiện nay ở làng Đường Lâm có đền và lăng thờ Ngô Quyền.",
  "Tại thành phố Hải Phòng có nhiều di tích gắn liền với Ngô Quyền cùng với chiến thắng năm 938.",
].join("\n");

describe("locateQuote", () => {
  test("exactQuote_ignoresLineBreaksAndCase", () => {
    const range = locateQuote(DOC, "thời bấy giờ nhà Đường ở Trung Quốc cai trị nước Việt. Ngô Quyền lớn lên");
    expect(range?.exact).toBe(true);
  });

  test("chunkWithItsSectionHeadingPrepended_isFoundWithoutTheHeading", () => {
    const quote = "Sự nghiệp ### Bối cảnh Ngô Quyền lớn lên làm nha tướng cho Dương Đình Nghệ, được Dương Đình Nghệ gả con gái";
    const range = locateQuote(DOC, quote);
    expect(range).not.toBeNull();
    expect(DOC.slice(range!.start, range!.end).startsWith("Ngô Quyền lớn lên")).toBe(true);
  });

  test("chunkJoiningSentencesThatAreApart_spansFromTheFirstToTheLastSentence", () => {
    const quote =
      "Thời bấy giờ nhà Đường ở Trung Quốc cai trị nước Việt. Hiện nay ở làng Đường Lâm có đền và lăng thờ Ngô Quyền.";
    const range = locateQuote(DOC, quote);
    expect(range?.exact).toBe(false);
    expect(DOC.slice(range!.start, range!.end)).toContain("## Tưởng niệm");
  });

  test("textNotInTheDocument_isNotFound", () => {
    expect(locateQuote(DOC, "Lý Thường Kiệt đánh tan quân Tống bên bờ sông Như Nguyệt năm 1077.")).toBeNull();
  });
});

describe("findDocumentForQuote", () => {
  test("prefersTheDocumentThatHoldsTheQuoteWordForWord", () => {
    const other = { content: "Tại thành phố Hải Phòng có nhiều di tích gắn liền với Ngô Quyền cùng với chiến thắng năm 938." };
    const quote = "Tưởng niệm Tại thành phố Hải Phòng có nhiều di tích gắn liền với Ngô Quyền cùng với chiến thắng năm 938.";
    const main = { content: DOC };
    expect(findDocumentForQuote(quote, [main, other])).toBe(main);
    expect(findDocumentForQuote("Tại thành phố Hải Phòng có nhiều di tích gắn liền với Ngô Quyền", [main, other])).toBe(main);
  });
});

describe("splitContentByQuote", () => {
  test("highlightsOnlyTheLocatedRange", () => {
    const parts = splitContentByQuote(DOC, "Tưởng niệm Tại thành phố Hải Phòng có nhiều di tích gắn liền với Ngô Quyền");
    expect(parts.filter((p) => p.matched).map((p) => p.text)).toEqual([
      "Tại thành phố Hải Phòng có nhiều di tích gắn liền với Ngô Quyền",
    ]);
    expect(parts.map((p) => p.text).join("")).toBe(DOC);
  });
});
