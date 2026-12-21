import type { ComponentType, CSSProperties } from "react";
import {
  FileText,
  House,
  Landmark,
  MessageCircle,
  ClipboardList,
  BookOpen,
  User,
  Shield,
  Scroll,
  Users,
  Gauge,
  CreditCard,
  Receipt,
  Flame,
  Map,
  School,
  GraduationCap,
  Presentation,
  UsersRound,
  Coins,
  NotebookPen,
  FilePenLine,
  ClipboardCheck,
  ChartColumn,
  BadgeCheck,
  LibraryBig,
  BookOpenText,
  ListChecks,
  Clapperboard,
  Flag,
} from "lucide-react";

import { ROUTES } from "@/constants/routes";

export interface SidebarMenuItem {
  icon: ComponentType<{ className?: string; style?: CSSProperties }>;
  label: string;
  href: string;
  /** Nếu true, chỉ active khi pathname khớp chính xác href */
  exact?: boolean;
  /** Trang con nằm ở đường dẫn khác nhưng thuộc mục này (vd. bản đồ Kho tư liệu "/map/class"). */
  activePaths?: string[];
  /** Mục con xổ xuống bên dưới (vd. "Soạn tư liệu" → Sự kiện lịch sử / Nhân vật / Bản đồ). */
  children?: SidebarSubItem[];
}

/** One entry of a menu item's drop-down; `href` may carry a query ("/teaching/local?kind=CHARACTER"). */
export interface SidebarSubItem {
  label: string;
  href: string;
}

/** One entry of the sidebar quick menu: what it makes or starts, in a line the user can scan. */
export interface SidebarQuickItem {
  icon: ComponentType<{ className?: string; style?: CSSProperties }>;
  label: string;
  description: string;
  href: string;
}

/** The button above the nav ("Tạo" for authors, "Bắt đầu" for learners) and the menu it opens. */
export interface SidebarQuickMenu {
  label: string;
  items: SidebarQuickItem[];
}

export interface SidebarSection {
  title: string;
  /** Section owned by HistoryTalk (the provider): shown with the HistoryTalk mark instead of a label. */
  brand?: boolean;
  /** Section owned by the viewer's school: the title is replaced by the school name once it is known. */
  schoolOwned?: boolean;
  items: SidebarMenuItem[];
}

export const CUSTOMER_SIDEBAR: SidebarSection[] = [
  {
    title: "Khám phá",
    items: [
      { icon: House, label: "Trang chủ", href: ROUTES.HOME },
      { icon: Landmark, label: "Sự kiện lịch sử", href: ROUTES.EVENTS },
      { icon: User, label: "Nhân vật", href: ROUTES.CHARACTERS },
      { icon: MessageCircle, label: "Lịch sử trò chuyện", href: ROUTES.CHAT_HISTORY },
      { icon: ClipboardList, label: "Câu đố lịch sử", href: ROUTES.QUIZ },
      { icon: Map, label: "Bản đồ lịch sử", href: ROUTES.HISTORICAL_MAP },
    ],
  },
  {
    title: "Tài khoản",
    items: [
      { icon: ChartColumn, label: "Tiến độ học tập", href: ROUTES.GRADES },
      { icon: Flag, label: "Báo lỗi của tôi", href: ROUTES.MY_REPORTS },
      { icon: User, label: "Hồ sơ", href: ROUTES.PROFILE },
    ],
  },
];


/**
 * Catalogs curated by Content Admin. School accounts reach them in a section named after the provider, next to the
 * section named after their school, so the two sources are told apart by where they live, not by a label.
 */
const HISTORYTALK_LIBRARY: SidebarSection = {
  title: "HistoryTalk",
  brand: true,
  items: [
    { icon: Landmark, label: "Sự kiện lịch sử", href: ROUTES.EVENTS },
    { icon: User, label: "Nhân vật", href: ROUTES.CHARACTERS },
    { icon: ClipboardList, label: "Câu đố lịch sử", href: ROUTES.QUIZ },
    { icon: Map, label: "Bản đồ trận đánh", href: ROUTES.HISTORICAL_MAP },
  ],
};

const SCHOOL_ACCOUNT: SidebarSection = {
  title: "Tài khoản",
  items: [
    { icon: MessageCircle, label: "Lịch sử trò chuyện", href: ROUTES.CHAT_HISTORY },
    { icon: Flag, label: "Báo lỗi của tôi", href: ROUTES.MY_REPORTS },
    { icon: User, label: "Hồ sơ", href: ROUTES.PROFILE },
  ],
};

/** School student: the class workspace ("Không gian lớp học") first, then the official library (Role Matrix rows 8, 14, 17, 25). */
export const SCHOOL_STUDENT_SIDEBAR: SidebarSection[] = [
  {
    title: "Không gian lớp học",
    schoolOwned: true,
    items: [
      { icon: GraduationCap, label: "Lớp học", href: ROUTES.CLASSES },
      { icon: ClipboardCheck, label: "Bài tập", href: ROUTES.MY_ASSIGNMENTS },
      {
        icon: LibraryBig,
        label: "Kho tư liệu",
        href: ROUTES.CLASS_MATERIALS,
        activePaths: [ROUTES.CLASS_MAP],
        children: [
          { label: "Sự kiện lịch sử", href: `${ROUTES.CLASS_MATERIALS}?kind=CONTEXT` },
          { label: "Nhân vật", href: `${ROUTES.CLASS_MATERIALS}?kind=CHARACTER` },
          { label: "Bản đồ", href: ROUTES.CLASS_MAP },
        ],
      },
      { icon: ChartColumn, label: "Bảng điểm", href: ROUTES.GRADES },
    ],
  },
  HISTORYTALK_LIBRARY,
  SCHOOL_ACCOUNT,
];

/** Teacher: the class workspace first, then the official library they also use (rows 7, 8, 12, 16, 19, 21). */
export const TEACHER_SIDEBAR: SidebarSection[] = [
  {
    title: "Không gian lớp học",
    schoolOwned: true,
    items: [
      { icon: Gauge, label: "Tổng quan", href: ROUTES.TEACHING.HOME, exact: true },
      { icon: Presentation, label: "Lớp học", href: ROUTES.CLASSES },
      { icon: NotebookPen, label: "Bài tập", href: ROUTES.TEACHING.ASSIGNMENTS },
      {
        icon: FilePenLine,
        label: "Soạn tư liệu",
        href: ROUTES.TEACHING.LOCAL,
        activePaths: [ROUTES.CLASS_MAP],
        children: [
          { label: "Sự kiện lịch sử", href: `${ROUTES.TEACHING.LOCAL}?kind=CONTEXT` },
          { label: "Nhân vật", href: `${ROUTES.TEACHING.LOCAL}?kind=CHARACTER` },
          // Stories of the teacher's contexts in one list (each still lives on its context).
          { label: "Kịch bản", href: ROUTES.TEACHING.LOCAL_STORIES },
          { label: "Bản đồ", href: ROUTES.CLASS_MAP },
        ],
      },
      { icon: Coins, label: "Yêu cầu token", href: ROUTES.TEACHING.TOKEN_REQUESTS },
    ],
  },
  HISTORYTALK_LIBRARY,
  SCHOOL_ACCOUNT,
];

/** School Admin: accounts, classes and the school's token quota (rows 3, 4, 6, 7, 20, 21). */
export const SCHOOL_ADMIN_SIDEBAR: SidebarSection[] = [
  {
    title: "Trường học",
    items: [
      { icon: Gauge, label: "Tổng quan", href: ROUTES.SCHOOL.HOME, exact: true },
      { icon: School, label: "Lớp học", href: ROUTES.SCHOOL.CLASSES },
      { icon: BadgeCheck, label: "Nội dung giáo viên", href: ROUTES.SCHOOL.CONTENT },
      { icon: Flag, label: "Báo lỗi trò chuyện", href: ROUTES.SCHOOL.REPORTS },
    ],
  },
  {
    title: "Tài khoản",
    items: [
      { icon: Presentation, label: "Giáo viên", href: ROUTES.SCHOOL.TEACHERS },
      { icon: UsersRound, label: "Học sinh", href: ROUTES.SCHOOL.STUDENTS },
    ],
  },
  {
    title: "Cấu hình",
    items: [
      { icon: Coins, label: "Hạn mức token", href: ROUTES.SCHOOL.TOKENS },
    ],
  },
];

export const STAFF_SIDEBAR: SidebarSection[] = [
  {
    title: "Content Admin",
    items: [
      { icon: Shield, label: "Tổng quan", href: ROUTES.STAFF.HOME, exact: true },
      { icon: Scroll, label: "Sự kiện lịch sử", href: ROUTES.STAFF.CONTEXTS },
      // All stories in one list; each one still lives on its context (section "Kịch bản kể chuyện" there).
      { icon: Clapperboard, label: "Kịch bản", href: ROUTES.STAFF.STORIES },
      { icon: Map, label: "Bản đồ lịch sử", href: ROUTES.STAFF.MAP },
      { icon: User, label: "Nhân vật", href: ROUTES.STAFF.CHARACTERS },
      { icon: BookOpen, label: "Tài liệu", href: ROUTES.STAFF.DOCUMENTS },
      { icon: ClipboardList, label: "Bộ đề", href: ROUTES.STAFF.QUIZZES },
      { icon: Flame, label: "Nhiệm vụ hằng ngày", href: ROUTES.STAFF.QUESTS },
    ],
  },
  // MVP: Ẩn mục Hồ sơ trong sidebar Content Admin
  // {
  //   title: "Account",
  //   items: [{ icon: User, label: "Hồ sơ", href: ROUTES.PROFILE }],
  // },
];

export const SYSTEM_ADMIN_SIDEBAR: SidebarSection[] = [
  {
    title: "Bảng điều khiển",
    items: [
      { icon: Gauge, label: "Tổng quan", href: ROUTES.STAFF.ADMIN.HOME, exact: true },
    ],
  },
  {
    title: "Tài khoản",
    items: [
      { icon: Users, label: "Khách hàng", href: ROUTES.STAFF.ADMIN.ACCOUNTS.CUSTOMER },
      { icon: User, label: "Content Admin", href: ROUTES.STAFF.ADMIN.ACCOUNTS.CONTENT_ADMIN },
    ],
  },
  {
    title: "Gói trường học",
    items: [
      { icon: School, label: "Trường & School Admin", href: ROUTES.STAFF.ADMIN.SCHOOLS },
      { icon: FileText, label: "Yêu cầu báo giá", href: ROUTES.STAFF.ADMIN.B2B_QUOTES },
    ],
  },
  {
    title: "Hệ thống",
    items: [
      { icon: CreditCard, label: "Gói dịch vụ", href: ROUTES.STAFF.ADMIN.SUBSCRIPTIONS },
      { icon: Receipt, label: "Lịch sử giao dịch", href: ROUTES.STAFF.ADMIN.PAYMENT_HISTORY },
      { icon: Flag, label: "Báo lỗi trò chuyện", href: ROUTES.STAFF.ADMIN.REPORTS },
    ],
  },
  // MVP: Ẩn mục Hồ sơ trong sidebar System Admin
  // {
  //   title: "Account",
  //   items: [{ icon: User, label: "Hồ sơ", href: ROUTES.PROFILE }],
  // },
];

/* ───────────────────────── Quick menus ───────────────────────── */

export const TEACHER_QUICK_MENU: SidebarQuickMenu = {
  label: "Tạo",
  items: [
    { icon: NotebookPen, label: "Bài tập", description: "Đọc sự kiện lịch sử, trò chuyện với nhân vật hoặc kiểm tra, kèm hạn nộp", href: ROUTES.TEACHING.ASSIGNMENT_NEW },
    { icon: BookOpenText, label: "Sự kiện lịch sử", description: "Tư liệu riêng của bạn để giao cho lớp", href: ROUTES.TEACHING.LOCAL_NEW("CONTEXT") },
    { icon: User, label: "Nhân vật lịch sử", description: "Nhân vật của riêng bạn, trả lời dựa trên tư liệu bạn soạn", href: ROUTES.TEACHING.LOCAL_NEW("CHARACTER") },
    { icon: ListChecks, label: "Bộ đề", description: "Câu hỏi soạn trước để giao làm bài kiểm tra", href: ROUTES.TEACHING.LOCAL_QUIZ_NEW() },
  ],
};

export const STAFF_QUICK_MENU: SidebarQuickMenu = {
  label: "Tạo",
  items: [
    { icon: Scroll, label: "Sự kiện lịch sử", description: "Sự kiện lịch sử mới trong thư viện HistoryTalk", href: `${ROUTES.STAFF.CONTEXTS}/create` },
    { icon: User, label: "Nhân vật", description: "Nhân vật trò chuyện, gắn với sự kiện lịch sử và tài liệu", href: `${ROUTES.STAFF.CHARACTERS}/create` },
    { icon: ClipboardList, label: "Bộ đề", description: "Câu đố cho người học ôn tập", href: `${ROUTES.STAFF.QUIZZES}?create=1` },
  ],
};

export const SYSTEM_ADMIN_QUICK_MENU: SidebarQuickMenu = {
  label: "Tạo",
  items: [
    { icon: School, label: "Trường học", description: "Trường mới, gói dịch vụ và tài khoản School Admin", href: ROUTES.STAFF.ADMIN.SCHOOL_NEW },
  ],
};
