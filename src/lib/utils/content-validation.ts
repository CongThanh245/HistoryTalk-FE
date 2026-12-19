import { ERA_SPAN, isYearInEra } from "@/constants/eras";
import { isValidUrl } from "@/lib/utils/url";

export type ValidationErrors<T extends string> = Partial<Record<T, string>>;

const CURRENT_YEAR = new Date().getFullYear();
/** Oldest year accepted before Christ ("2879 TCN" of the Hồng Bàng era is a normal entry). */
const MAX_BC_YEAR = 5000;

/** Largest value of the backend's Integer columns: anything above fails to save. */
export const MAX_INT = 2_147_483_647;

function isBlank(value: string | null | undefined): boolean {
  return !value?.trim();
}

function parseInteger(value: string): number | null {
  if (isBlank(value)) return null;
  if (!/^-?\d+$/.test(value.trim())) return null;
  return Number(value);
}

function validateRequired(
  errors: ValidationErrors<string>,
  field: string,
  value: string | null | undefined,
  label: string,
) {
  if (isBlank(value)) {
    errors[field] = `${label} là bắt buộc.`;
  }
}

/** Length bounds mirrored from the backend DTO (@Size), so the form fails before the API returns 400. */
function validateLength(
  errors: ValidationErrors<string>,
  field: string,
  value: string | null | undefined,
  label: string,
  { min, max }: { min?: number; max: number },
) {
  if (errors[field] || isBlank(value)) return;
  const length = value!.trim().length;
  if (min !== undefined && length < min) errors[field] = `${label} phải có ít nhất ${min} ký tự.`;
  else if (length > max) errors[field] = `${label} tối đa ${max} ký tự.`;
}

function validateYear(
  errors: ValidationErrors<string>,
  field: string,
  value: string,
  label: string,
  { required = true, isBc = false }: { required?: boolean; isBc?: boolean } = {},
): number | null {
  if (isBlank(value)) {
    if (required) errors[field] = `${label} là bắt buộc.`;
    return null;
  }

  const year = parseInteger(value);
  if (year == null || year === 0) {
    errors[field] = `${label} phải là số nguyên khác 0.`;
    return null;
  }

  if (year < 0) {
    errors[field] = `${label} phải lớn hơn 0. Năm trước Công nguyên thì tích ô TCN.`;
    return null;
  }
  const max = isBc ? MAX_BC_YEAR : CURRENT_YEAR;
  if (year > max) {
    errors[field] = isBc ? `${label} TCN phải từ 1 đến ${max}.` : `${label} phải từ 1 đến ${max}.`;
    return null;
  }

  return year;
}

function validateDayMonthYear(
  errors: ValidationErrors<string>,
  prefix: "born" | "death",
  dayValue: string,
  monthValue: string,
  yearValue: string,
  isBc: boolean,
  label: string,
) {
  const hasAnyValue = !isBlank(dayValue) || !isBlank(monthValue) || !isBlank(yearValue);
  if (!hasAnyValue) return;

  const day = parseInteger(dayValue);
  const month = parseInteger(monthValue);
  const year = validateYear(errors, `${prefix}Year`, yearValue, `${label} - năm`, { required: false, isBc });

  if (!isBlank(dayValue) && day == null) {
    errors[`${prefix}Day`] = `${label} - ngày phải là số nguyên.`;
  }
  if (!isBlank(monthValue) && month == null) {
    errors[`${prefix}Month`] = `${label} - tháng phải là số nguyên.`;
  }

  if (day != null && (day < 1 || day > 31)) {
    errors[`${prefix}Day`] = `${label} - ngày phải từ 1 đến 31.`;
  }
  if (month != null && (month < 1 || month > 12)) {
    errors[`${prefix}Month`] = `${label} - tháng phải từ 1 đến 12.`;
  }

  if (!isBlank(dayValue) && isBlank(monthValue)) {
    errors[`${prefix}Month`] = `${label} - nhập tháng khi đã có ngày.`;
  }
  if (day != null && month != null && month >= 1 && month <= 12) {
    // Without a year, 29/2 is allowed (2000 is a leap year).
    const daysInMonth = new Date(Date.UTC(2000, month, 0)).getUTCDate();
    const isLeap = year == null || (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) || isBc || year <= 1582;
    if (day > (month === 2 && !isLeap ? 28 : daysInMonth)) {
      errors[`${prefix}Day`] = `${label} không tồn tại trong tháng đã chọn.`;
    }
  }
}

function signedYear(yearValue: string, isBc: boolean): number | null {
  const year = parseInteger(yearValue);
  if (year == null) return null;
  return isBc ? -Math.abs(year) : year;
}

export type CharacterValidationField =
  | "name"
  | "title"
  | "background"
  | "personality"
  | "image"
  | "modelUrl"
  | "bornDay"
  | "bornMonth"
  | "bornYear"
  | "deathDay"
  | "deathMonth"
  | "deathYear"
  | "selfPronoun"
  | "addressPronoun";

export type CharacterValidationInput = {
  name: string;
  title: string;
  background: string;
  personality: string;
  image: string;
  modelUrl: string;
  bornDay: string;
  bornMonth: string;
  bornYear: string;
  isBornBc: boolean;
  deathDay: string;
  deathMonth: string;
  deathYear: string;
  isDeathBc: boolean;
  selfPronoun?: string;
  addressPronoun?: string;
};

const PRONOUN_PATTERN = /^[\p{L} ]{0,30}$/u;
const PRONOUN_ERROR = "Cách xưng hô chỉ gồm chữ cái, tối đa 30 ký tự";

export function validateCharacterDraft(
  draft: CharacterValidationInput,
  options: { requirePublishReady?: boolean } = {},
): ValidationErrors<CharacterValidationField> {
  const errors: ValidationErrors<string> = {};
  const requirePublishReady = options.requirePublishReady ?? false;

  validateRequired(errors, "name", draft.name, "Tên nhân vật");
  validateRequired(errors, "title", draft.title, "Chức vị");
  validateRequired(errors, "background", draft.background, "Tiểu sử/bối cảnh");
  validateRequired(errors, "personality", draft.personality, "Tính cách");
  // CreateCharacterRequest and the character table: name 2–100, title ≤ 150, personality ≤ 500, image ≤ 255, model ≤ 500.
  validateLength(errors, "name", draft.name, "Tên nhân vật", { min: 2, max: 100 });
  validateLength(errors, "title", draft.title, "Chức vị", { max: 150 });
  validateLength(errors, "personality", draft.personality, "Tính cách", { max: 500 });
  validateLength(errors, "modelUrl", draft.modelUrl, "URL mô hình 3D", { max: 500 });
  if (requirePublishReady) {
    validateRequired(errors, "image", draft.image, "URL hình ảnh nhân vật");
  }
  validateDayMonthYear(errors, "born", draft.bornDay, draft.bornMonth, draft.bornYear, draft.isBornBc, "Ngày sinh");
  validateDayMonthYear(errors, "death", draft.deathDay, draft.deathMonth, draft.deathYear, draft.isDeathBc, "Ngày mất");

  if (!isBlank(draft.image) && !isValidUrl(draft.image.trim())) {
    errors.image = "URL hình ảnh không hợp lệ.";
  }
  if (!isBlank(draft.modelUrl) && !isValidUrl(draft.modelUrl.trim())) {
    errors.modelUrl = "URL mô hình 3D không hợp lệ.";
  }

  if (draft.selfPronoun && !PRONOUN_PATTERN.test(draft.selfPronoun.trim())) {
    errors.selfPronoun = PRONOUN_ERROR;
  }
  if (draft.addressPronoun && !PRONOUN_PATTERN.test(draft.addressPronoun.trim())) {
    errors.addressPronoun = PRONOUN_ERROR;
  }

  const born = signedYear(draft.bornYear, draft.isBornBc);
  const death = signedYear(draft.deathYear, draft.isDeathBc);
  if (born != null && death != null && death < born) {
    errors.deathYear = "Năm mất phải sau hoặc bằng năm sinh.";
  } else if (born != null && born === death) {
    const [bornMonth, deathMonth] = [parseInteger(draft.bornMonth), parseInteger(draft.deathMonth)];
    const [bornDay, deathDay] = [parseInteger(draft.bornDay), parseInteger(draft.deathDay)];
    if (bornMonth != null && deathMonth != null) {
      if (deathMonth < bornMonth) errors.deathMonth = "Ngày mất phải sau ngày sinh.";
      else if (deathMonth === bornMonth && bornDay != null && deathDay != null && deathDay < bornDay)
        errors.deathDay = "Ngày mất phải sau ngày sinh.";
    }
  }

  return errors as ValidationErrors<CharacterValidationField>;
}

export type ContextValidationField =
  | "name"
  | "description"
  | "era"
  | "year"
  | "location"
  | "imageUrl"
  | "videoUrl";

export type ContextValidationInput = {
  name: string;
  description: string;
  era: string;
  year: string;
  isBC?: boolean;
  location: string;
  imageUrl: string;
  videoUrl: string;
};

export function validateContextDraft(
  draft: ContextValidationInput,
): ValidationErrors<ContextValidationField> {
  const errors: ValidationErrors<string> = {};

  validateRequired(errors, "name", draft.name, "Tên sự kiện lịch sử");
  validateRequired(errors, "description", draft.description, "Mô tả");
  validateRequired(errors, "era", draft.era, "Thời đại");
  validateRequired(errors, "location", draft.location, "Địa điểm");
  const year = validateYear(errors, "year", draft.year, "Năm", { isBc: !!draft.isBC });
  if (year != null && !isBlank(draft.era) && !isYearInEra(draft.isBC ? -year : year, draft.era)) {
    errors.year = `Năm không thuộc thời đại đã chọn (${ERA_SPAN[draft.era.toUpperCase() as keyof typeof ERA_SPAN]}).`;
  }
  // CreateHistoricalContextRequest: name 3–100, description 10–5000, location ≤ 255, URLs ≤ 500.
  validateLength(errors, "name", draft.name, "Tên sự kiện lịch sử", { min: 3, max: 100 });
  validateLength(errors, "description", draft.description, "Mô tả", { min: 10, max: 5000 });
  validateLength(errors, "location", draft.location, "Địa điểm", { max: 255 });
  validateLength(errors, "imageUrl", draft.imageUrl, "URL hình ảnh", { max: 500 });
  validateLength(errors, "videoUrl", draft.videoUrl, "URL video", { max: 500 });

  // Catches obvious placeholder/test data (e.g. "2121212") — a real
  // location name always has at least one letter.
  if (!isBlank(draft.location) && !/\p{L}/u.test(draft.location.trim())) {
    errors.location = "Địa điểm không hợp lệ (phải chứa chữ, không thể chỉ là số).";
  }

  if (!isBlank(draft.imageUrl) && !isValidUrl(draft.imageUrl.trim())) {
    errors.imageUrl = "URL hình ảnh không hợp lệ.";
  }
  if (!isBlank(draft.videoUrl) && !isValidUrl(draft.videoUrl.trim())) {
    errors.videoUrl = "URL video không hợp lệ.";
  }

  return errors as ValidationErrors<ContextValidationField>;
}

/** Create…DocumentRequest: title 3–255, content ≥ 10. Returns the first problem, or null. */
export function documentError(title: string, content: string): string | null {
  const t = title.trim().length;
  if (t < 3 || t > 255) return "Tiêu đề tài liệu từ 3 đến 255 ký tự.";
  if (content.trim().length < 10) return "Nội dung tài liệu ít nhất 10 ký tự.";
  return null;
}

/** AdminUpdateUserRequest / UpdateMyProfileRequest: the Vietnamese mobile format the backend accepts. */
const MOBILE_PATTERN = /^(?:\+84|0)(?:3[2-9]|5[6-9]|7[0-9]|8[1-9]|9[0-9])\d{7}$/;
export const normalizeMobile = (v: string) => v.replace(/[\s.()-]/g, "");

/** A person's name: letters of any language, spaces, dots, apostrophes and hyphens. Rejects "123" or "@@@". */
export const isPersonName = (v: string) => /^\p{L}[\p{L}\p{M}\s.'’-]*$/u.test(v.trim());
export const PERSON_NAME_ERROR = "Họ tên chỉ gồm chữ cái, không chứa số hoặc ký hiệu";

/** Account fields shared by "Hồ sơ" and the System Admin form. Returns the first problem, or null. */
export function accountProfileError(v: { userName?: string | null; fullName?: string | null; phoneNumber?: string | null; address?: string | null }, maxUserName = 100): string | null {
  const userName = (v.userName ?? "").trim().length;
  if (userName < 3 || userName > maxUserName) return `Tên người dùng từ 3 đến ${maxUserName} ký tự.`;
  if ((v.fullName ?? "").trim().length > 150) return "Họ và tên tối đa 150 ký tự.";
  if ((v.fullName ?? "").trim() && !isPersonName(v.fullName!)) return `${PERSON_NAME_ERROR}.`;
  const phone = normalizeMobile(v.phoneNumber ?? "");
  if (phone && !MOBILE_PATTERN.test(phone)) return "Số điện thoại không hợp lệ, ví dụ 0901234567.";
  if ((v.address ?? "").trim().length > 500) return "Địa chỉ tối đa 500 ký tự.";
  return null;
}

export function hasValidationErrors(errors: ValidationErrors<string>): boolean {
  return Object.keys(errors).length > 0;
}
