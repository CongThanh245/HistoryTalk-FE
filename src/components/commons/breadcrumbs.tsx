"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, House } from "lucide-react";
import React from "react";
import { jsonLd, siteUrl } from "@/lib/seo";
import { useCharacter } from "@/features/characters/hooks";
import { useEventDetail } from "@/features/events/hooks";
import { useStaffQuizDetail } from "@/features/staff/quiz/hooks";
import { useApiClassroom, useApiSchool } from "@/features/saas/hooks-api";
import { useRole } from "@/features/auth/usePermission";

const routeLabels: Record<string, string> = {
  home: "Trang chủ",
  staff: "Quản trị",
  admin: "Hệ thống",
  quizzes: "Bộ đề",
  characters: "Nhân vật",
  contexts: "Sự kiện lịch sử",
  stories: "Kịch bản",
  events: "Sự kiện",
  library: "Thư viện",
  map: "Bản đồ trận đánh",
  profile: "Hồ sơ",
  quiz: "Câu đố lịch sử",
  saved: "Đã lưu",
  chat: "Nhân vật",
  "chat-history": "Lịch sử trò chuyện",
  about: "Giới thiệu",
  features: "Tính năng",
  pricing: "Bảng giá",
  create: "Tạo mới",
  // Gói trường học
  school: "Trường học",
  schools: "Trường học",
  "b2b-quotes": "Yêu cầu báo giá",
  classes: "Lớp học",
  teachers: "Giáo viên",
  students: "Học sinh",
  tokens: "Hạn mức token",
  content: "Nội dung giáo viên",
  teaching: "Giảng dạy",
  assignments: "Bài tập",
  grades: "Bảng điểm",
  local: "Soạn tư liệu",
  materials: "Kho tư liệu",
  new: "Tạo mới",
  "token-requests": "Yêu cầu token",
  trash: "Thùng rác",
  story: "Kịch bản",
  // Quan tri HistoryTalk
  documents: "Tài liệu",
  quests: "Nhiệm vụ hằng ngày",
  subscriptions: "Gói dịch vụ",
  accounts: "Tài khoản",
  customer: "Khách hàng",
  "content-admin": "Content Admin",
  payment: "Thanh toán",
  cancel: "Đã hủy",
  success: "Thành công",
  history: "Lịch sử giao dịch",
};

/** Catalogs curated by HistoryTalk; school accounts see where they come from in the trail. */
const HISTORYTALK_PATHS = ["/events", "/characters", "/quiz", "/map"];
/** Pages whose trail is one crumb, not one per segment ("/map/class" is not a child of the battle map). */
const SINGLE_CRUMB: Record<string, string> = { "/map/class": "Bản đồ Kho tư liệu" };

const inPath = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

/** `inline`: rendered inside the header bar (no bar of its own). */
export default function Breadcrumbs({ inline = false }: { inline?: boolean }) {
  const pathname = usePathname();
  const role = useRole();

  // Skip rendering if on home or auth pages
  if (
    pathname === "/" ||
    pathname === "/home" ||
    pathname?.startsWith("/chat") ||
    pathname?.startsWith("/login") ||
    pathname?.startsWith("/register")
  ) {
    return null;
  }

  // "/classes/materials/context/:id": "context" chi la loai tu lieu, khong phai trang rieng.
  const pathSegments = pathname
    .split("/")
    .filter((segment, i, all) => segment !== "" && !(all[i - 1] === "materials" && (segment === "context" || segment === "character")));
  const singleCrumb = Object.keys(SINGLE_CRUMB).find((path) => inPath(pathname, path));
  const fromHistoryTalk =
    (role === "TEACHER" || role === "SCHOOL_STUDENT") &&
    !singleCrumb &&
    HISTORYTALK_PATHS.some((path) => inPath(pathname, path));

  return (
    <nav 
      aria-label="Breadcrumb" 
      className={inline ? "min-w-0" : "px-3 md:px-6 py-2.5 border-b bg-header-bg border-[var(--border-default)]"}
    >
      {["/characters", "/events"].includes(pathname) && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({
          "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
            { "@type": "ListItem", position: 1, name: "Trang chủ", item: `${siteUrl}/home` },
            { "@type": "ListItem", position: 2, name: routeLabels[pathname.slice(1)], item: siteUrl + pathname },
          ],
        }) }} />
      )}
      <ol className="flex min-w-0 items-center gap-0.5 overflow-hidden whitespace-nowrap text-[13px] font-medium text-header-text-muted">
        <li className="flex min-w-0 items-center">
          <Link
            href="/home"
            className="hover:text-[var(--accent-gold)] transition-colors flex items-center gap-1.5 text-header-text"
          >
            <House size={16} />
            <span className="sr-only">Trang chủ</span>
          </Link>
        </li>

        {fromHistoryTalk && (
          <li className="flex min-w-0 items-center">
            <ChevronRight size={14} className="mx-1 shrink-0 opacity-40" />
            <span className="flex items-center gap-1.5 text-header-text">
              <Image src="/solo-logo.png" alt="" width={14} height={14} unoptimized className="h-3.5 w-3.5 object-contain" />
              HistoryTalk
            </span>
          </li>
        )}

        {singleCrumb ? (
          <li className="flex min-w-0 items-center">
            <ChevronRight size={14} className="mx-1 shrink-0 opacity-40" />
            <span className="truncate max-w-[280px] font-semibold text-header-text">{SINGLE_CRUMB[singleCrumb]}</span>
          </li>
        ) : pathSegments.map((segment, index) => {
          const href = `/${pathSegments.slice(0, index + 1).join("/")}`;
          const isLast = index === pathSegments.length - 1;
          const parentSegment = pathSegments[index - 1];

          return (
            <React.Fragment key={href}>
              <li className="flex min-w-0 items-center">
                <ChevronRight size={14} className="mx-1 shrink-0 opacity-40" />
                {isLast ? (
                  <span 
                    className="truncate max-w-[280px] font-semibold text-header-text"
                  >
                    <BreadcrumbLabel segment={segment} parentSegment={parentSegment} />
                  </span>
                ) : (
                  <Link
                    href={segment === "chat" ? "/characters" : href}
                    className="hover:text-[var(--accent-gold)] transition-colors truncate max-w-[200px] text-header-text-muted"
                  >
                    <BreadcrumbLabel segment={segment} parentSegment={parentSegment} />
                  </Link>
                )}
              </li>
            </React.Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

function BreadcrumbLabel({ segment, parentSegment }: { segment: string; parentSegment?: string }) {
  const isId = /^[0-9a-fA-F-]{24,36}$/.test(segment);

  // Static action routes like "create" live alongside dynamic [id] routes
  // (e.g. /staff/contexts/create vs /staff/contexts/:id) — only treat the
  // segment as a lookup id when it actually looks like one, otherwise this
  // fires a GET /historical-contexts/create (or characters/quizzes) and 400s.
  if (isId) {
    if (parentSegment === "characters" || parentSegment === "chat") {
      return <CharacterName id={segment} />;
    }
    if (parentSegment === "contexts") {
      return <ContextName id={segment} />;
    }
    if (parentSegment === "quizzes") {
      return <QuizName id={segment} />;
    }
    if (parentSegment === "schools") {
      return <SchoolName id={segment} />;
    }
    if (parentSegment === "classes") {
      return <ClassroomName id={segment} />;
    }
    // Ten (bai tap, tu lieu...) da hien o tieu de trang; khong in UUID len breadcrumb.
    return <>Chi tiết</>;
  }

  const label = routeLabels[segment] || segment;
  return <>{label.charAt(0).toUpperCase() + label.slice(1)}</>;
}

function CharacterName({ id }: { id: string }) {
  const { data } = useCharacter(id);
  return <>{data?.name || "..."}</>;
}

function ContextName({ id }: { id: string }) {
  const { data } = useEventDetail(id);
  return <>{data?.title || "..."}</>;
}

function QuizName({ id }: { id: string }) {
  const { data } = useStaffQuizDetail(id);
  return <>{data?.title || "..."}</>;
}

function SchoolName({ id }: { id: string }) {
  const { data } = useApiSchool(id);
  return <>{data?.name || "..."}</>;
}

function ClassroomName({ id }: { id: string }) {
  const { data } = useApiClassroom(id);
  return <>{data ? `Lớp ${data.className}` : "..."}</>;
}
