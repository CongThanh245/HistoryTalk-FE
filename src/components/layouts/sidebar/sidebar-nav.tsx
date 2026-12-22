// sidebar-nav.tsx
"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { type SidebarSection, type SidebarMenuItem, type SidebarSubItem } from "@/routers/sidebar";
import { ROUTES } from "@/constants/routes";
import { useTokenBoostsForReview, type BoostReviewer } from "@/features/saas/hooks-school-token";
import { useAuthRequiredNavigation } from "@/features/auth/use-auth-required-navigation";
import { isLoginRequiredPath } from "@/constants/routes";

/** Token requests waiting for this reviewer: a count on their menu item, so a new request is not missed. */
const PENDING_BADGE: Record<string, { reviewer: BoostReviewer; status: "PENDING" | "PENDING_ADMIN" }> = {
  [ROUTES.SCHOOL.TOKENS]: { reviewer: "SCHOOL_ADMIN", status: "PENDING_ADMIN" },
  [ROUTES.TEACHING.TOKEN_REQUESTS]: { reviewer: "TEACHER", status: "PENDING" },
};

/** Last pending count seen per menu item, shared by every copy of the menu (desktop and mobile) so one toast is shown. */
const seenPending = new Map<string, number>();

function PendingBadge({ href, dot }: { href: string; dot: boolean }) {
  const cfg = PENDING_BADGE[href];
  const router = useRouter();
  const { data } = useTokenBoostsForReview(cfg.reviewer, { status: cfg.status, page: 0, limit: 1 });
  const count = data?.totalElements ?? 0;

  // The count is polled: when it grows, tell the reviewer at once instead of waiting for them to notice the badge.
  useEffect(() => {
    if (!data) return;
    const before = seenPending.get(href);
    seenPending.set(href, count);
    if (before === undefined || count <= before) return;
    const added = count - before;
    toast.info(added > 1 ? `Có ${added} yêu cầu token mới` : "Có yêu cầu token mới", {
      description: `${count} yêu cầu đang chờ bạn duyệt.`,
      action: { label: "Xem", onClick: () => router.push(href) },
    });
  }, [data, count, href, router]);
  if (!count) return null;
  if (dot) return <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--accent-danger)]" aria-label={`${count} yêu cầu chờ duyệt`} />;
  return (
    <span className="ml-auto rounded-full bg-[var(--accent-danger)] px-1.5 text-[12px] font-bold leading-[18px] text-white tabular-nums" title={`${count} yêu cầu chờ bạn duyệt`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export type CatalogPath = "/characters" | "/events";

function catalogUrl(pathname: string, query: string) {
  if (pathname !== "/characters" && pathname !== "/events") return null;
  const params = new URLSearchParams(query);
  const allowed = pathname === "/characters" ? ["era", "search", "page"] : ["view", "era"];
  const filters = new URLSearchParams();
  for (const key of allowed) {
    const value = params.get(key);
    if (value) filters.set(key, value);
  }
  const suffix = filters.toString();
  return suffix ? `${pathname}?${suffix}` : pathname;
}

/** Path part of a menu href ("/map?layer=class" → "/map"). */
const pathOf = (href: string) => href.split("?")[0];

/**
 * The one menu item that owns the current page: the longest href whose path matches it exactly or as a parent,
 * so "/classes/materials" lights up "Kho tư liệu" and not also "Lớp học".
 */
function activeHrefFor(pathname: string, sections: SidebarSection[]) {
  let best: string | null = null;
  let bestLength = -1;
  for (const section of sections) {
    for (const item of section.items) {
      for (const path of [pathOf(item.href), ...(item.activePaths ?? [])]) {
        const matches = item.exact || path === "/" ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
        if (matches && path.length > bestLength) {
          best = item.href;
          bestLength = path.length;
        }
      }
    }
  }
  return best;
}

function NavItem({
  item,
  isExpanded,
  isActive,
  href,
  onNavigate,
}: {
  item: SidebarMenuItem;
  isExpanded: boolean;
  isActive: boolean;
  href: string;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const Icon = item.icon;
  // A guest opening a page that needs an account gets the "sign in" popup (like the chat), not a jump to /login:
  // they may not want to sign in yet.
  const gate = useAuthRequiredNavigation({
    title: `Bạn cần đăng nhập để mở ${item.label}`,
    description: "Trang này lưu tiến độ và dữ liệu học tập của riêng bạn nên cần một tài khoản. Bạn vẫn xem được các trang khác mà không cần đăng nhập.",
    loginNext: item.href,
  });
  const needsLogin = !gate.isAuthenticated && isLoginRequiredPath(item.href);

  const linkEl = (
    <Link
      href={href}
      onClick={(event) => {
        if (needsLogin) {
          event.preventDefault();
          gate.runWithAuth(() => {});
          return;
        }
        if (pathname === item.href && (item.href === "/characters" || item.href === "/events")) {
          event.preventDefault();
        }
        onNavigate();
      }}
      className={cn(
        "relative flex group items-center gap-2.5 rounded-lg text-sm transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]",
        isExpanded ? "h-8 px-2.5" : "w-10 h-9 justify-center mx-auto",
        !isActive &&
          "font-medium hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--text-primary)] text-[var(--sidebar-nav-text)]",
        isActive && "font-semibold bg-accent-gold-active text-[var(--sidebar-active-text)]",
      )}
    >
      <Icon
        className={cn(
          "shrink-0 w-4 h-4",
          isActive ? "text-[var(--sidebar-active-text)]" : "text-[var(--sidebar-nav-icon)] group-hover:text-[var(--text-primary)]"
        )}
      />
      {isExpanded && (
        <span className="truncate leading-normal whitespace-nowrap">
          {item.label}
        </span>
      )}
      {item.href in PENDING_BADGE && <PendingBadge href={item.href} dot={!isExpanded} />}
    </Link>
  );

  if (!isExpanded) {
    return (
      <>
        <Tooltip>
          <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
          <TooltipContent
            side="right"
            className="bg-[var(--text-primary)] border border-[var(--text-primary)] text-[var(--text-inverse)] text-xs"
          >
            {item.label}
          </TooltipContent>
        </Tooltip>
        {needsLogin && gate.authRequiredDialog}
      </>
    );
  }
  return (
    <>
      {linkEl}
      {needsLogin && gate.authRequiredDialog}
    </>
  );
}

/** The drop-down under a menu item: the entry matching the page (path, and query when it has one) is highlighted. */
function SubItems({ items, onNavigate }: { items: SidebarSubItem[]; onNavigate: () => void }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const isActive = (href: string) => {
    const [path, query] = href.split("?");
    if (pathname !== path) return false;
    if (!query) return true;
    const wanted = new URLSearchParams(query);
    // The first entry is also the page's default (no query yet).
    return [...wanted].every(([k, v]) => (params.get(k) ?? new URLSearchParams(items[0].href.split("?")[1] ?? "").get(k)) === v);
  };
  return (
    <ul className="ml-[1.1rem] mt-0.5 space-y-0.5 border-l border-[var(--border-default)] pl-2.5">
      {items.map((sub) => {
        const active = isActive(sub.href);
        return (
          <li key={sub.href}>
            <Link
              href={sub.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-7 items-center rounded-md px-2 text-[13px] transition-colors",
                active
                  ? "font-semibold text-[var(--sidebar-active-text)]"
                  : "text-[var(--sidebar-nav-text)] hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--text-primary)]",
              )}
            >
              {sub.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A menu item with a drop-down: the row opens its first page, the chevron folds the list (open by default). */
function NavGroup(props: { item: SidebarMenuItem; isExpanded: boolean; isActive: boolean; href: string; onNavigate: () => void }) {
  const [open, setOpen] = useState(true);
  const shown = open;
  if (!props.isExpanded || !props.item.children?.length) return <NavItem {...props} />;
  return (
    <div>
      <div className="relative">
        <NavItem {...props} />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={shown}
          aria-label={shown ? `Thu gọn ${props.item.label}` : `Mở ${props.item.label}`}
          className="absolute right-1 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-[var(--sidebar-nav-icon)] hover:bg-[var(--sidebar-hover-bg)] hover:text-[var(--text-primary)]"
        >
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", shown && "rotate-180")} aria-hidden="true" />
        </button>
      </div>
      {shown && (
        <Suspense fallback={null}>
          <SubItems items={props.item.children} onNavigate={props.onNavigate} />
        </Suspense>
      )}
    </div>
  );
}

export default function SidebarNav({
  isExpanded,
  sections,
  catalogUrls,
  onRememberCatalogUrl,
  onNavigate,
}: {
  isExpanded: boolean;
  sections: SidebarSection[];
  catalogUrls: Partial<Record<CatalogPath, string>>;
  onRememberCatalogUrl: (path: CatalogPath, url: string) => void;
  /** Closes the mobile drawer once a page is picked. */
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const activeHref = activeHrefFor(pathname, sections);
  const rememberCurrentUrl = () => {
    const path = window.location.pathname;
    const url = catalogUrl(path, window.location.search);
    if (url) {
      onRememberCatalogUrl(path as CatalogPath, url);
    }
    onNavigate?.();
  };

  return (
    <nav className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-1 space-y-4 [scrollbar-width:none]">
      {sections.map((section) => (
        <div key={section.title} className={cn(isExpanded ? "px-2.5" : "px-2")}>
          {isExpanded ? (
            <p
              className="mb-1 flex items-center gap-2 px-2.5 text-[12px] font-semibold tracking-[0.06em] uppercase text-[var(--sidebar-section-label)]"
            >
              {section.brand && (
                <Image src="/solo-logo.png" alt="" width={14} height={14} unoptimized className="h-3.5 w-3.5 shrink-0 object-contain" />
              )}
              <span className="truncate">{section.title}</span>
            </p>
          ) : (
            <div
              className="mb-2 mx-auto h-px w-6 bg-border-default"
            />
          )}
          <div className="space-y-0.5">
            {section.items.map((item) => (
              <NavGroup
                key={item.href}
                item={item}
                isExpanded={isExpanded}
                isActive={item.href === activeHref}
                href={
                  item.href === "/characters" || item.href === "/events"
                    ? catalogUrls[item.href] ?? item.href
                    : item.href
                }
                onNavigate={rememberCurrentUrl}
              />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}
