"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, ArrowRight, CalendarRange, Coins, CreditCard, School as SchoolIcon, Zap } from "lucide-react";

import { ROUTES } from "@/constants/routes";

import { Panel, SectionHeading, TokenBar, formatDate, formatNumber } from "@/components/saas/saas-ui";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";
import { useApiTokenQuota } from "@/features/saas/hooks-api";
import { PACKAGE_SHORT_LABELS, SCHOOL_STATUS_LABELS } from "@/features/saas/admin-schools";
import { TOKEN_PURCHASE_HREF, poolLevel } from "@/features/saas/school-pool";
import type { SchoolAdminDashboard } from "@/services/analytics-dashboard.service";
import type { SchoolTokenQuota } from "@/services/school.service";
import { ErrorBlock, PackageBadge } from "./shared";
import { RenewSubscriptionButton } from "./billing";

/** School header (name, code, package) from GET /school-admin/token-quota. */
export function SchoolHeader({ quota }: { quota: SchoolTokenQuota }) {
  return (
    <Panel className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <SchoolIcon className="h-6 w-6 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
        <div className="min-w-0">
          <p className="archive-title is-plain text-xl">{quota.schoolName}</p>
          <p className="text-xs text-content-muted">Mã trường: {quota.schoolCode}</p>
        </div>
      </div>
      <PackageBadge packageType={quota.packageType} />
    </Panel>
  );
}

function QuotaFigure({ label, value, tone, hint }: { label: string; value: number; tone?: "gold" | "jade"; hint?: string }) {
  return (
    <div
      className={cn(
        "space-y-1 border-l-2 pl-3",
        tone === "gold" ? "border-[var(--gold-leaf)]" : tone === "jade" ? "border-[var(--jade)]" : "border-[var(--border-strong)]",
      )}
    >
      <p className="text-[13px] font-semibold text-[var(--text-tertiary)]">{label}</p>
      <p className="text-2xl font-bold tabular-nums text-content-heading">{formatNumber(value)}</p>
      {hint && <p className="text-xs text-content-muted">{hint}</p>}
    </div>
  );
}

/**
 * Empty or nearly empty shared pool: what stops working, and a link to buy more tokens through PayOS.
 * Nothing when the pool is fine.
 */
export function PoolAlert({ quota }: { quota: SchoolTokenQuota }) {
  const total = Math.max(0, quota.totalSchoolTokenQuota);
  const remaining = Math.max(0, quota.unallocatedTokenQuota);
  const level = poolLevel(total, remaining);
  if (level !== "empty" && level !== "danger") return null;
  const empty = level === "empty";
  return (
    <div
      role={empty ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-3 rounded-sm border px-4 py-3 sm:flex-row sm:items-center",
        empty
          ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]"
          : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]",
      )}
    >
      <AlertTriangle
        className={cn("hidden h-5 w-5 shrink-0 sm:block", empty ? "text-[var(--accent-danger)]" : "text-[var(--status-warning)]")}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 space-y-0.5 text-sm">
        <p className={cn("font-semibold", empty ? "text-[var(--accent-danger)]" : "text-[var(--status-warning)]")}>
          {empty ? "Quỹ token của trường đã hết" : `Quỹ token sắp hết, còn ${formatNumber(remaining)} token`}
        </p>
        <p className="text-content-text">
          {empty
            ? "Học sinh và giáo viên tạm thời không dùng được trò chuyện AI, và các yêu cầu xin thêm token không duyệt được. Quiz, tài liệu, bài tập vẫn dùng bình thường."
            : "Khi quỹ về 0, cả trường sẽ không dùng được trò chuyện AI cho đến khi được nạp thêm."}{" "}
          Trường có thể mua thêm token qua PayOS, token được cộng ngay sau khi thanh toán.
        </p>
      </div>
      <Link
        href={TOKEN_PURCHASE_HREF}
        className={cn("shrink-0 self-start sm:self-center", empty ? "btn-crimson" : "btn-line")}
      >
        <CreditCard className="h-4 w-4" aria-hidden="true" /> Mua thêm token
      </Link>
    </div>
  );
}

/**
 * Shared pool of the school year (Sprint 7): every student chat is deducted from it directly, so
 * "used" = total − remaining. Nothing is handed out to students in advance.
 */
export function QuotaSummary({ quota }: { quota: SchoolTokenQuota }) {
  const total = Math.max(0, quota.totalSchoolTokenQuota);
  const remaining = Math.max(0, quota.unallocatedTokenQuota);
  const used = Math.max(0, total - remaining);
  const pct = total > 0 ? (used / total) * 100 : 0;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <QuotaFigure label="Tổng quỹ năm học" value={total} hint="Gói + nạp thêm + bảo lưu" />
        <QuotaFigure label="Đã sử dụng" value={used} tone="gold" />
        <QuotaFigure label="Còn lại trong quỹ chung" value={remaining} tone="jade" />
      </div>
      <div className="space-y-1.5">
        <TokenBar used={used} quota={total} className="h-3" />
        <p className={cn("text-xs tabular-nums", pct >= 85 || remaining <= 0 ? "text-[var(--accent-danger)]" : "text-content-muted")}>
          Đã dùng {pct.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% quỹ token của năm học
        </p>
      </div>
      <PoolAlert quota={quota} />
    </div>
  );
}

export function QuotaSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Đang tải hạn mức token">
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
      <Skeleton className="h-3 w-full" />
    </div>
  );
}

/** Self-loading quota panel used on the dashboard and the tokens page. */
export function QuotaPanel({ title = "Quỹ token chung của trường", footer }: { title?: string; footer?: ReactNode }) {
  const q = useApiTokenQuota();
  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading
          title={title}
          description="Toàn bộ token của trường nằm trong một quỹ chung. Học sinh chat tới đâu trừ thẳng vào quỹ tới đó, trong giới hạn hạn mức mỗi ngày."
        />
        {q.data && <PackageBadge packageType={q.data.packageType} />}
      </div>
      {q.isPending ? (
        <QuotaSkeleton />
      ) : q.isError ? (
        <ErrorBlock error={q.error} fallback="Không tải được quỹ token của trường." onRetry={() => void q.refetch()} />
      ) : (
        <QuotaSummary quota={q.data} />
      )}
      {footer}
    </Panel>
  );
}

/**
 * Khoi chinh cua tong quan truong: quy token nam hoc la thu quan trong nhat nen dat len dau,
 * gop luon goi nam hoc (quy thuoc ve goi) va cac chi so token phu.
 */
export function TokenHero({ quota, dash }: { quota: SchoolTokenQuota; dash?: SchoolAdminDashboard }) {
  const total = Math.max(0, quota.totalSchoolTokenQuota);
  const remaining = Math.max(0, quota.unallocatedTokenQuota);
  const used = Math.max(0, total - remaining);
  const pct = total > 0 ? (used / total) * 100 : 0;
  const level = poolLevel(total, remaining);
  const end = dash?.subscriptionEndDate;
  const left = end ? daysUntil(end) : null;
  const pending = dash?.pendingTokenBoostRequests ?? 0;
  const daily = dash?.defaultDailyStudentQuota;
  const teacherDaily = dash?.defaultDailyTeacherQuota;
  const students = dash?.totalStudents ?? 0;
  // Truong hop xau nhat: moi hoc sinh dung het han muc moi ngay.
  const worstDays = daily && students ? Math.floor(remaining / (daily * students)) : null;
  const inMay = new Date().getMonth() === 4;
  const showRenewalCta = Boolean(dash && (dash.renewedForNextYear || inMay || (left != null && left <= 31)));

  return (
    <section
      aria-label="Quỹ token năm học"
      className="overflow-hidden rounded-xl border border-border-card bg-[var(--bg-surface)] shadow-[var(--shadow-soft)]"
    >
      <div className="flex flex-col gap-3 border-b border-[var(--border-default)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <SchoolIcon className="h-6 w-6 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="archive-title is-plain truncate text-xl">{quota.schoolName}</p>
            <p className="text-xs text-content-muted">Mã trường: {quota.schoolCode}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PackageBadge packageType={quota.packageType} />
          {dash?.status && (
            <span className="rounded-sm bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-success)]">
              {SCHOOL_STATUS_LABELS[dash.status] ?? dash.status}
              {left != null && left >= 0 && ` · còn ${formatNumber(left)} ngày`}
            </span>
          )}
        </div>
      </div>

      <div className="grid gap-6 px-5 py-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-[12px] font-semibold text-content-muted">
            <Coins className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" /> Token còn lại trong quỹ năm học
          </p>
          <p
            className={cn(
              "text-[40px] font-bold leading-none tracking-tight tabular-nums sm:text-[48px]",
              level === "danger" || level === "empty" ? "text-[var(--accent-danger)]" : level === "warn" ? "text-[var(--status-warning)]" : "text-[var(--jade)]",
            )}
          >
            {formatNumber(remaining)}
          </p>
          <TokenBar used={used} quota={total} className="h-3" />
          <p className="text-sm tabular-nums text-content-muted">
            Đã dùng <b className="text-content-heading">{formatNumber(used)}</b> / {formatNumber(total)} token (
            {pct.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%)
          </p>
          {worstDays != null && (
            <p className="text-xs text-content-muted">
              {left != null && left > 0 && worstDays >= left ? (
                "Với hạn mức hiện tại, quỹ đủ dùng đến hết năm học."
              ) : left == null && worstDays > 365 ? (
                "Với hạn mức hiện tại, quỹ đủ dùng dài hạn."
              ) : (
                <>
                  Nếu cả {formatNumber(students)} học sinh dùng hết {formatNumber(daily ?? 0)} token mỗi ngày, quỹ còn đủ khoảng{" "}
                  <b className="text-content-heading">{formatNumber(worstDays)} ngày</b>.
                </>
              )}
            </p>
          )}
          <PoolAlert quota={quota} />
        </div>

        <div className="grid content-start gap-3 sm:grid-cols-3 lg:grid-cols-1">
          <MiniStat
            icon={Activity}
            label="Học sinh / giáo viên đã dùng"
            value={dash ? `${formatNumber(dash.tokensUsedByStudents)} / ${formatNumber(dash.tokensUsedByTeachers ?? 0)}` : "…"}
          />
          <MiniStat
            icon={Coins}
            label="Hạn mức HS / GV / ngày"
            value={
              daily != null
                ? `${formatNumber(daily)} / ${teacherDaily != null ? formatNumber(teacherDaily) : "—"}`
                : "…"
            }
          />
          <Link
            href={ROUTES.SCHOOL.TOKENS}
            className={cn(
              "flex items-center gap-3 rounded-sm border px-3 py-2.5 motion-safe:transition-colors",
              pending > 0
                ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] hover:border-[var(--status-warning)]"
                : "border-[var(--border-default)] hover:border-[var(--text-primary)]",
            )}
          >
            <Zap className={cn("h-4 w-4 shrink-0", pending > 0 ? "text-[var(--status-warning)]" : "text-content-muted")} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-content-muted">Yêu cầu xin thêm token</span>
              <span className="text-xl font-bold tabular-nums text-content-heading">{formatNumber(pending)}</span>
              <span className="ml-1.5 text-xs text-content-muted">{pending > 0 ? "đang chờ duyệt" : "không có yêu cầu"}</span>
            </span>
            {pending > 0 && <span className="text-xs font-bold text-[var(--status-warning)]">Duyệt →</span>}
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-[var(--border-default)] bg-[var(--bg-elevated)] px-5 py-3 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <CalendarRange className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
            Gói năm học{" "}
            <b className="text-content-heading">
              {dash?.subscriptionStartDate && end ? `${formatDate(dash.subscriptionStartDate)} – ${formatDate(end)}` : "—"}
            </b>
          </span>
          <span>
            Năm học tới:{" "}
            <b className={dash?.renewedForNextYear ? "text-[var(--status-success)]" : "text-content-heading"}>
              {dash?.renewedForNextYear
                ? `Đã gia hạn${dash.nextPackageType ? ` · ${PACKAGE_SHORT_LABELS[dash.nextPackageType]}` : ""}`
                : "Chưa gia hạn"}
            </b>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-3">
          {showRenewalCta && dash && <RenewSubscriptionButton dash={dash} className="min-h-9 px-3 text-xs" />}
          <Link href={ROUTES.SCHOOL.TOKENS} className="archive-link">
            Hạn mức ngày, mua thêm &amp; yêu cầu token <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </span>
        {showRenewalCta && dash && !dash.renewedForNextYear && (
          <p className={cn("w-full text-xs", inMay ? "text-[var(--status-warning)]" : "text-content-muted")}>
            Gia hạn được trong tháng 5 hoặc trong 31 ngày trước khi gói hết hạn; khi gói mới bắt đầu, 20% token còn dư được bảo lưu. Quá ngày
            hết hạn mà chưa gia hạn, tài khoản của trường bị khóa.
          </p>
        )}
      </div>
    </section>
  );
}

/** Mot dong tom tat quy (trang Han muc token): chi tiet day du o Tong quan truong. */
export function PoolStrip() {
  const q = useApiTokenQuota();
  if (q.isPending) return <Skeleton className="h-14 w-full" />;
  if (q.isError) return <ErrorBlock error={q.error} fallback="Không tải được quỹ token của trường." onRetry={() => void q.refetch()} />;
  const total = Math.max(0, q.data.totalSchoolTokenQuota);
  const remaining = Math.max(0, q.data.unallocatedTokenQuota);
  const level = poolLevel(total, remaining);
  return (
    <div className="space-y-3">
    <div className="flex flex-col gap-3 rounded-lg border border-border-card bg-[var(--bg-surface)] px-4 py-3 sm:flex-row sm:items-center">
      <Coins className="hidden h-5 w-5 shrink-0 text-[var(--accent-gold)] sm:block" aria-hidden="true" />
      <p className="shrink-0 text-sm">
        Quỹ chung còn{" "}
        <b
          className={cn(
            "text-lg font-bold tabular-nums",
            level === "empty" || level === "danger" ? "text-[var(--accent-danger)]" : level === "warn" ? "text-[var(--status-warning)]" : "text-[var(--jade)]",
          )}
        >
          {formatNumber(remaining)}
        </b>
        <span className="text-content-muted"> / {formatNumber(total)} token</span>
      </p>
      <TokenBar used={total - remaining} quota={total} className="h-2 sm:flex-1" />
      <Link href={ROUTES.SCHOOL.HOME} className="archive-link shrink-0">
        Chi tiết quỹ &amp; gói năm học <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
    <PoolAlert quota={q.data} />
    </div>
  );
}

function MiniStat({ icon: Icon, label, value }: { icon: typeof Coins; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-sm border border-[var(--border-default)] px-3 py-2.5">
      <Icon className="h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
      <span>
        <span className="block text-[13px] font-semibold text-content-muted">{label}</span>
        <span className="text-xl font-bold tabular-nums text-content-heading">{value}</span>
      </span>
    </div>
  );
}

/** Days until `date` (yyyy-MM-dd), negative once passed. */
function daysUntil(date: string) {
  const end = new Date(`${date}T23:59:59`);
  return Math.ceil((end.getTime() - Date.now()) / 86_400_000);
}

/** School year subscription (01/09 – 31/05) and the May renewal, from GET /school-admin/dashboard. */
export function SubscriptionSummary({ data }: { data: SchoolAdminDashboard }) {
  const end = data.subscriptionEndDate;
  const left = end ? daysUntil(end) : null;
  const inMay = new Date().getMonth() === 4;
  return (
    <div className="space-y-3">
      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <dt className="text-[13px] font-semibold text-[var(--text-tertiary)]">Năm học của gói</dt>
          <dd className="flex items-center gap-2 font-semibold text-content-heading">
            <CalendarRange className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
            {data.subscriptionStartDate && end ? `${formatDate(data.subscriptionStartDate)} – ${formatDate(end)}` : "—"}
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-[13px] font-semibold text-[var(--text-tertiary)]">Trạng thái</dt>
          <dd className="font-semibold text-content-heading">
            {data.status ? SCHOOL_STATUS_LABELS[data.status] ?? data.status : "—"}
            {left != null && left >= 0 && <span className="font-normal text-content-muted"> · còn {formatNumber(left)} ngày</span>}
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-[13px] font-semibold text-[var(--text-tertiary)]">Năm học tới</dt>
          <dd className="font-semibold text-content-heading">
            {data.renewedForNextYear
              ? `Đã gia hạn${data.nextPackageType ? ` · ${PACKAGE_SHORT_LABELS[data.nextPackageType]}` : ""}`
              : "Chưa gia hạn"}
          </dd>
        </div>
      </dl>
      {!data.renewedForNextYear && (
        <p className={cn("text-xs", inMay ? "text-[var(--status-warning)]" : "text-content-muted")}>
          Gia hạn được trong tháng 5 hoặc trong 31 ngày trước khi gói hết hạn; khi gói mới bắt đầu, 20% token còn dư được bảo lưu. Quá ngày hết
          hạn mà chưa gia hạn, toàn bộ tài khoản của trường bị khóa.
        </p>
      )}
    </div>
  );
}
