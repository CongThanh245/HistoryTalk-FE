import { parseUtcDate } from "@/lib/utils/datetime";

/** When the answers of an assigned test may be shown, or null once the deadline has passed. */
export function answersOpenAt(deadline: string | null | undefined, now = Date.now()): Date | null {
  const date = deadline ? parseUtcDate(deadline) : null;
  return date && date.getTime() > now ? date : null;
}
