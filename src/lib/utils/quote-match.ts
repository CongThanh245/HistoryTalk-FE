// Đối chiếu một đoạn trích (quote_used) do AI trả về với nội dung tài liệu gốc.
// Do backend chỉ trả text thô (không kèm docId/offset), việc match ở đây là "best effort":
// coi khoảng trắng liền nhau là tương đương để chịu được khác biệt xuống dòng/format,
// không phân biệt hoa/thường. Không đảm bảo khớp nếu AI diễn giải lại câu chữ.
//
// Đoạn trích là một chunk RAG, và bộ chia chunk gắn tiêu đề mục lên đầu chunk ("Sự nghiệp ### Bối cảnh Ngô
// Quyền lớn lên...") trong khi đoạn văn đó nằm sâu bên dưới tiêu đề trong tài liệu. Vì vậy khi không khớp
// nguyên văn thì thử bỏ vài từ đầu, rồi mới tới so theo từng câu.

/** Số từ đầu tối đa có thể là tiêu đề bị ghép vào chunk. */
const MAX_HEADING_WORDS = 15;
/** Phần còn lại sau khi bỏ tiêu đề phải đủ dài để không khớp nhầm. */
const MIN_REMAINING_WORDS = 8;
/** Câu quá ngắn ("Năm 939.") khớp ở quá nhiều chỗ nên không dùng để định vị. */
const MIN_SENTENCE_WORDS = 6;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wordsPattern(words: string[]): RegExp | null {
  if (!words.length) return null;
  try {
    return new RegExp(words.map(escapeRegExp).join("\\s+"), "i");
  } catch {
    return null;
  }
}

/** Trả về RegExp (không có flag "g") để test một đoạn quote có nằm trong text hay không. */
export function buildQuoteMatcher(quote: string): RegExp | null {
  const trimmed = quote.trim();
  return trimmed ? wordsPattern(trimmed.split(/\s+/)) : null;
}

export interface QuoteRange {
  start: number;
  end: number;
  /** false khi chỉ khớp được sau khi bỏ tiêu đề hoặc theo từng câu. */
  exact: boolean;
}

/** Vị trí đoạn quote trong `content`, hoặc null nếu không tìm thấy. */
export function locateQuote(content: string, quote: string): QuoteRange | null {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;

  const exact = wordsPattern(words)?.exec(content);
  if (exact) return { start: exact.index, end: exact.index + exact[0].length, exact: true };

  // Bỏ từ đầu có thể bỏ lố cả một câu thật, nên so với cách khớp theo câu và lấy cách phủ được nhiều hơn
  const candidates = [withoutHeading(content, words), bySentences(content, quote)].filter(
    (r): r is QuoteRange => r !== null,
  );
  if (!candidates.length) return null;
  return candidates.reduce((best, r) => (r.end - r.start > best.end - best.start ? r : best));
}

/** Tiêu đề mục bị ghép vào đầu chunk: bỏ dần từng từ đầu ("Sự", "nghiệp", "###", ...). */
function withoutHeading(content: string, words: string[]): QuoteRange | null {
  for (let skip = 1; skip <= MAX_HEADING_WORDS && words.length - skip >= MIN_REMAINING_WORDS; skip++) {
    const m = wordsPattern(words.slice(skip))?.exec(content);
    if (m) return { start: m.index, end: m.index + m[0].length, exact: false };
  }
  return null;
}

/** Chunk gộp nhiều đoạn không liền nhau: lấy từ câu khớp đầu tiên tới câu khớp cuối cùng. */
function bySentences(content: string, quote: string): QuoteRange | null {
  const sentences = quote
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim().split(/\s+/).filter(Boolean))
    .filter((s) => s.length >= MIN_SENTENCE_WORDS);
  let start = -1;
  let end = -1;
  let found = 0;
  for (const sentence of sentences) {
    const m = wordsPattern(sentence)?.exec(content.slice(Math.max(end, 0)));
    if (!m) continue;
    const at = Math.max(end, 0) + m.index;
    if (start < 0) start = at;
    end = at + m[0].length;
    found++;
  }
  // Một nửa số câu khớp mới đủ tin là đúng tài liệu
  if (found > 0 && found * 2 >= sentences.length) return { start, end, exact: false };
  return null;
}

/** Tài liệu chứa đoạn quote: ưu tiên tài liệu khớp nguyên văn. */
export function findDocumentForQuote<T extends { content: string }>(
  quote: string,
  documents: T[],
): T | null {
  if (!quote.trim()) return null;
  let fallback: T | null = null;
  for (const doc of documents) {
    const range = locateQuote(doc.content, quote);
    if (range?.exact) return doc;
    if (range && !fallback) fallback = doc;
  }
  return fallback;
}

export interface QuoteTextPart {
  text: string;
  matched: boolean;
}

/**
 * Cắt `content` thành các đoạn, đánh dấu đoạn nào trùng với `quote` để hiển thị highlight.
 * Trả về nguyên `content` (không highlight) nếu không tìm thấy hoặc không có quote.
 */
export function splitContentByQuote(content: string, quote?: string): QuoteTextPart[] {
  const range = quote ? locateQuote(content, quote) : null;
  if (!range) return [{ text: content, matched: false }];

  return [
    { text: content.slice(0, range.start), matched: false },
    { text: content.slice(range.start, range.end), matched: true },
    { text: content.slice(range.end), matched: false },
  ].filter((part) => part.text.length > 0);
}
