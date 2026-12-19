/**
 * Cấu hình các thời đại lịch sử Việt Nam.
 * Move từ event.service.ts → đây vì đây là business constant,
 * không phải config riêng của service.
 */

export type EventEra =
  | "all"
  | "ancient"
  | "medieval"
  | "modern"
  | "contemporary";

export type EventEraBackend =
  | "ANCIENT"
  | "MEDIEVAL"
  | "MODERN"
  | "CONTEMPORARY";

export const ERA_CONFIG: Record<
  EventEra,
  { label: string; range: [number, number] }
> = {
  all: { label: "Tất cả", range: [-Infinity, Infinity] },
  ancient: { label: "Cổ đại", range: [-Infinity, 937] },
  medieval: { label: "Trung đại", range: [938, 1857] },
  modern: { label: "Cận đại", range: [1858, 1944] },
  contemporary: { label: "Hiện đại", range: [1945, Infinity] },
} as const;

/** Lấy era từ năm */
export function getEraFromYear(year: number): Exclude<EventEra, "all"> {
  if (year <= 937) return "ancient";
  if (year <= 1857) return "medieval";
  if (year <= 1944) return "modern";
  return "contemporary";
}

/** Map nhãn hiển thị từ backend era string */
export function mapEraLabel(backendEra?: string): string {
  if (!backendEra) return "";
  const key = backendEra.toLowerCase() as EventEra;
  return ERA_CONFIG[key]?.label ?? backendEra;
}

/**
 * The span of each era as Vietnamese history textbooks divide it, shown beside the era where one is picked so the
 * author knows which to choose (938 Bạch Đằng, 1858 the French attack on Đà Nẵng, 1945 independence).
 */
export const ERA_SPAN: Record<EventEraBackend, string> = {
  ANCIENT: "trước 938",
  MEDIEVAL: "938 – 1858",
  MODERN: "1858 – 1945",
  CONTEMPORARY: "1945 – nay",
};

const ERA_YEARS: Record<EventEraBackend, [number, number]> = {
  ANCIENT: [-Infinity, 938],
  MEDIEVAL: [938, 1858],
  MODERN: [1858, 1945],
  CONTEMPORARY: [1945, Infinity],
};

/** Whether a signed year (BC negative) belongs to the era. The years that divide two eras fit both. Unknown eras pass. */
export function isYearInEra(year: number, era: string): boolean {
  const span = ERA_YEARS[era.toUpperCase() as EventEraBackend];
  return !span || (year >= span[0] && year <= span[1]);
}

/** "Trung đại (938 – 1858)" for an era picker; the label alone when the era is unknown. */
export function eraOptionLabel(era: string, label: string): string {
  const span = ERA_SPAN[era.toUpperCase() as EventEraBackend];
  return span ? `${label} (${span})` : label;
}
