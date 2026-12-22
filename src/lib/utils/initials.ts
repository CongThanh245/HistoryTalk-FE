/**
 * The letters an avatar shows when there is no picture, the same everywhere in the app:
 * the first letter of the first and the last word ("Nguyễn Văn An" → "NA", "Quang Trung" → "QT"),
 * one letter for a one-word name, "?" for no name. Underscores and hyphens split words, so
 * usernames such as "hieu_dinh" read as two words.
 */
export function initialsOf(name: string | null | undefined, fallback = "?"): string {
  const words = (name ?? "").normalize("NFC").trim().split(/[\s_-]+/).filter(Boolean);
  if (words.length === 0) return fallback;
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : "";
  return (first + last).toLocaleUpperCase("vi-VN");
}
