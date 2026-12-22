"use client";

import * as React from "react";
import Image from "next/image";
import {
  BookOpen,
  CalendarDays,
  Coins,
  MessageSquare,
  MessagesSquare,
  Users,
} from "lucide-react";

import { StaffStatCard, StaffStatsGrid } from "@/components/staff/staff-stat-card";
import { SaaSLineChart } from "@/components/staff/saas-line-chart";
import { Panel, SectionHeading, formatNumber } from "@/components/saas/saas-ui";
import { Skeleton } from "@/components/ui/skeleton";
import { DateInput } from "@/components/ui/date-input";
import { isValidUrl } from "@/lib/utils/url";
import { cn } from "@/lib/utils/cn";
import {
  useSchoolChatActivity,
  useSchoolContentSummary,
  useSchoolOverview,
  useSchoolTokenAnalytics,
  useSchoolUserAnalytics,
} from "@/features/dashboard/hooks";
import type { SchoolDashboardRangeParams } from "@/services/analytics-dashboard.service";
import { initialsOf } from "@/lib/utils/initials";

/**
 * Thống kê mức độ sử dụng toàn trường (GET /school-admin/dashboard/*).
 * Đã tinh gọn để tránh lặp lại với TokenHero và bảng Xếp hạng phía trên.
 */

type Granularity = NonNullable<SchoolDashboardRangeParams["granularity"]>;

const GRANULARITY_LABELS: Record<Granularity, string> = { day: "Ngày", week: "Tuần", month: "Tháng", year: "Năm" };

function isoDaysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function Rows({ n, h = "h-8" }: { n: number; h?: string }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: n }).map((_, i) => (
        <Skeleton key={i} className={cn(h, "w-full")} />
      ))}
    </div>
  );
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-xs text-content-muted">{children}</p>;
}

export function SchoolAnalyticsSection() {
  const [from, setFrom] = React.useState(isoDaysAgo(13));
  const [to, setTo] = React.useState(isoDaysAgo(0));
  const [granularity, setGranularity] = React.useState<Granularity>("day");
  const isSameYear = from.slice(0, 4) === to.slice(0, 4);
  React.useEffect(() => {
    if (isSameYear && granularity === "year") {
      setGranularity("month");
    }
  }, [isSameYear, granularity]);
  const range = { from, to, granularity };

  const overview = useSchoolOverview();
  const users = useSchoolUserAnalytics(range);
  const content = useSchoolContentSummary();
  const chat = useSchoolChatActivity(range);
  const tokens = useSchoolTokenAnalytics(range);

  const anyFetching = [overview, users, content, chat, tokens].some((q) => q.isFetching);
  const unit = GRANULARITY_LABELS[granularity].toLowerCase();
  const show = (q: { isPending: boolean; isError: boolean }, v: number | undefined) =>
    q.isPending ? "…" : q.isError || v === undefined ? "—" : formatNumber(v);

  const ov = overview.data;
  const tk = tokens.data;
  const activeRate7d =
    users.isPending
      ? "…"
      : users.isError || !users.data.summary.total
        ? "—"
        : `${((users.data.summary.recentlyActive / users.data.summary.total) * 100).toFixed(1)}%`;

  // Biểu đồ token & tin nhắn: hai API cùng from/to/granularity nên cùng mốc thời gian.
  const tokenDates = (tk?.trend ?? []).map((p) => p.date);
  const messagesByDate = new Map((chat.data?.trend ?? []).map((p) => [p.date, p.messages]));

  const topCharacters = ov?.topLocalCharacters ?? ov?.topCharacters ?? [];

  return (
    <div className="space-y-6">
      <SectionHeading
        title="Mức độ sử dụng toàn trường"
        description="Hoạt động AI và nội dung của trường theo thời gian."
      />

      {/* ── Khoảng thời gian ── */}
      <div className="flex flex-wrap items-center gap-3 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3">
        <CalendarDays className="h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
        <span className="shrink-0 text-xs font-semibold text-content-muted">Khoảng thời gian:</span>
        <div className="flex items-center gap-2">
          <DateInput
            value={from}
            max={to}
            onValueChange={(v) => v && setFrom(v)}
            wrapperClassName="w-[8.5rem]"
            className="w-full rounded-sm border border-[var(--card-light-border)] bg-transparent px-2 py-1 text-xs text-content-heading focus:outline-none focus:ring-1 focus:ring-[var(--accent-gold)]"
          />
          <span className="text-xs text-content-muted">→</span>
          <DateInput
            value={to}
            min={from}
            max={isoDaysAgo(0)}
            onValueChange={(v) => v && setTo(v)}
            wrapperClassName="w-[8.5rem]"
            className="w-full rounded-sm border border-[var(--card-light-border)] bg-transparent px-2 py-1 text-xs text-content-heading focus:outline-none focus:ring-1 focus:ring-[var(--accent-gold)]"
          />
        </div>
        <div className="flex items-center gap-1">
          {(Object.keys(GRANULARITY_LABELS) as Granularity[]).map((g) => {
            const yearDisabled = g === "year" && isSameYear;
            return (
              <button
                key={g}
                type="button"
                disabled={yearDisabled}
                title={yearDisabled ? "Chọn khoảng thời gian từ 2 năm trở lên để xem theo năm" : undefined}
                onClick={() => setGranularity(g)}
                aria-pressed={granularity === g}
                className={cn(
                  "rounded-sm px-3 py-1 text-[12px] font-bold transition-colors",
                  granularity === g
                    ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                    : yearDisabled
                      ? "cursor-not-allowed text-content-muted opacity-40"
                      : "text-content-muted hover:text-[var(--text-primary)]",
                )}
              >
                {GRANULARITY_LABELS[g]}
              </button>
            );
          })}
        </div>
        {anyFetching && <span className="ml-auto h-4 w-4 animate-spin rounded-full border-2 border-[var(--accent-gold)] border-t-transparent" />}
      </div>

      {/* ── KPI ── */}
      <StaffStatsGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <StaffStatCard
          label="Tỷ lệ hoạt động (7 ngày)"
          value={activeRate7d}
          icon={<Users className="h-5 w-5" />}
          tone="green"
        />
        <StaffStatCard
          label="Token dùng trong kỳ"
          value={show(tokens, tk?.summary.totalTokens)}
          icon={<Coins className="h-5 w-5" />}
          tone="gold"
        />
        <StaffStatCard
          label="Tin nhắn AI trong kỳ"
          value={show(chat, chat.data?.summary.messages)}
          icon={<MessagesSquare className="h-5 w-5" />}
          tone="blue"
        />
        <StaffStatCard
          label="Phiên hội thoại trong kỳ"
          value={show(chat, chat.data?.summary.sessions)}
          icon={<MessageSquare className="h-5 w-5" />}
          tone="amber"
        />
      </StaffStatsGrid>

      {/* ── Xu hướng ── */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <SectionHeading title="Người dùng hoạt động" description={`Số tài khoản có hoạt động theo ${unit}.`} />
          {users.isPending ? (
            <Skeleton className="h-[190px] w-full" />
          ) : users.isError ? (
            <EmptyLine>Chưa tải được xu hướng người dùng.</EmptyLine>
          ) : (
            <SaaSLineChart
              dates={(users.data.trend ?? []).map((p) => p.date)}
              series={[
                {
                  label: "Đang hoạt động",
                  data: (users.data.trend ?? []).map((p) => p.activeUsers),
                  color: "var(--status-success)",
                  gradientId: "schoolUserActive",
                  valueFormatter: (v) => `${formatNumber(v)} người`,
                },
              ]}
            />
          )}
        </Panel>

        <Panel>
          <SectionHeading title="Xu hướng token & tin nhắn" description={`Token tiêu thụ và số tin nhắn chat theo ${unit}.`} />
          {tokens.isPending ? (
            <Skeleton className="h-[190px] w-full" />
          ) : tokens.isError ? (
            <EmptyLine>Chưa tải được xu hướng token.</EmptyLine>
          ) : (
            <SaaSLineChart
              dates={tokenDates}
              series={[
                {
                  label: "Token",
                  data: (tk?.trend ?? []).map((p) => p.totalTokens),
                  color: "var(--accent-gold)",
                  gradientId: "schoolTokenTrend",
                  valueFormatter: (v) => `${formatNumber(v)} token`,
                },
                {
                  label: "Tin nhắn",
                  data: tokenDates.map((d) => messagesByDate.get(d) ?? 0),
                  color: "var(--quest-quiz)",
                  gradientId: "schoolMessageTrend",
                  valueFormatter: (v) => `${formatNumber(v)} tin`,
                },
              ]}
            />
          )}
        </Panel>
      </div>

      {/* ── Nhân vật hot & Kho nội dung của trường ── */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel>
          <SectionHeading title="Nhân vật được trò chuyện nhiều nhất" description="Chỉ tính nhân vật do giáo viên của trường tạo." />
          {overview.isPending ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
          ) : topCharacters.length === 0 ? (
            <EmptyLine>Chưa có cuộc trò chuyện nào với nhân vật của trường.</EmptyLine>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {topCharacters.map((c, idx) => (
                <div key={c.characterId} className="relative flex items-center gap-3 py-2 pl-3">
                  <span
                    className="absolute left-0 top-0 z-10 grid h-6 w-6 place-items-center rounded-sm text-[12px] font-extrabold text-white"
                    style={{ background: idx === 0 ? "var(--accent-gold)" : idx === 1 ? "var(--text-tertiary)" : idx === 2 ? "var(--accent-bronze)" : "var(--content-muted)" }}
                  >
                    {idx + 1}
                  </span>
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border border-[var(--card-light-border)] bg-[var(--card-light-border)]">
                    {isValidUrl(c.imageUrl) ? (
                      <Image src={c.imageUrl!} alt={c.name} fill className="object-cover" sizes="48px" />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-sm font-bold text-content-muted">{initialsOf(c.name)}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-content-heading" title={c.name}>{c.name}</p>
                    {c.title && <p className="truncate text-[12px] text-content-muted">{c.title}</p>}
                    <p className="mt-1 flex items-center gap-1.5 text-[12px] text-content-muted">
                      <MessageSquare className="h-3 w-3 text-[var(--accent-gold)]" aria-hidden="true" />
                      <b className="text-xs text-content-heading">{formatNumber(c.totalMessages)}</b> tin nhắn
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <SectionHeading title="Kho nội dung của trường" />
          {content.isPending ? (
            <Rows n={3} h="h-16" />
          ) : content.isError ? (
            <EmptyLine>Chưa tải được kho nội dung.</EmptyLine>
          ) : (
            <div className="divide-y divide-[var(--border-default)]">
              {[
                { label: "Sự kiện lịch sử", data: content.data.historicalContexts, tone: "text-[var(--accent-gold)]" },
                { label: "Nhân vật", data: content.data.characters, tone: "text-[var(--quest-quiz)]" },
              ].map((row) => (
                <div key={row.label} className={cn("py-3", row.tone)}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[13px] font-semibold">{row.label}</span>
                    <span className="text-lg font-bold tabular-nums text-content-heading">{formatNumber(row.data.total)}</span>
                  </div>
                  <p className="flex gap-3 text-[12px] text-content-muted">
                    <span>Xuất bản: <b className="text-content-heading">{formatNumber(row.data.published)}</b></span>
                    <span>Hoạt động: <b className="text-content-heading">{formatNumber(row.data.active)}</b></span>
                  </p>
                </div>
              ))}
              <div className="py-3 text-accent-blue">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold"><BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> Tài liệu</span>
                  <span className="text-lg font-bold tabular-nums text-content-heading">{formatNumber(content.data.documents.total)}</span>
                </div>
                <p className="text-[12px] text-content-muted">Hoạt động: <b className="text-content-heading">{formatNumber(content.data.documents.active)}</b></p>
              </div>
            </div>
          )}
        </Panel>
      </div>

    </div>
  );
}
