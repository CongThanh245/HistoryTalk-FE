/**
 * Tập trung tất cả các route path của ứng dụng.
 * Dùng ROUTES thay vì hardcode string "/home", "/login", v.v.
 *
 * @example
 * import { ROUTES } from "@/constants/routes";
 * router.push(ROUTES.HOME);
 * router.push(ROUTES.CHAT(characterId));
 */
export const ROUTES = {
  // ── Public / Marketing ─────────────────────────────
  LANDING: "/",
  LOGIN: "/login",
  REGISTER: "/register",
  FORGOT_PASSWORD: "/forgot-password",
  VERIFY_EMAIL: "/verify-email",

  // ── App (authenticated user) ────────────────────────
  HOME: "/home",
  CHARACTERS: "/characters",
  CHARACTER_DETAIL: (id: string) => `/characters/${id}`,

  CHAT: (characterId: string) => `/chat/${characterId}`,
  CHAT_HISTORY: "/chat-history",

  EVENTS: "/events",
  /** Events open as a drawer on the catalog page, there is no /events/:id page. */
  EVENT_DETAIL: (id: string) => `/events?event=${encodeURIComponent(id)}`,

  QUIZ: "/quiz",
  QUIZ_DETAIL: (id: string) => `/quiz/${id}`,

  HISTORICAL_MAP: "/map",
  /** Bản đồ lớp: only the class & school content of the viewer's school (Teacher + School Student). */
  CLASS_MAP: "/map/class",

  PROFILE: "/profile",
  PAYMENT: "/payment",

  // ── Lớp học (Teacher + School Student) ────────────────
  CLASSES: "/classes",
  CLASS_DETAIL: (classId: string) => `/classes/${classId}`,
  /** Kho tư liệu: class + school content for the class workspace. */
  CLASS_MATERIALS: "/classes/materials",
  CLASS_MATERIAL_DETAIL: (kind: "CONTEXT" | "CHARACTER", id: string) => `/classes/materials/${kind.toLowerCase()}/${id}`,

  // ── Giáo viên: dashboard, bài tập, kho tư liệu ──
  TEACHING: {
    HOME: "/teaching",
    ASSIGNMENTS: "/teaching/assignments",
    ASSIGNMENT_NEW: "/teaching/assignments/new",
    ASSIGNMENT_DETAIL: (id: string) => `/teaching/assignments/${id}`,
    LOCAL: "/teaching/local",
    LOCAL_NEW: (kind: "CONTEXT" | "CHARACTER") => `/teaching/local/new?kind=${kind}`,
    /** `kind` is required for API-backed contexts / characters (separate endpoints); mock quizzes omit it. */
    LOCAL_EDIT: (id: string, kind?: "CONTEXT" | "CHARACTER", section?: string) => {
      const q = new URLSearchParams({ ...(kind && { kind }), ...(section && { section }) }).toString();
      return `/teaching/local/${id}${q ? `?${q}` : ""}`;
    },
    /** Visual-novel stories of the teacher's local contexts. */
    LOCAL_STORIES: "/teaching/local/stories",
    /** Visual-novel story editor of a local context. */
    LOCAL_STORY: (contextId: string) => `/teaching/local/${contextId}/story`,
    /** Teacher's trash of local contexts / characters. */
    LOCAL_TRASH: "/teaching/local/trash",
    /** The trash of one kind: opened from that list, it shows only that kind. */
    LOCAL_TRASH_OF: (kind: "CONTEXT" | "CHARACTER") => `/teaching/local/trash?kind=${kind}`,
    /** Question editor of a teacher-authored quiz of a local context. */
    LOCAL_QUIZ: (quizId: string) => `/teaching/local/quizzes/${quizId}`,
    /** Soan bo de moi (cau hoi soan truoc, tao 1 lan). `returnTo`: trang giao bai, se them &targetId=. */
    LOCAL_QUIZ_NEW: (q: { contextId?: string; returnTo?: string } = {}) => {
      const sp = new URLSearchParams({ ...(q.contextId && { contextId: q.contextId }), ...(q.returnTo && { returnTo: q.returnTo }) }).toString();
      return `/teaching/local/quizzes/new${sp ? `?${sp}` : ""}`;
    },
    /** Daily token boost requests of the teacher's students (Sprint 7). */
    TOKEN_REQUESTS: "/teaching/token-requests",
  },

  // ── Học sinh: bài được giao, bảng điểm (bảng điểm cũng mở cho Customer) ──
  MY_ASSIGNMENTS: "/assignments",
  MY_ASSIGNMENT_DETAIL: (id: string) => `/assignments/${id}`,
  GRADES: "/grades",
  /** The reports of wrong AI answers the user sent, and how they were handled. */
  MY_REPORTS: "/my-reports",

  // ── School Admin ────────────────────────────────────
  SCHOOL: {
    HOME: "/school",
    CONTENT: "/school/content",
    CLASSES: "/school/classes",
    CLASS_DETAIL: (classId: string) => `/school/classes/${classId}`,
    TEACHERS: "/school/teachers",
    STUDENTS: "/school/students",
    TOKENS: "/school/tokens",
    REPORTS: "/school/reports",
  },

  // ── Staff / Admin ───────────────────────────────────
  STAFF: {
    HOME: "/staff",
    MAP: "/staff/map",
    CHARACTERS: "/staff/characters",
    CONTEXTS: "/staff/contexts",
    /** A context's page, optionally scrolled to one of its sections (e.g. "story", "battle"). */
    CONTEXT_DETAIL: (id: string, section?: string) => `/staff/contexts/${id}${section ? `?section=${section}` : ""}`,
    /** Battle map editor of a context; `returnTo` (an in-app path) is where closing the editor goes. */
    BATTLE_EDITOR: (contextId: string, returnTo?: string) =>
      `/staff/map?battle=${contextId}&view=edit${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""}`,
    QUIZZES: "/staff/quizzes",
    STORIES: "/staff/stories",
    STORY_EDITOR: (storyId: string) => `/staff/stories/${storyId}`,
    QUESTS: "/staff/quests",
    DOCUMENTS: "/staff/documents",
    TRASH: "/staff/trash",
    ADMIN: {
      HOME: "/staff/admin",
      ACCOUNTS: {
        CUSTOMER: "/staff/admin/accounts/customer",
        CONTENT_ADMIN: "/staff/admin/accounts/content-admin",
        SYSTEM_ADMIN: "/staff/admin/accounts/system-admin",
      },
      SCHOOLS: "/staff/admin/schools",
      B2B_QUOTES: "/staff/admin/b2b-quotes",
      REPORTS: "/staff/admin/reports",
      SCHOOL_NEW: "/staff/admin/schools/new",
      SCHOOL_DETAIL: (schoolId: string) => `/staff/admin/schools/${schoolId}`,
      SUBSCRIPTIONS: "/staff/admin/subscriptions",
      PAYMENT_HISTORY: "/staff/admin/payment/history",
    },
  },
} as const;

/** Cookie keys dùng cho auth middleware */
export const AUTH_COOKIE_KEYS = {
  TOKEN: "auth-token",
  ROLE: "auth-role",
} as const;

/**
 * Pages that keep a person's own data and need an account. A guest's link to one opens the "sign in" popup
 * (useAuthRequiredNavigation) instead of leaving the page; the auth middleware still guards a typed URL.
 */
export const LOGIN_REQUIRED_PATHS = ["/chat", "/chat-history", "/profile", "/classes", "/teaching", "/assignments", "/grades", "/map", "/my-reports"];
export const isLoginRequiredPath = (href: string) => {
  const path = href.split(/[?#]/)[0];
  return LOGIN_REQUIRED_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
};
