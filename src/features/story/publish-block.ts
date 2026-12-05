/**
 * Turns the server's "why this story cannot be published" sentence into short, actionable items.
 * The backend joins every problem into one long sentence and calls the context "bối cảnh"; teachers
 * know it as "sự kiện lịch sử" and need to see per character what is wrong and where to fix it.
 */

/** Section of the character editor that fixes the problem (the `section` query of its page). */
export type CharacterSection = "classes" | "context" | "basic";

export type PublishProblem = {
  name: string;
  /** What is wrong, in a few words. */
  reason: string;
  /** What to do about it. */
  fix: string;
  section?: CharacterSection;
};

export type PublishBlock =
  | { kind: "characters"; problems: PublishProblem[] }
  | { kind: "context"; message: string }
  | { kind: "other"; message: string };

const REASONS: { match: RegExp; reason: string; fix: string; section?: CharacterSection }[] = [
  {
    match: /phạm vi lớp hẹp hơn/i,
    reason: "Nhân vật cho ít lớp xem hơn sự kiện, nên một số lớp không thấy nhân vật này",
    fix: "Thêm các lớp đó cho nhân vật, hoặc đổi sang Toàn trường",
    section: "classes",
  },
  { match: /chưa liên kết/i, reason: "Chưa liên kết với sự kiện này", fix: "Liên kết nhân vật với sự kiện", section: "context" },
  { match: /chưa xuất bản/i, reason: "Nhân vật đang là bản nháp", fix: "Xuất bản nhân vật", section: "basic" },
  { match: /đã bị xóa/i, reason: "Nhân vật đã bị xóa", fix: "Khôi phục trong Thùng rác hoặc đổi người nói" },
];

function explain(name: string, raw: string): PublishProblem {
  const known = REASONS.find((r) => r.match.test(raw));
  return known
    ? { name, reason: known.reason, fix: known.fix, section: known.section }
    : { name, reason: raw, fix: "Kiểm tra lại nhân vật này" };
}

export function parsePublishBlock(message: string): PublishBlock {
  if (/xuất bản (bối cảnh|sự kiện lịch sử) trước/i.test(message)) {
    return { kind: "context", message: "Sự kiện lịch sử này chưa xuất bản. Hãy xuất bản sự kiện trước, rồi bật Xuất bản kịch bản." };
  }

  const list = message.match(/không thấy nhân vật\s+(.+?)\.\s*Hãy/i)?.[1];
  if (!list) return { kind: "other", message };

  const problems: PublishProblem[] = [];
  // "Tên (lý do)" items, plus the bare "một nhân vật đã bị xóa" for a character id that no longer exists.
  for (const m of list.matchAll(/\s*(?:,\s*)?([^,(]+?)\s*\(([^)]+)\)|\s*(?:,\s*)?(một nhân vật đã bị xóa)/gi)) {
    if (m[3]) problems.push(explain("Một nhân vật", "đã bị xóa"));
    else problems.push(explain(m[1].trim(), m[2].trim()));
  }
  return problems.length ? { kind: "characters", problems } : { kind: "other", message };
}
