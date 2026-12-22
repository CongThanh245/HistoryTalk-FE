// src/app/staff/admin/page.tsx
"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatVietnamDateTime } from "@/lib/utils/datetime";
import {
  UsersIcon,
  TrendingUpIcon,
  ArrowRightIcon,
  ActivityIcon,
  MessageSquareIcon,
  BookOpenIcon,
  ServerIcon,
  CheckCircle2Icon,
  XCircleIcon,
  XIcon,
  AlertCircleIcon,
  RefreshCwIcon,
  CalendarIcon,
  BarChart3Icon,
  MessagesSquareIcon,
  CreditCardIcon,
  CrownIcon,
  TrophyIcon,
  HelpCircleIcon,
  FlameIcon,
  CoinsIcon,
  CpuIcon,
  SchoolIcon,
  Gauge,
} from "lucide-react";
import Image from "next/image";

import { StaffShell } from "@/components/staff/staff-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { isValidUrl } from "@/lib/utils/url";
import { cn } from "@/lib/utils/cn";
import { DateInput } from "@/components/ui/date-input";
import { SaaSLineChart } from "@/components/staff/saas-line-chart";
import { useSystemAdminComprehensiveDashboard } from "@/features/dashboard/hooks";
import {
  useAdminOverview,
  useAdminUserAnalytics,
  useAdminContentSummary,
  useAdminChatActivity,
  useAdminPaymentAnalytics,
  useAdminSystemHealth,
  useAdminRevenueAnalytics,
  useAdminTierAnalytics,
  useAdminQuizAnalytics,
} from "@/features/admin/dashboard.hooks";
import { useAdminTokenAnalytics } from "@/features/admin/hooks";
import { useApiSchools } from "@/features/saas/hooks-api";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { ROUTES } from "@/constants/routes";
import { initialsOf } from "@/lib/utils/initials";

// ─── Scope ───────────────────────────────────────────────────────────────────

type ScopeOption = "ALL" | "B2C" | "B2B";

const SCOPE_OPTIONS: { value: ScopeOption; label: string; hint: string }[] = [
  { value: "ALL", label: "Tất cả", hint: "Toàn hệ thống" },
  { value: "B2C", label: "B2C · Khách lẻ", hint: "Khách hàng cá nhân, nội dung HistoryTalk" },
  { value: "B2B", label: "B2B · Trường học", hint: "Quản trị trường, giáo viên, học sinh, nội dung riêng của trường" },
];

/** Giá trị nội bộ của "Tất cả trường học" (Radix Select không nhận value rỗng). */
const ALL_SCHOOLS = "__all__";

const ROLE_LABELS: Record<string, string> = {
  CUSTOMER: "Khách hàng",
  SCHOOL_ADMIN: "Quản trị trường",
  TEACHER: "Giáo viên",
  SCHOOL_STUDENT: "Học sinh",
  CONTENT_ADMIN: "Quản trị nội dung",
  SYSTEM_ADMIN: "Quản trị hệ thống",
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtNum(n?: number | null): string {
  return (n ?? 0).toLocaleString("vi-VN");
}

function fmtDate(iso: string) {
  return formatVietnamDateTime(iso, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }, iso);
}

function formatVND(amount?: number) {
  if (amount === undefined || amount === null) return "0 đ";
  return amount.toLocaleString("vi-VN") + " đ";
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoISO(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Large pools (billions of tokens) do not fit a stat card, so show them as "3,55 tỷ" / "435,75 triệu". */
function formatTokenAmount(n: number): string {
  const fmt = (v: number) => v.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  if (n >= 1_000_000_000) return `${fmt(n / 1_000_000_000)} tỷ`;
  if (n >= 1_000_000) return `${fmt(n / 1_000_000)} triệu`;
  return n.toLocaleString("vi-VN");
}

function formatUptime(uptime: string | number | undefined | null): string {
  if (uptime === undefined || uptime === null || uptime === "") return "—";
  // The health endpoint sends "1d 2h 3m 4s"; the JVM metrics send plain seconds.
  const parts = typeof uptime === "string" ? uptime.match(/(\d+)\s*([dhms])/g) : null;
  const seconds = parts
    ? parts.reduce((sum, part) => {
        const [, n, unit] = part.match(/(\d+)\s*([dhms])/)!;
        return sum + Number(n) * { d: 86400, h: 3600, m: 60, s: 1 }[unit as "d" | "h" | "m" | "s"];
      }, 0)
    : parseFloat(String(uptime));
  if (isNaN(seconds)) return String(uptime);

  const d = Math.floor(seconds / (3600 * 24));
  const h = Math.floor((seconds % (3600 * 24)) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  if (d > 0) {
    return `${d} ngày ${h} giờ`;
  }
  if (h > 0) {
    return `${h} giờ ${m} phút`;
  }
  if (m > 0) {
    return `${m} phút ${s} giây`;
  }
  return `${s} giây`;
}

// ─── Skeleton ────────────────────────────────────────────────────────────────

function Skeleton({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={`animate-pulse rounded-sm bg-[var(--card-light-border)] ${className}`}
      style={style}
    />
  );
}

// ─── Health badge ─────────────────────────────────────────────────────────────

function HealthBadge({ status }: { status?: string }) {
  const s = (status ?? "").toUpperCase();
  if (s === "UP" || s === "HEALTHY" || s === "OK")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--status-success-bg)] px-3 py-1 text-xs font-bold text-[var(--status-success)]">
        <CheckCircle2Icon className="h-3.5 w-3.5" /> Online
      </span>
    );
  if (s === "DOWN" || s === "ERROR")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--status-danger-bg)] px-3 py-1 text-xs font-bold text-[var(--accent-danger)]">
        <XCircleIcon className="h-3.5 w-3.5" /> Offline
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--status-warning-bg)] px-3 py-1 text-xs font-bold text-[var(--status-warning)]">
      <AlertCircleIcon className="h-3.5 w-3.5" /> {status ?? "Unknown"}
    </span>
  );
}

// ─── Stat row ─────────────────────────────────────────────────────────────────

function StatRow({
  label,
  value,
  highlight = false,
  hint,
}: {
  label: string;
  value: string | number;
  highlight?: boolean;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-[var(--border-default)] last:border-0">
      <span className="flex items-center gap-1 text-xs text-[var(--content-muted)]" title={hint}>
        {label}
        {hint && <HelpCircleIcon className="h-3 w-3 opacity-60" aria-label={hint} />}
      </span>
      <span className={`text-xs font-bold ${highlight ? "text-[var(--accent-gold)]" : "text-[var(--content-heading)]"}`}>
        {typeof value === "number" ? value.toLocaleString("vi-VN") : value}
      </span>
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({
  title,
  value,
  sub,
  icon: Icon,
  color,
  loading = false,
}: {
  title: string;
  value: string | number;
  sub?: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  loading?: boolean;
}) {
  return (
    <Card
      // gap-0 py-0: the Card's default gap-6 py-6 made these stat cards tall with a big empty band.
      className="relative gap-0 overflow-hidden rounded-xl border py-0 shadow-none transition-colors duration-300 bg-[var(--bg-surface)] border-border-card"
    >
      <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0 pt-4">
        <span className="text-[13px] font-medium text-[var(--text-secondary)]">{title}</span>
        <span className="shrink-0" style={{ color }} aria-hidden="true">
          <Icon className="h-4 w-4" />
        </span>
      </CardHeader>
      <CardContent className="pb-4">
        {loading ? (
          <>
            <Skeleton className="h-8 w-24 mb-2" />
            <Skeleton className="h-3 w-32" />
          </>
        ) : (
          <>
            <div
              className="text-xl xl:text-[22px] font-bold tabular-nums text-[var(--content-heading)] leading-[1.2] truncate"
              title={String(value)}
            >
              {value}
            </div>
            {sub && <div className="mt-1.5 text-xs text-[var(--content-muted)]">{sub}</div>}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function orderStatusMeta(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "paid") return { label: "Đã thanh toán", color: "var(--status-success)" };
  if (normalized === "pending") return { label: "Đang chờ", color: "var(--status-warning)" };
  if (normalized === "cancelled") return { label: "Đã huỷ", color: "var(--text-muted)" };
  if (normalized === "expired") return { label: "Hết hạn", color: "var(--quest-quiz)" };
  if (normalized === "failed") return { label: "Thất bại", color: "var(--accent-danger)" };
  return { label: status, color: "var(--accent-blue)" };
}

export default function AdminDashboardPage() {
  const router = useRouter();

  // Date range state
  const [from, setFrom] = React.useState(daysAgoISO(13));
  const [to, setTo] = React.useState(todayISO());
  const [granularity, setGranularity] = React.useState<"day" | "week" | "month" | "year">("day");
  const isSameYear = from.slice(0, 4) === to.slice(0, 4);
  React.useEffect(() => {
    if (isSameYear && granularity === "year") {
      setGranularity("month");
    }
  }, [isSameYear, granularity]);
  // Phân khúc thống kê: BE tách B2C (khách lẻ / Global) và B2B (trường học / Local) — Sprint 10.
  const [scope, setScope] = React.useState<ScopeOption>("ALL");
  const isB2B = scope === "B2B";
  const isB2C = scope === "B2C";
  // Sprint 11: trong B2B có thể lọc riêng một trường. "" = tất cả trường → không gửi schoolId
  // (BE trả 400 với schoolId rỗng hoặc đi kèm B2C), nên chỉ lấy giá trị khi đang ở B2B.
  const [selectedSchoolId, setSelectedSchoolId] = React.useState(ALL_SCHOOLS);
  const activeSchoolId = isB2B && selectedSchoolId !== ALL_SCHOOLS ? selectedSchoolId : undefined;
  const isSchoolFiltered = !!activeSchoolId;
  const schoolParam = activeSchoolId ? { schoolId: activeSchoolId } : {};
  const changeScope = (next: ScopeOption) => {
    setScope(next);
    if (next !== "B2B") setSelectedSchoolId(ALL_SCHOOLS);
  };
  const { data: schoolPage, isLoading: schoolsLoading } = useApiSchools(
    { page: 0, size: 100, sortBy: "name", sortDirection: "asc" },
    isB2B,
  );
  const schoolOptions = [
    { value: ALL_SCHOOLS, label: "Tất cả trường học" },
    ...(schoolPage?.items ?? []).map((s) => ({ value: s.id, label: `${s.name} · ${s.schoolCode}` })),
  ];
  // Tab Global/Local cho card "Nhân vật Hot nhất" khi xem scope ALL.
  const [charTab, setCharTab] = React.useState<"global" | "local">("global");

  const rangeParams = { from, to, granularity, scope, ...schoolParam };
  const { data: overview, isLoading: ovLoading } = useAdminOverview({ scope, ...schoolParam });
  const { data: users, isLoading: usersLoading } = useAdminUserAnalytics(rangeParams);
  const { data: content, isLoading: contentLoading } = useAdminContentSummary({ scope, ...schoolParam });
  const { data: chat, isLoading: chatLoading } = useAdminChatActivity(rangeParams);
  const { data: payments, isLoading: paymentsLoading } = useAdminPaymentAnalytics(rangeParams);
  const { data: health, isLoading: healthLoading, refetch: refetchHealth } = useAdminSystemHealth();

  // New Analytics hooks
  const { data: revenue, isLoading: revenueLoading } = useAdminRevenueAnalytics(rangeParams);
  // /tiers chỉ áp dụng cho B2C (CUSTOMER) — BE không nhận scope.
  const { data: tiers, isLoading: tiersLoading } = useAdminTierAnalytics({ from, to, granularity });
  const { data: quiz, isLoading: quizLoading } = useAdminQuizAnalytics(rangeParams);
  // GET /system-admin/dashboard/tokens (Sprint 10): token used in the picked range, by scope.
  const { data: tokenAnalytics, isLoading: tokenAnalyticsLoading } = useAdminTokenAnalytics(rangeParams);
  // GET /admin/dashboard — token B2B/B2C, JVM chi tiet, tong quan nen tang.
  const { data: comprehensive, isLoading: comprehensiveLoading } = useSystemAdminComprehensiveDashboard();
  const tokenSummary = comprehensive?.tokenSummary;
  const jvm = comprehensive?.jvmHealth;
  const platform = comprehensive?.platformOverview;
  // Khi lọc một trường: quỹ & token của riêng trường (GET /admin/dashboard luôn là số liệu toàn nền tảng).
  const school = isSchoolFiltered ? overview?.schoolTokenOverview ?? null : null;

  const anyLoading =
    ovLoading ||
    usersLoading ||
    contentLoading ||
    chatLoading ||
    paymentsLoading ||
    healthLoading ||
    revenueLoading ||
    tiersLoading ||
    quizLoading;

  // Map user trend arrays for SaaSLineChart
  const datesList = (users?.trend ?? []).map((p) => p.date);
  const newUsersList = (users?.trend ?? []).map((p) => p.newUsers);
  const activeUsersList = (users?.trend ?? []).map((p) => p.activeUsers);

  // Map revenue trend arrays for SaaSLineChart
  const revDatesList = (revenue?.trend ?? []).map((p) => p.date);
  const revenueList = (revenue?.trend ?? []).map((p) => p.revenue);
  const paidOrdersList = (revenue?.trend ?? []).map((p) => p.paidOrders);

  const orderStatusRows = [
    { status: "paid", count: payments?.summary?.paidOrders ?? 0 },
    { status: "pending", count: payments?.summary?.pendingOrders ?? 0 },
    { status: "failed", count: payments?.summary?.failedOrders ?? 0 },
    { status: "cancelled", count: payments?.summary?.cancelledOrders ?? 0 },
    { status: "expired", count: payments?.summary?.expiredOrders ?? 0 },
  ];
  const totalOrders = payments?.summary?.totalOrders ?? 0;

  // % đóng góp theo gói: revenueByTier lọc theo from..to, còn summary.totalRevenue là toàn thời gian
  // → chia cho tổng revenueByTier để tổng % = 100%.
  const revenueByTier = revenue?.revenueByTier ?? [];
  const revenueByTierTotal = revenueByTier.reduce((sum, t) => sum + (t.revenue ?? 0), 0);
  const revenueByTierOrders = revenueByTier.reduce((sum, t) => sum + (t.paidOrders ?? 0), 0);
  // % hội viên theo gói: mẫu số là tổng hội viên B2C (free + paid), không phải tổng user toàn hệ thống.
  const tierUserTotal = (tiers?.summary.currentFreeUsers ?? 0) + (tiers?.summary.currentPaidUsers ?? 0);

  // Nhân vật hot: B2C → Global, B2B → Local, ALL → theo tab.
  const showLocalCharacters = isB2B || (!isB2C && charTab === "local");
  const topCharacters =
    (showLocalCharacters ? overview?.topLocalCharacters : overview?.topGlobalCharacters) ??
    overview?.topCharacters ??
    [];

  const b2bRoleRows = [
    { label: "Quản trị trường", count: overview?.roles.schoolAdmins ?? 0, color: "var(--status-success)" },
    { label: "Giáo viên", count: overview?.roles.teachers ?? 0, color: "var(--quest-quiz)" },
    { label: "Học sinh", count: overview?.roles.schoolStudents ?? 0, color: "var(--accent-blue)" },
  ];
  const b2bRoleTotal = b2bRoleRows.reduce((sum, r) => sum + r.count, 0);

  return (
    <StaffShell
      title="Tổng quan hệ thống"
      label="Quản trị"
      description="Tài chính, nội dung và tăng trưởng của HistoryTalk."
      icon={Gauge}
      accent="var(--accent-gold)"
    >
      <div className="space-y-6">

        {/* ── Scope selector: B2C / B2B ── */}
        <div className="flex flex-wrap items-center gap-3 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3">
          <SchoolIcon className="h-4 w-4 text-[var(--content-muted)] shrink-0" />
          <span className="text-xs font-semibold text-[var(--content-muted)] shrink-0">Phân khúc:</span>
          <div className="flex flex-wrap items-center gap-1">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                title={opt.hint}
                aria-pressed={scope === opt.value}
                onClick={() => changeScope(opt.value)}
                className={cn(
                  "rounded-sm px-3 py-1 text-[12px] font-bold transition-all duration-200",
                  scope === opt.value
                    ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                    : "bg-transparent text-[var(--content-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {isB2B ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[var(--content-muted)]">Trường:</span>
              <StaffFormSelect
                value={selectedSchoolId}
                onValueChange={setSelectedSchoolId}
                options={schoolOptions}
                placeholder={schoolsLoading ? "Đang tải trường…" : "Tất cả trường học"}
                searchable
                className="h-8 w-[18rem] text-xs"
              />
              {isSchoolFiltered && (
                <button
                  type="button"
                  onClick={() => setSelectedSchoolId(ALL_SCHOOLS)}
                  className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[12px] font-semibold text-[var(--content-muted)] hover:text-[var(--text-primary)]"
                >
                  <XIcon className="h-3 w-3" /> Bỏ lọc
                </button>
              )}
            </div>
          ) : (
            <span className="text-[12px] text-[var(--content-muted)]">
              {SCOPE_OPTIONS.find((o) => o.value === scope)?.hint}
            </span>
          )}
        </div>

        {/* ── Compact Server & JVM Status Strip ── */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-2 text-xs text-[var(--content-muted)]">
          <div className="flex items-center gap-2">
            <ServerIcon className="h-3.5 w-3.5 text-[var(--content-muted)]" />
            <span className="font-semibold text-[var(--content-heading)]">Máy chủ:</span>
            {healthLoading ? <Skeleton className="h-5 w-16" /> : <HealthBadge status={health?.status} />}
            {health?.aiServiceUp != null && (
              <>
                <span className="font-semibold text-[var(--content-heading)] ml-2">AI:</span>
                <HealthBadge status={health.aiServiceUp ? "UP" : "DOWN"} />
              </>
            )}
          </div>
          <span>
            Uptime: <strong className="text-[var(--content-heading)]">{formatUptime(health?.uptime ?? jvm?.uptimeSeconds)}</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <CpuIcon className="h-3.5 w-3.5 text-[var(--quest-quiz)]" />
            CPU JVM: <strong className="tabular-nums text-[var(--content-heading)]">{(jvm?.cpuUsagePercentage ?? 0).toFixed(1)}%</strong>
          </span>
          <span>
            RAM JVM:{" "}
            <strong className="tabular-nums text-[var(--content-heading)]">
              {(jvm?.memoryUsagePercentage ?? 0).toFixed(1)}%
            </strong>{" "}
            <span>({fmtNum(jvm?.usedMemoryMb)} / {fmtNum(jvm?.maxMemoryMb)} MB)</span>
          </span>
          <span>
            Threads: <strong className="tabular-nums text-[var(--content-heading)]">{fmtNum(jvm?.activeThreadCount)}</strong>
          </span>
          {health?.lastCheckedAt && (
            <span className="hidden xl:inline text-[12px]">Cập nhật: {fmtDate(health.lastCheckedAt)}</span>
          )}
          <button
            type="button"
            onClick={() => void refetchHealth()}
            className="ml-auto inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[12px] font-semibold text-[var(--content-muted)] hover:text-[var(--text-primary)]"
            title="Kiểm tra lại trạng thái máy chủ"
          >
            <RefreshCwIcon className={cn("h-3 w-3", healthLoading && "animate-spin")} />
            Làm mới
          </button>
        </div>

        {/* ── Trường đang lọc (Sprint 11) ── */}
        {isSchoolFiltered && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-sm border border-[var(--accent-blue)]/40 bg-[var(--accent-blue)]/5 px-4 py-3 text-xs">
            {ovLoading ? (
              <Skeleton className="h-5 w-64" />
            ) : !school ? (
              <span className="text-[var(--content-muted)]">Không tải được thông tin trường này.</span>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <SchoolIcon className="h-4 w-4 text-[var(--accent-blue)]" />
                  <span className="text-sm font-bold text-[var(--content-heading)]">{school.schoolName}</span>
                  <span className="text-[var(--content-muted)]">{school.schoolCode}</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[12px] font-bold",
                      school.status === "ACTIVE"
                        ? "bg-[var(--status-success)]/15 text-[var(--status-success)]"
                        : "bg-[var(--accent-danger)]/15 text-[var(--accent-danger)]",
                    )}
                  >
                    {school.status === "ACTIVE" ? "Đang hoạt động" : school.status}
                  </span>
                </div>
                <span className="text-[var(--content-muted)]">
                  Gói <strong className="text-[var(--content-heading)]">{school.packageType ?? "—"}</strong>
                  {school.subscriptionEndDate && <> · hết hạn <strong className="text-[var(--content-heading)]">{school.subscriptionEndDate}</strong></>}
                </span>
                <span className="text-[var(--content-muted)]">
                  <strong className="text-[var(--content-heading)]">{school.totalClassrooms}</strong> lớp ·{" "}
                  <strong className="text-[var(--content-heading)]">{school.totalTeachers}</strong> giáo viên ·{" "}
                  <strong className="text-[var(--content-heading)]">{school.totalStudents}</strong> học sinh
                </span>
                {school.pendingTokenBoostRequests > 0 && (
                  <span className="font-semibold text-[var(--status-warning)]">{school.pendingTokenBoostRequests} yêu cầu token đang chờ</span>
                )}
                <Link
                  href={ROUTES.STAFF.ADMIN.SCHOOL_DETAIL(school.schoolId)}
                  className="ml-auto inline-flex items-center gap-1 font-semibold text-[var(--accent-blue)] hover:underline"
                >
                  Chi tiết trường <ArrowRightIcon className="h-3 w-3" />
                </Link>
              </>
            )}
          </div>
        )}

        {/* ── Date range selector (controls all period-filtered KPIs & charts below) ── */}
        <div className="flex flex-wrap items-center gap-3 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3">
          <CalendarIcon className="h-4 w-4 text-[var(--content-muted)] shrink-0" />
          <span className="text-xs font-semibold text-[var(--content-muted)] shrink-0">Khoảng thời gian:</span>
          <div className="flex items-center gap-2">
            <DateInput
              value={from}
              max={to}
              onValueChange={(v) => v && setFrom(v)}
              wrapperClassName="w-[8.5rem]"
              className="w-full rounded-sm border border-[var(--card-light-border)] bg-transparent px-2 py-1 text-xs text-[var(--content-heading)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-gold)]"
            />
            <span className="text-xs text-[var(--content-muted)]">→</span>
            <DateInput
              value={to}
              min={from}
              max={todayISO()}
              onValueChange={(v) => v && setTo(v)}
              wrapperClassName="w-[8.5rem]"
              className="w-full rounded-sm border border-[var(--card-light-border)] bg-transparent px-2 py-1 text-xs text-[var(--content-heading)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-gold)]"
            />
          </div>
          <div className="flex items-center gap-1 ml-2">
            {(["day", "week", "month", "year"] as const).map((g) => {
              const yearDisabled = g === "year" && isSameYear;
              return (
                <button
                  key={g}
                  type="button"
                  disabled={yearDisabled}
                  title={yearDisabled ? "Chọn khoảng thời gian từ 2 năm trở lên để xem theo năm" : undefined}
                  aria-pressed={granularity === g}
                  onClick={() => setGranularity(g)}
                  className={cn(
                    "rounded-sm px-3 py-1 text-[12px] font-bold transition-all duration-200",
                    granularity === g
                      ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                      : yearDisabled
                        ? "cursor-not-allowed text-[var(--content-muted)] opacity-40"
                        : "bg-transparent text-[var(--content-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {g === "day" ? "Ngày" : g === "week" ? "Tuần" : g === "month" ? "Tháng" : "Năm"}
                </button>
              );
            })}
          </div>
          {anyLoading && (
            <div className="ml-auto h-4 w-4 animate-spin rounded-full border-2 border-[var(--accent-gold)] border-t-transparent" />
          )}
        </div>

        {/* ── Row 1: KPI cards (4-column balanced grid) ── */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title={
              isSchoolFiltered
                ? "Doanh thu nạp token trường"
                : isB2B
                  ? "Doanh thu B2B (Nạp quỹ PayOS)"
                  : isB2C
                    ? "Doanh thu B2C (Gói cá nhân)"
                    : "Tổng doanh thu PayOS (B2C + Top-up)"
            }
            value={formatVND(revenue?.summary.totalRevenue ?? 0)}
            icon={TrendingUpIcon}
            color="var(--accent-gold)"
            loading={revenueLoading}
            sub={
              // One "label … amount" row per figure, amounts right-aligned, so long numbers never wrap mid-sentence.
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 [&_dd]:text-right [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:text-[var(--content-heading)]">
                {([
                  ["Hôm nay", revenue?.summary.revenueToday ?? 0],
                  ["Tháng này", revenue?.summary.revenueThisMonth ?? 0],
                  ...(!isSchoolFiltered && revenue?.summary.b2cRevenue != null ? [
                    ["B2C", revenue.summary.b2cRevenue],
                    ["Nạp B2B", revenue.summary.b2bTopupRevenue ?? 0],
                    ...(revenue.summary.b2bApprovedContractValue ? [["Hợp đồng B2B", revenue.summary.b2bApprovedContractValue]] : []),
                  ] : []),
                  ...(revenue?.summary.estimatedAiCostVnd != null ? [["Chi phí AI ước tính", revenue.summary.estimatedAiCostVnd]] : []),
                ] as [string, number][]).map(([label, amount]) => (
                  <React.Fragment key={label}>
                    <dt>{label}</dt>
                    <dd>{formatVND(amount)}</dd>
                  </React.Fragment>
                ))}
              </dl>
            }
          />
          <KpiCard
            title="Đơn hàng thành công"
            value={`${fmtNum(revenue?.summary.paidOrders)} đơn`}
            icon={CheckCircle2Icon}
            color="var(--quest-quiz)"
            loading={revenueLoading}
            sub={
              <span className="flex flex-col gap-0.5">
                <span>Tổng đơn: <strong>{fmtNum(totalOrders)}</strong></span>
                {!isB2B && (
                  <span>Chuyển đổi (B2C): <strong>{(tiers?.summary.freeToPaidConversionRate ?? 0).toFixed(1)}%</strong></span>
                )}
              </span>
            }
          />
          <KpiCard
            title="Tổng người dùng"
            value={fmtNum(overview?.users.total)}
            icon={UsersIcon}
            color="var(--accent-blue)"
            loading={ovLoading}
            sub={
              <span className="flex flex-col gap-0.5">
                <span>Đang hoạt động: <strong className="text-[var(--status-success)]">{fmtNum(overview?.users.active)}</strong></span>
                <span>
                  <span className="text-[var(--status-success)] font-semibold">+{fmtNum(overview?.users.newToday)}</span> hôm nay ·{" "}
                  <span>+{fmtNum(overview?.users.newThisMonth)} tháng này</span>
                </span>
              </span>
            }
          />
          <KpiCard
            title="Điểm TB Quiz"
            value={`${(quiz?.summary.averageScorePercentage ?? 0).toFixed(1)}%`}
            icon={TrophyIcon}
            color="var(--status-success)"
            loading={quizLoading}
            sub={
              <span className="flex flex-col gap-0.5">
                <span>
                  Hoàn thành: <strong className="text-[var(--content-heading)]">{(quiz?.summary.completionRate ?? 0).toFixed(1)}%</strong>{" "}
                  ({fmtNum(quiz?.summary.completedSessions)}/{fmtNum(quiz?.summary.startedSessions)} lượt)
                </span>
                <span>
                  Tổng: <strong>{fmtNum(isSchoolFiltered ? quiz?.summary.totalQuizzes : platform?.totalQuizzes ?? quiz?.summary.totalQuizzes)}</strong> quiz
                </span>
              </span>
            }
          />
        </div>

        {/* ── Row 1b: Token KPI cards (strictly scope-aware) ── */}
        <div className={cn("grid grid-cols-1 gap-4", isSchoolFiltered || scope === "ALL" ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
          {isSchoolFiltered ? (
            <>
              <KpiCard
                title="Quỹ token trường"
                value={formatTokenAmount(school?.totalSchoolTokenQuota ?? 0)}
                icon={SchoolIcon}
                color="var(--accent-blue)"
                loading={ovLoading}
                sub={
                  <span className="flex flex-col gap-0.5">
                    <span>
                      Đã dùng <strong>{fmtNum(school?.tokensUsedTotal)}</strong> · còn{" "}
                      <strong>{fmtNum(school?.unallocatedTokenQuota)}</strong>
                    </span>
                    <span>
                      Gói <strong>{school?.packageType ?? "—"}</strong> · <strong>{fmtNum(school?.totalClassrooms)}</strong> lớp
                    </span>
                  </span>
                }
              />
              <KpiCard
                title="Token trường đã dùng"
                value={fmtNum(school?.tokensUsedTotal)}
                icon={CoinsIcon}
                color="var(--accent-gold)"
                loading={ovLoading}
                sub={
                  <span className="flex flex-col gap-0.5">
                    <span>
                      Học sinh <strong>{fmtNum(school?.tokensUsedByStudents)}</strong> ({(school?.studentTokenUsagePercentage ?? 0).toFixed(1)}%)
                    </span>
                    <span>
                      Giáo viên <strong>{fmtNum(school?.tokensUsedByTeachers)}</strong> ({(school?.teacherTokenUsagePercentage ?? 0).toFixed(1)}%)
                    </span>
                  </span>
                }
              />
            </>
          ) : isB2B ? (
            <KpiCard
              title="Quỹ token B2B"
              value={formatTokenAmount(tokenSummary?.totalTokensB2bAllocated ?? 0)}
              icon={SchoolIcon}
              color="var(--accent-blue)"
              loading={comprehensiveLoading}
              sub={
                <span className="flex flex-col gap-0.5">
                  <span>
                    Đã dùng <strong>{fmtNum(tokenSummary?.totalTokensB2bConsumed)}</strong> · còn{" "}
                    <strong>{fmtNum(tokenSummary?.totalTokensB2bRemainingInPools)}</strong>
                  </span>
                  <span>
                    Trường: <strong>{fmtNum(platform?.totalSchools)}</strong>
                    {platform?.activeSchools != null && <> · hoạt động <strong>{fmtNum(platform.activeSchools)}</strong></>}
                    {!!platform?.expiredSchools && <> · hết hạn <strong>{fmtNum(platform.expiredSchools)}</strong></>}
                  </span>
                </span>
              }
            />
          ) : isB2C ? (
            <KpiCard
              title="Token B2C đã dùng"
              value={fmtNum(tokenSummary?.totalTokensB2cConsumed)}
              icon={CoinsIcon}
              color="var(--accent-gold)"
              loading={comprehensiveLoading}
              sub={
                <span>
                  Hệ thống từ trước tới nay: <strong>{fmtNum(tokenSummary?.totalTokensSystemConsumed)}</strong>
                </span>
              }
            />
          ) : (
            <>
              <KpiCard
                title="Quỹ token B2B"
                value={formatTokenAmount(tokenSummary?.totalTokensB2bAllocated ?? 0)}
                icon={SchoolIcon}
                color="var(--accent-blue)"
                loading={comprehensiveLoading}
                sub={
                  <span className="flex flex-col gap-0.5">
                    <span>
                      Đã dùng <strong>{fmtNum(tokenSummary?.totalTokensB2bConsumed)}</strong> · còn{" "}
                      <strong>{fmtNum(tokenSummary?.totalTokensB2bRemainingInPools)}</strong>
                    </span>
                    <span>
                      Trường: <strong>{fmtNum(platform?.totalSchools)}</strong>
                      {platform?.activeSchools != null && <> · hoạt động <strong>{fmtNum(platform.activeSchools)}</strong></>}
                      {!!platform?.expiredSchools && <> · hết hạn <strong>{fmtNum(platform.expiredSchools)}</strong></>}
                    </span>
                  </span>
                }
              />
              <KpiCard
                title="Token B2C đã dùng"
                value={fmtNum(tokenSummary?.totalTokensB2cConsumed)}
                icon={CoinsIcon}
                color="var(--accent-gold)"
                loading={comprehensiveLoading}
                sub={<span>Tổng tích lũy khách lẻ</span>}
              />
            </>
          )}
          <KpiCard
            title={`${isSchoolFiltered ? "Token trường" : isB2B ? "Token B2B" : isB2C ? "Token B2C" : "Token"} trong kỳ (${from.slice(8, 10)}/${from.slice(5, 7)} – ${to.slice(8, 10)}/${to.slice(5, 7)})`}
            value={fmtNum(tokenAnalytics?.summary?.totalTokens)}
            icon={FlameIcon}
            color="var(--accent-danger)"
            loading={tokenAnalyticsLoading}
            sub={
              isSchoolFiltered ? (
                <span>
                  Prompt <strong>{fmtNum(tokenAnalytics?.summary?.promptTokens)}</strong> · trả lời{" "}
                  <strong>{fmtNum(tokenAnalytics?.summary?.completionTokens)}</strong>
                </span>
              ) : (
                <span>
                  Toàn hệ thống từ trước tới nay: <strong>{fmtNum(tokenSummary?.totalTokensSystemConsumed)}</strong>
                </span>
              )
            }
          />
        </div>

        {/* ── Row 3: Trend charts ── */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* User trend */}
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <BarChart3Icon className="h-4 w-4 text-accent-blue" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Xu hướng người dùng
                </CardTitle>
              </div>
              <CardDescription className="text-xs">Người dùng mới & đang hoạt động theo {granularity === "day" ? "ngày" : granularity === "week" ? "tuần" : granularity === "month" ? "tháng" : "năm"}</CardDescription>
            </CardHeader>
            <CardContent className="pt-2 px-5 pb-4 border-t border-[var(--border-default)]">
              {usersLoading ? (
                <div className="flex items-end gap-1.5 h-[180px]">
                  {[60, 80, 50, 90, 70, 45, 85, 65, 75, 55].map((h, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
                      <div className="w-full flex items-end" style={{ height: "130px" }}>
                        <Skeleton className="w-full rounded-t-[2px]" style={{ height: `${h}%` }} />
                      </div>
                      <Skeleton className="h-2 w-full" />
                    </div>
                  ))}
                </div>
              ) : datesList.length > 0 ? (
                <SaaSLineChart
                  dates={datesList}
                  series={[
                    {
                      label: "Người dùng mới",
                      data: newUsersList,
                      color: "var(--accent-blue)",
                      gradientId: "gradUserNew",
                      valueFormatter: (v) => `${v.toLocaleString("vi-VN")} người`,
                    },
                    {
                      label: "Đang hoạt động",
                      data: activeUsersList,
                      color: "var(--status-success)",
                      gradientId: "gradUserActive",
                      valueFormatter: (v) => `${v.toLocaleString("vi-VN")} người`,
                    },
                  ]}
                />
              ) : (
                <div className="flex h-[150px] items-center justify-center text-xs text-[var(--content-muted)]">
                  Không có dữ liệu trong khoảng thời gian này
                </div>
              )}
            </CardContent>
          </Card>

          {/* Revenue trend */}
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <TrendingUpIcon className="h-4 w-4 text-[var(--status-warning)]" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Xu hướng Doanh thu & Đơn hàng
                </CardTitle>
              </div>
              <CardDescription className="text-xs">Doanh thu và lượng đơn thanh toán thành công theo {granularity === "day" ? "ngày" : granularity === "week" ? "tuần" : granularity === "month" ? "tháng" : "năm"}</CardDescription>
            </CardHeader>
            <CardContent className="pt-2 px-5 pb-4 border-t border-[var(--border-default)]">
              {revenueLoading ? (
                <div className="flex items-end gap-1.5 h-[180px]">
                  {[40, 75, 55, 85, 65, 90, 50, 70, 80, 60].map((h, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
                      <div className="w-full flex items-end" style={{ height: "130px" }}>
                        <Skeleton className="w-full rounded-t-[2px]" style={{ height: `${h}%` }} />
                      </div>
                      <Skeleton className="h-2 w-full" />
                    </div>
                  ))}
                </div>
              ) : revDatesList.length > 0 ? (
                <SaaSLineChart
                  dates={revDatesList}
                  series={[
                    {
                      label: "Doanh thu (VND)",
                      data: revenueList,
                      color: "var(--accent-gold)",
                      gradientId: "gradRevenue",
                      valueFormatter: (v) => formatVND(v),
                    },
                    {
                      label: "Đơn hàng thành công",
                      data: paidOrdersList,
                      color: "var(--quest-quiz)",
                      gradientId: "gradOrders",
                      valueFormatter: (v) => `${v.toLocaleString("vi-VN")} đơn`,
                    },
                  ]}
                />
              ) : (
                <div className="flex h-[150px] items-center justify-center text-xs text-[var(--content-muted)]">
                  Không có dữ liệu trong khoảng thời gian này
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── Row 4: Advanced Subscriptions & Revenue Analytics ── */}
        <div className={cn("grid grid-cols-1 gap-6", isB2B ? "lg:grid-cols-2" : "lg:grid-cols-3")}>

          {/* B2B: phân bổ người dùng trường học (thay cho 2 card gói dịch vụ chỉ áp dụng B2C) */}
          {isB2B && (
            <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <SchoolIcon className="h-4 w-4 text-accent-blue" />
                  <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                    Người dùng trường học
                  </CardTitle>
                </div>
                <CardDescription className="text-xs">Phân bổ tài khoản B2B theo vai trò</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5 border-t border-[var(--border-default)] pt-4">
                {ovLoading ? (
                  Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)
                ) : (
                  <>
                    {b2bRoleRows.map((r) => {
                      const pct = b2bRoleTotal > 0 ? Math.round((r.count / b2bRoleTotal) * 100) : 0;
                      return (
                        <div key={r.label}>
                          <div className="flex justify-between text-xs font-semibold mb-1">
                            <span className="text-[var(--content-muted)]">{r.label}</span>
                            <span className="text-[var(--content-heading)]">
                              {r.count.toLocaleString("vi-VN")}{" "}
                              <span className="text-[var(--content-muted)] font-normal text-[12px]">({pct}%)</span>
                            </span>
                          </div>
                          <div className="h-2 bg-[var(--card-light-border)] overflow-hidden">
                            <div className="h-full transition-all duration-700" style={{ width: `${pct}%`, background: r.color }} />
                          </div>
                        </div>
                      );
                    })}
                    <div className="pt-2 border-t border-[var(--border-default)]">
                      <StatRow label={isSchoolFiltered ? "Tổng tài khoản của trường" : "Tổng tài khoản B2B"} value={b2bRoleTotal} highlight />
                      <StatRow label="Doanh thu nạp token" value={formatVND(revenue?.summary.totalRevenue ?? 0)} />
                      <StatRow label="Giá trị đơn trung bình" value={formatVND(revenue?.summary.averageOrderValue ?? 0)} />
                      {revenue?.summary.estimatedAiCostVnd != null && (
                        <StatRow label="Chi phí AI ước tính" value={formatVND(revenue.summary.estimatedAiCostVnd)} />
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {/* Revenue by Tier Progress — chỉ B2C (scope=B2B trả revenueByTier rỗng) */}
          {!isB2B && (
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <CrownIcon className="h-4 w-4 text-[var(--status-warning)]" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Doanh thu theo Gói dịch vụ
                </CardTitle>
              </div>
              <CardDescription className="text-xs">Tỷ trọng tính trong khoảng thời gian đang lọc</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 border-t border-[var(--border-default)] pt-4">
              {revenueLoading ? (
                Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)
              ) : (
                <>
                  <div className="space-y-3.5">
                    {revenueByTier.length === 0 && (
                      <div className="text-xs text-[var(--content-muted)]">Không có doanh thu gói trong khoảng thời gian này</div>
                    )}
                    {revenueByTier.map((t) => {
                      const pct = revenueByTierTotal > 0 ? Math.round((t.revenue / revenueByTierTotal) * 100) : 0;
                      return (
                        <div key={t.tierId}>
                          <div className="flex justify-between text-xs font-semibold mb-1">
                            <span className="text-[var(--content-muted)]">{t.tierTitle}</span>
                            <span className="text-[var(--content-heading)]">
                              {formatVND(t.revenue)}{" "}
                              <span className="text-[var(--content-muted)] font-normal text-[12px]">
                                ({pct}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2 bg-[var(--card-light-border)] overflow-hidden">
                            <div
                              className="h-full transition-all duration-700"
                              style={{
                                width: `${pct}%`,
                                background: t.tierTitle.toLowerCase().includes("pro")
                                  ? "var(--accent-gold)"
                                  : t.tierTitle.toLowerCase().includes("plus")
                                    ? "var(--quest-quiz)"
                                    : "var(--accent-blue)",
                              }}
                            />
                          </div>
                          <div className="flex justify-between text-[12px] text-[var(--content-muted)] mt-0.5">
                            <span>Đơn hàng: {t.paidOrders} đơn</span>
                            <span>Giá trị trung bình: {t.paidOrders > 0 ? formatVND(Math.round(t.revenue / t.paidOrders)) : "0 đ"}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-2 border-t border-[var(--border-default)]">
                    <StatRow label="Doanh thu trong kỳ" value={formatVND(revenueByTierTotal)} />
                    <StatRow
                      label="Giá trị đơn trung bình (kỳ)"
                      value={revenueByTierOrders > 0 ? formatVND(Math.round(revenueByTierTotal / revenueByTierOrders)) : "0 đ"}
                    />
                    <StatRow
                      label="Giá trị đơn trung bình (toàn thời gian)"
                      value={formatVND(revenue?.summary.averageOrderValue ?? 0)}
                    />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
          )}

          {/* Tier Subscriptions usage — chỉ B2C (CUSTOMER) */}
          {!isB2B && (
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <UsersIcon className="h-4 w-4 text-accent-blue" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Phân tích Hội viên
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 border-t border-[var(--border-default)] pt-4">
              {tiersLoading ? (
                Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)
              ) : (
                <>
                  <div className="space-y-3">
                    {(tiers?.usersByTier ?? []).map((t) => {
                      const pct = tierUserTotal > 0 ? Math.round(((t.users ?? 0) / tierUserTotal) * 100) : 0;
                      return (
                        <div key={t.tierId}>
                          <div className="flex justify-between text-xs font-semibold mb-1">
                            <span className="text-[var(--content-muted)]">{t.tierTitle}</span>
                            <span className="text-[var(--content-heading)]">
                              {(t.users ?? 0).toLocaleString("vi-VN")}{" "}
                              <span className="text-[var(--content-muted)] font-normal text-[12px]">
                                ({pct}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2 bg-[var(--card-light-border)] overflow-hidden">
                            <div
                              className="h-full transition-all duration-700"
                              style={{
                                width: `${pct}%`,
                                background: t.tierTitle.toLowerCase().includes("pro")
                                  ? "var(--accent-gold)"
                                  : t.tierTitle.toLowerCase().includes("plus")
                                    ? "var(--quest-quiz)"
                                    : "var(--accent-blue)",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-2 border-t border-[var(--border-default)]">
                    <StatRow label="Gói hoạt động" value={tiers?.summary.activeTiers ?? 0} />
                    <StatRow label="Hội viên trả phí" value={tiers?.summary.currentPaidUsers ?? 0} />
                    <StatRow label="Hội viên miễn phí" value={tiers?.summary.currentFreeUsers ?? 0} />
                    <StatRow label="Đăng ký còn hạn" value={tiers?.summary.activeSubscriptions ?? 0} />
                    <StatRow label="Sắp hết hạn (3 ngày)" value={tiers?.summary.expiringSoonSubscriptions ?? 0} />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
          )}

          {/* Orders status & Details */}
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <CreditCardIcon className="h-4 w-4 text-[var(--quest-quiz)]" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Trạng thái đơn hàng
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="border-t border-[var(--border-default)] pt-4 space-y-4">
              {paymentsLoading ? (
                Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)
              ) : (
                orderStatusRows.map((row) => {
                  const meta = orderStatusMeta(row.status);
                  const pct = totalOrders > 0 ? Math.round((row.count / totalOrders) * 100) : 0;
                  return (
                    <div key={row.status}>
                      <div className="flex justify-between text-xs font-semibold mb-1">
                        <span className="text-[var(--content-muted)]">{meta.label}</span>
                        <span className="text-[var(--content-heading)]">{row.count.toLocaleString("vi-VN")} <span className="text-[var(--content-muted)] font-normal text-[12px]">({pct}%)</span></span>
                      </div>
                      <div className="h-1.5 bg-[var(--card-light-border)] overflow-hidden">
                        <div
                          className="h-full transition-all duration-700"
                          style={{ width: `${pct}%`, background: meta.color }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
              <div className="pt-2 border-t border-[var(--border-default)]">
                <StatRow label="Tổng đơn hàng" value={totalOrders} highlight />
                <StatRow label="Giao dịch thành công" value={payments?.summary?.successfulTransactions ?? 0} />
                <StatRow label="Giao dịch thất bại" value={payments?.summary?.failedTransactions ?? 0} />
              </div>
            </CardContent>
          </Card>

        </div>

        {/* ── Row 4b: Token theo vai trò & lớp — chỉ khi lọc một trường (GET /tokens?schoolId) ── */}
        {isSchoolFiltered && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CoinsIcon className="h-4 w-4 text-[var(--accent-gold)]" />
                  <CardTitle className="text-base font-semibold text-[var(--content-heading)]">Token theo vai trò</CardTitle>
                </div>
                <CardDescription className="text-xs">Trong khoảng thời gian đang lọc</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5 border-t border-[var(--border-default)] pt-4">
                {tokenAnalyticsLoading ? (
                  Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)
                ) : (tokenAnalytics?.tokenUsageByRole ?? []).length === 0 ? (
                  <div className="text-xs text-[var(--content-muted)]">Chưa dùng token trong khoảng này</div>
                ) : (
                  (tokenAnalytics?.tokenUsageByRole ?? []).map((r) => {
                    const pctVal = r.usagePercentage ?? 0;
                    return (
                      <div key={r.role}>
                        <div className="mb-1 flex justify-between text-xs font-semibold">
                          <span className="text-[var(--content-muted)]">
                            {ROLE_LABELS[r.role] ?? r.role} · {r.users.toLocaleString("vi-VN")} người
                          </span>
                          <span className="text-[var(--content-heading)]">
                            {r.totalTokens.toLocaleString("vi-VN")} <span className="text-[12px] font-normal text-[var(--content-muted)]">({pctVal.toFixed(1)}%)</span>
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden bg-[var(--card-light-border)]">
                          <div
                            className="h-full transition-all duration-700"
                            style={{ width: `${Math.min(100, pctVal)}%`, background: r.role === "TEACHER" ? "var(--quest-quiz)" : "var(--accent-blue)" }}
                          />
                        </div>
                        <div className="mt-0.5 text-[12px] text-[var(--content-muted)]">Định mức ngày: {r.defaultDailyQuota.toLocaleString("vi-VN")}</div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none lg:col-span-2">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <SchoolIcon className="h-4 w-4 text-accent-blue" />
                  <CardTitle className="text-base font-semibold text-[var(--content-heading)]">Lớp dùng nhiều token nhất</CardTitle>
                </div>
                <CardDescription className="text-xs">Top 5 lớp của trường</CardDescription>
              </CardHeader>
              <CardContent className="border-t border-[var(--border-default)] pt-2">
                {tokenAnalyticsLoading ? (
                  Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="my-2 h-9 w-full" />)
                ) : (tokenAnalytics?.topClassroomsByTokenUsage ?? []).length === 0 ? (
                  <div className="py-4 text-xs text-[var(--content-muted)]">Chưa có lớp nào dùng token</div>
                ) : (
                  <ul className="divide-y divide-[var(--border-default)]">
                    {(tokenAnalytics?.topClassroomsByTokenUsage ?? []).map((c, i) => (
                      <li key={c.classroomId} className="flex items-center gap-3 py-2.5 text-xs">
                        <span className="w-4 shrink-0 text-center font-bold text-[var(--content-muted)]">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-[var(--content-heading)]">
                            {c.className}
                            {c.gradeLevel != null && <span className="font-normal text-[var(--content-muted)]"> · Khối {c.gradeLevel}</span>}
                          </p>
                          <p className="truncate text-[12px] text-[var(--content-muted)]">
                            {c.teacherName ?? "Chưa có giáo viên"} · {c.studentCount} học sinh
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-bold text-[var(--content-heading)]">{c.tokensUsedTotal.toLocaleString("vi-VN")}</p>
                          <p className="text-[12px] text-[var(--content-muted)]">
                            {(c.percentageOfSchoolUsage ?? 0).toFixed(1)}% trường · hôm nay {c.tokensUsedToday.toLocaleString("vi-VN")}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── Row 5: Nhân vật hot + Quiz analytics (stacked) & Content summary ── */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">

          <div className="flex flex-col gap-6 lg:col-span-2">
            {/* Top nhân vật hot */}
            <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FlameIcon className="h-4 w-4 text-[var(--accent-gold)]" />
                    <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                      Nhân vật Hot nhất
                    </CardTitle>
                  </div>
                  {scope === "ALL" ? (
                    <div className="flex items-center gap-1">
                      {(["global", "local"] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          aria-pressed={charTab === tab}
                          onClick={() => setCharTab(tab)}
                          className={cn(
                            "rounded-sm px-2.5 py-0.5 text-[12px] font-bold transition-all duration-200",
                            charTab === tab
                              ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                              : "bg-transparent text-[var(--content-muted)] hover:text-[var(--text-primary)]"
                          )}
                        >
                          {tab === "global" ? "HistoryTalk" : "Trường học"}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="rounded-sm border border-[var(--card-light-border)] px-2 py-0.5 text-[12px] font-bold text-[var(--content-muted)]">
                      {isB2B ? "Trường học" : "HistoryTalk"}
                    </span>
                  )}
                </div>
                <CardDescription className="text-xs">
                  {showLocalCharacters
                    ? "Nhân vật do các trường tạo được trò chuyện nhiều nhất"
                    : "Nhân vật HistoryTalk được trò chuyện nhiều nhất"}
                </CardDescription>
              </CardHeader>
              <CardContent className="border-t border-[var(--border-default)] pt-4">
                {ovLoading ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <Skeleton key={i} className="h-24 w-full rounded-sm" />
                    ))}
                  </div>
                ) : topCharacters.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {topCharacters.map((c, idx) => {
                      const rank = idx + 1;
                      const rankColor =
                        rank === 1 ? "var(--accent-gold)" : rank === 2 ? "var(--text-tertiary)" : rank === 3 ? "var(--accent-bronze)" : "var(--content-muted)";
                      return (
                        <div
                          key={c.characterId}
                          className="relative flex items-center gap-3 py-2 pl-3"
                        >
                          <span
                            className="absolute left-0 top-0 z-10 flex h-6 w-6 items-center justify-center rounded-sm text-[12px] font-extrabold text-white"
                            style={{ background: rankColor }}
                          >
                            {rank}
                          </span>
                          <div
                            className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border"
                            style={{ borderColor: "var(--card-light-border)", background: "var(--card-light-border)" }}
                          >
                            {isValidUrl(c.imageUrl) ? (
                              <Image src={c.imageUrl!} alt={c.name} fill className="object-cover" sizes="48px" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-sm font-bold" style={{ color: "var(--content-subtle)" }}>
                                {initialsOf(c.name)}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold text-[var(--content-heading)]" title={c.name}>
                              {c.name}
                            </div>
                            {c.title && (
                              <div className="truncate text-[12px] text-[var(--content-muted)]" title={c.title}>
                                {c.title}
                              </div>
                            )}
                            <div className="mt-1 flex items-center gap-1.5">
                              <MessageSquareIcon className="h-3 w-3 text-[var(--accent-gold)]" />
                              <span className="text-xs font-extrabold text-[var(--content-heading)]">
                                {c.totalMessages.toLocaleString("vi-VN")}
                              </span>
                              <span className="text-[12px] text-[var(--content-muted)]">tin nhắn</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex h-[80px] items-center justify-center text-xs text-[var(--content-muted)]">
                    Chưa có dữ liệu trò chuyện
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Quiz Performance Analytics */}
            <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <TrophyIcon className="h-4 w-4 text-[var(--status-warning)]" />
                  <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                    Quiz Đang Hot
                  </CardTitle>
                </div>
                <CardDescription className="text-xs">Đánh giá kết quả học tập và các câu hỏi học viên thường xuyên trả lời sai</CardDescription>
              </CardHeader>
              <CardContent className="border-t border-[var(--border-default)] pt-4 space-y-4">
                {quizLoading ? (
                  Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Left Column: Stats & Top Quizzes */}
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <span className="text-xs font-medium text-[var(--content-muted)]">Tổng số Quiz</span>
                          <div className="text-lg font-bold text-[var(--content-heading)] mt-0.5">{(quiz?.summary.totalQuizzes ?? 0).toLocaleString("vi-VN")}</div>
                          <div className="text-[12px] text-[var(--content-muted)] mt-0.5">Đã xuất bản: {quiz?.summary.publishedQuizzes ?? 0}</div>
                        </div>
                        <div>
                          <span className="text-xs font-medium text-[var(--content-muted)]">Tỷ lệ hoàn thành</span>
                          <div className="text-lg font-bold text-[var(--status-success)] mt-0.5">{(quiz?.summary.completionRate ?? 0).toFixed(1)}%</div>
                          <div className="text-[12px] text-[var(--content-muted)] mt-0.5">Hoàn thành: {quiz?.summary.completedSessions ?? 0}/{quiz?.summary.startedSessions ?? 0} lượt</div>
                        </div>
                      </div>

                      <div>
                        <h2 className="text-sm font-semibold text-[var(--content-heading)] mb-2">Bộ đề được làm nhiều nhất</h2>
                        <div className="divide-y divide-[var(--border-default)] max-h-[170px] overflow-y-auto pr-1">
                          {(quiz?.topQuizzes ?? []).slice(0, 3).map((q) => (
                            <div key={q.quizId} className="py-2 flex items-center justify-between text-xs">
                              <div className="truncate max-w-[70%]">
                                <div className="font-bold text-[var(--content-heading)] truncate" title={q.title}>{q.title}</div>
                              </div>
                              <div className="text-right text-[12px]">
                                <div>Đã làm: <strong className="text-[var(--content-heading)]">{q.completedSessions}/{q.startedSessions} lượt</strong></div>
                                <div>Đạt trung bình: <strong className="text-[var(--status-warning)]">{q.averageScorePercentage.toFixed(1)}%</strong></div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Right Column: Top Wrong Questions */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-1.5 mb-1">
                        <HelpCircleIcon className="h-4 w-4 text-[var(--accent-danger)]" />
                        <h2 className="text-sm font-semibold text-[var(--content-heading)]">Câu hỏi hay sai nhất</h2>
                      </div>
                      <div className="divide-y divide-[var(--border-default)] max-h-[250px] overflow-y-auto pr-1">
                        {(quiz?.topWrongQuestions ?? []).slice(0, 3).map((q) => (
                          <div key={q.questionId} className="py-2.5 first:pt-0 text-xs flex flex-col gap-1">
                            <div className="font-medium text-[var(--content-heading)] line-clamp-2">
                              {q.questionContent || q.questionId}
                            </div>
                            <div className="flex justify-between items-center text-[12px] text-[var(--content-muted)]">
                              <span>Quiz: <strong className="text-[var(--content-heading)] truncate max-w-[120px] inline-block align-bottom">{q.quizTitle}</strong></span>
                              <span className="text-[var(--accent-danger)] font-bold">Tỷ lệ sai: {q.wrongRate.toFixed(1)}% ({q.wrongAnswers}/{q.totalAnswers})</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Content summary */}
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <BookOpenIcon className="h-4 w-4 text-accent-blue" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Kho nội dung
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="border-t border-[var(--border-default)] pt-1 divide-y divide-[var(--border-default)]">
              {contentLoading ? (
                Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-sm" />)
              ) : (
                <>
                  {/* Historical Contexts */}
                  <div className="py-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[13px] font-semibold text-[var(--accent-gold)]">
                        Sự kiện lịch sử {isB2B ? "(Trường học)" : "(HistoryTalk)"}
                      </span>
                      <span className="text-lg font-bold tabular-nums text-[var(--content-heading)]">{(content?.historicalContexts.total ?? 0).toLocaleString("vi-VN")}</span>
                    </div>
                    <div className="flex gap-3 text-[12px] text-[var(--content-muted)]">
                      <span>Xuất bản: <strong className="text-[var(--content-heading)]">{content?.historicalContexts.published ?? 0}</strong></span>
                      <span>Hoạt động: <strong className="text-[var(--content-heading)]">{content?.historicalContexts.active ?? 0}</strong></span>
                    </div>
                  </div>

                  {/* Characters */}
                  <div className="py-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[13px] font-semibold text-[var(--quest-quiz)]">
                        Nhân vật {isB2B ? "(Trường học)" : "(HistoryTalk)"}
                      </span>
                      <span className="text-lg font-bold tabular-nums text-[var(--content-heading)]">{(content?.characters.total ?? 0).toLocaleString("vi-VN")}</span>
                    </div>
                    <div className="flex gap-3 text-[12px] text-[var(--content-muted)]">
                      <span>Xuất bản: <strong className="text-[var(--content-heading)]">{content?.characters.published ?? 0}</strong></span>
                      <span>Hoạt động: <strong className="text-[var(--content-heading)]">{content?.characters.active ?? 0}</strong></span>
                    </div>
                  </div>

                  {/* Documents */}
                  <div className="py-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[13px] font-semibold text-accent-blue">Tài liệu</span>
                      <span className="text-lg font-bold tabular-nums text-[var(--content-heading)]">{(content?.documents.total ?? 0).toLocaleString("vi-VN")}</span>
                    </div>
                    <div className="text-[12px] text-[var(--content-muted)]">
                      Hoạt động: <strong className="text-[var(--content-heading)]">{content?.documents.active ?? 0}</strong>
                    </div>
                  </div>

                  {/* Local content (B2B) — chỉ hiển thị riêng khi xem toàn hệ thống */}
                  {scope === "ALL" && (content?.localHistoricalContexts || content?.localCharacters) && (
                    <div className="py-3">
                      <div className="flex items-center gap-1.5 mb-2">
                        <SchoolIcon className="h-3.5 w-3.5 text-[var(--content-muted)]" />
                        <span className="text-[13px] font-semibold text-[var(--content-heading)]">Nội dung Trường học</span>
                      </div>
                      {[
                        { label: "Sự kiện lịch sử", data: content?.localHistoricalContexts },
                        { label: "Nhân vật", data: content?.localCharacters },
                      ].map((row) => (
                        <div key={row.label} className="flex items-center justify-between py-1 text-[12px] text-[var(--content-muted)]">
                          <span>{row.label}</span>
                          <span>
                            <strong className="text-[var(--content-heading)]">{(row.data?.total ?? 0).toLocaleString("vi-VN")}</strong>
                            {" · "}xuất bản <strong className="text-[var(--content-heading)]">{row.data?.published ?? 0}</strong>
                            {" · "}hoạt động <strong className="text-[var(--content-heading)]">{row.data?.active ?? 0}</strong>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── Row 6: Role distribution (when !isB2B), Chat statistics & Alerts/Reconciliation ── */}
        <div className={cn("grid grid-cols-1 gap-6", isB2B ? "lg:grid-cols-2" : "lg:grid-cols-3")}>

          {/* Role distribution (hidden on B2B since Row 4 already shows Trường học roles) */}
          {!isB2B && (
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <UsersIcon className="h-4 w-4 text-[var(--status-success)]" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Phân bổ vai trò
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 border-t border-[var(--border-default)] pt-4">
              {usersLoading ? (
                Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)
              ) : (
                <>
                  <div className="space-y-2">
                    {(users?.byRole ?? []).map((r) => {
                      const total = users?.summary.total ?? 1;
                      const pct = total > 0 ? Math.round((r.count / total) * 100) : 0;
                      return (
                        <div key={r.role}>
                          <div className="flex justify-between text-[12px] font-semibold mb-0.5">
                            <span className="text-[var(--content-muted)]">{ROLE_LABELS[r.role] ?? r.role}</span>
                            <span className="text-[var(--content-heading)]">{r.count.toLocaleString("vi-VN")} ({pct}%)</span>
                          </div>
                          <div className="h-1.5 bg-[var(--card-light-border)] overflow-hidden">
                            <div
                              className="h-full transition-all duration-700"
                              style={{
                                width: `${pct}%`,
                                background: r.role.toLowerCase().includes("system")
                                  ? "var(--status-success)"
                                  : r.role.toLowerCase().includes("content")
                                    ? "var(--quest-quiz)"
                                    : "var(--accent-blue)",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-2 border-t border-[var(--border-default)]">
                    <StatRow label="Hoạt động gần đây" value={users?.summary.recentlyActive ?? 0} />
                    <StatRow label="Đã xoá" value={users?.summary.deleted ?? 0} />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
          )}

          {/* Chat activity details */}
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <MessagesSquareIcon className="h-4 w-4 text-[var(--quest-quiz)]" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Thống kê Hội thoại Chat
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-1 border-t border-[var(--border-default)] pt-4">
              {chatLoading ? (
                Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)
              ) : (
                <>
                  <StatRow label="Tổng phiên chat" value={chat?.summary.sessions ?? 0} highlight />
                  <StatRow label="Tổng tin nhắn" value={chat?.summary.messages ?? 0} />
                  <StatRow label="Phiên mới hôm nay" value={chat?.summary.sessionsToday ?? 0} />
                  <StatRow label="Tin nhắn mới hôm nay" value={chat?.summary.messagesToday ?? 0} />
                </>
              )}
            </CardContent>
          </Card>

          {/* Operational alerts & quick reconciliation */}
          <Card className="rounded-xl bg-[var(--bg-surface)] border-border-card shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <ActivityIcon className="h-4 w-4 text-[var(--accent-gold)]" />
                <CardTitle className="text-base font-semibold text-[var(--content-heading)]">
                  Cảnh báo & Đối soát nhanh
                </CardTitle>
              </div>
              <CardDescription className="text-xs">Theo dõi trường học và giao dịch cần chú ý</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 border-t border-[var(--border-default)] pt-4">
              <div>
                <StatRow
                  label="Trường đang hoạt động / hết hạn"
                  value={`${fmtNum(platform?.activeSchools)} / ${fmtNum(platform?.expiredSchools)}`}
                  highlight={!!platform?.expiredSchools}
                />
                <StatRow label="Đơn hàng đang chờ" value={payments?.summary?.pendingOrders ?? 0} />
                <StatRow label="Giao dịch thất bại" value={payments?.summary?.failedTransactions ?? 0} />
              </div>
              <div className="space-y-1.5 pt-1">
                {[
                  { href: ROUTES.STAFF.ADMIN.SCHOOLS, label: "Trường & School Admin", icon: SchoolIcon, color: "text-accent-blue" },
                  { href: ROUTES.STAFF.ADMIN.PAYMENT_HISTORY, label: "Lịch sử giao dịch", icon: CreditCardIcon, color: "text-[var(--accent-gold)]" },
                  { href: ROUTES.STAFF.ADMIN.SUBSCRIPTIONS, label: "Gói dịch vụ", icon: CrownIcon, color: "text-[var(--status-success)]" },
                ].map(({ href, label, icon: NavIcon, color }) => (
                  <Button
                    key={href}
                    variant="outline"
                    className="w-full justify-between h-9 rounded-sm px-3 hover:bg-[var(--card-light-hover)] border-[var(--card-light-border)] bg-transparent cursor-pointer text-xs"
                    onClick={() => router.push(href)}
                  >
                    <span className="flex items-center gap-2 font-medium text-[var(--content-heading)]">
                      <NavIcon className={cn("h-3.5 w-3.5", color)} />
                      {label}
                    </span>
                    <ArrowRightIcon className="h-3.5 w-3.5 opacity-50" />
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

        </div>

      </div>
    </StaffShell>
  );
}
