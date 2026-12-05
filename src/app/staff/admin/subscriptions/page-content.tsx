"use client";

import * as React from "react";
import {
  CreditCard,
  Pencil,
  CheckCircle,
  XCircle,
  Coins,
  Calendar,
  CircleDollarSign,
  Package,
} from "lucide-react";

import { StaffShell } from "@/components/staff/staff-shell";
import { StaffStatCard, StaffStatsGrid } from "@/components/staff/staff-stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils/cn";
import { FetchingBadge } from "@/components/commons/fetching-indicator";
import {
  useAdminUpdateTier,
  useTierCatalog,
  type AdminTier,
  type CreateTierPayload,
} from "@/features/admin/tier.hooks";
import { MembershipTierManager } from "@/components/staff/membership-tier-manager";
import { FEATURE_CODES } from "@/services/admin.tier.service";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatVND(amount: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
}

const EMPTY_FORM: CreateTierPayload = {
  title: "",
  amount: 0,
  noMonth: 1,
  limitedToken: 0,
  isActive: true,
};

function getTierStyleClasses(title: string) {
  const lower = title.toLowerCase();
  if (lower.includes("pro") || lower.includes("premium")) {
    return {
      card: "border-border-card",
      iconBg: "bg-[var(--accent-gold-active-bg)] border-accent-gold/30",
      icon: "text-[var(--accent-gold)]",
    };
  }
  if (lower.includes("plus") || lower.includes("standard")) {
    return {
      card: "border-border-card",
      iconBg: "bg-accent-blue/10 border-accent-blue/25",
      icon: "text-accent-blue",
    };
  }
  return {
    card: "border-border-card",
    iconBg: "bg-[var(--status-neutral-bg)] border-[var(--status-neutral-border)]",
    icon: "text-[var(--text-tertiary)]",
  };
}

// ─── Tier Card Component ──────────────────────────────────────────────────────

interface TierCardProps {
  tier: AdminTier;
  onEdit: (tier: AdminTier) => void;
}

function TierCard({ tier, onEdit }: TierCardProps) {
  const styles = getTierStyleClasses(tier.title);
  return (
    <div
      className={cn("relative rounded-sm border p-6 flex flex-col gap-5 transition-colors duration-200 bg-[var(--bg-surface)]", styles.card)}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={cn("w-10 h-10 rounded-sm flex items-center justify-center shrink-0 border", styles.iconBg)}
          >
            <CreditCard className={cn("w-5 h-5", styles.icon)} />
          </div>
          <div>
            <h3 className="text-base font-bold text-content-heading">
              {tier.title}
            </h3>
          </div>
        </div>

        {/* Active badge */}
        {tier.isActive ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] font-bold shrink-0 bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success)] animate-pulse" />
            Hoạt động
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] font-bold shrink-0 bg-[var(--status-neutral-bg)] text-[var(--text-tertiary)] border border-[var(--status-neutral-border)]">
            <XCircle className="w-3 h-3" />
            Tạm dừng
          </span>
        )}
      </div>

      {/* Divider */}
      <div className="border-t border-[var(--border-default)]" />

      {/* Stats grid */}
      <div className="grid grid-cols-3 gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <CircleDollarSign className="w-3.5 h-3.5 text-accent-gold" />
            <span className="text-sm font-semibold text-[var(--text-tertiary)]">
              Giá
            </span>
          </div>
          <p className="text-lg font-bold tabular-nums text-content-heading">
            {tier.amount === 0 ? (
              <span className="text-[var(--status-success)]">Miễn phí</span>
            ) : (
              formatVND(tier.amount)
            )}
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-accent-blue" />
            <span className="text-sm font-semibold text-[var(--text-tertiary)]">
              Thời hạn
            </span>
          </div>
          <p className="text-lg font-bold tabular-nums text-content-heading">
            {tier.noMonth} <span className="text-xs font-normal text-content-muted">tháng</span>
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-accent-gold" />
            <span className="text-sm font-semibold text-[var(--text-tertiary)]">
              Token/ngày
            </span>
          </div>
          <p className="text-lg font-bold tabular-nums text-content-heading">
            {tier.limitedToken.toLocaleString("vi-VN")}
          </p>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex gap-2 mt-auto">
        <Button
          variant="outline"
          size="sm"
          className="flex-1 rounded-sm gap-1.5 text-xs font-semibold border-card-light-border text-content-heading"
          onClick={() => onEdit(tier)}
        >
          <Pencil className="w-3.5 h-3.5" />
          Chỉnh sửa
        </Button>
      </div>
    </div>
  );
}

// ─── Form Dialog ──────────────────────────────────────────────────────────────

interface TierFormDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initialData?: AdminTier | null;
  onSave: (data: CreateTierPayload) => void;
  isPending: boolean;
}

function TierFormDialog({
  open,
  onOpenChange,
  initialData,
  onSave,
  isPending,
}: TierFormDialogProps) {
  const isEdit = !!initialData;
  const [form, setForm] = React.useState<CreateTierPayload>(EMPTY_FORM);

  const [prevOpen, setPrevOpen] = React.useState(open);
  const [prevInitialData, setPrevInitialData] = React.useState(initialData);

  if (open !== prevOpen || initialData !== prevInitialData) {
    setPrevOpen(open);
    setPrevInitialData(initialData);
    if (open) {
      setForm(
        initialData
          ? {
              title: initialData.title,
              amount: initialData.amount,
              noMonth: initialData.noMonth,
              limitedToken: initialData.limitedToken,
              isActive: initialData.isActive,
            }
          : EMPTY_FORM
      );
    }
  }

  function set<K extends keyof CreateTierPayload>(key: K, value: CreateTierPayload[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const isValid = form.title.trim() !== "" && form.amount >= 0 && form.noMonth >= 1 && form.limitedToken >= 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md staff-theme rounded-xl bg-[var(--bg-surface)] border-border-card text-content-text">
        <DialogHeader>
          <DialogTitle className="text-content-heading">
            {isEdit ? "Chỉnh sửa gói dịch vụ" : "Tạo gói dịch vụ mới"}
          </DialogTitle>
          <DialogDescription className="text-content-muted">
            {isEdit
              ? "Cập nhật thông tin gói dịch vụ hiện tại."
              : "Điền đầy đủ thông tin để tạo gói mới."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Title */}
          <div className="space-y-1.5">
            <Label className="text-content-heading text-[13px]">
              Tên gói <span className="text-destructive">*</span>
            </Label>
            <Input
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="VD: Free, Plus, Pro..."
              className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
            />
          </div>

          {/* Amount + noMonth */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-content-heading text-[13px]">
                Giá (VNĐ) <span className="text-destructive">*</span>
              </Label>
              <Input
                type="number"
                min={0}
                value={form.amount}
                onChange={(e) => set("amount", Number(e.target.value))}
                placeholder="0"
                className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
              />
              <p className="text-[11px] text-content-subtle">
                0 = Miễn phí
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-content-heading text-[13px]">
                Số tháng <span className="text-destructive">*</span>
              </Label>
              <Input
                type="number"
                min={1}
                value={form.noMonth}
                onChange={(e) => set("noMonth", Number(e.target.value))}
                placeholder="1"
                className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
              />
            </div>
          </div>

          {/* Limited token */}
          <div className="space-y-1.5">
            <Label className="text-content-heading text-[13px]">
              Token mỗi ngày <span className="text-destructive">*</span>
            </Label>
            <Input
              type="number"
              min={0}
              value={form.limitedToken}
              onChange={(e) => set("limitedToken", Number(e.target.value))}
              placeholder="VD: 50000"
              className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
            />
          </div>

          {/* isActive toggle */}
          <div className="space-y-1.5">
            <Label className="text-content-heading text-[13px]">
              Trạng thái
            </Label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => set("isActive", true)}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-sm border text-sm font-semibold transition-all",
                  form.isActive
                    ? "bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success)]"
                    : "bg-transparent border-card-light-border text-content-muted"
                )}
              >
                <CheckCircle className="w-4 h-4" />
                Hoạt động
              </button>
              <button
                type="button"
                onClick={() => set("isActive", false)}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-sm border text-sm font-semibold transition-all",
                  !form.isActive
                    ? "bg-[var(--status-neutral-bg)] border-[var(--status-neutral-border)] text-[var(--text-tertiary)]"
                    : "bg-transparent border-card-light-border text-content-muted"
                )}
              >
                <XCircle className="w-4 h-4" />
                Tạm dừng
              </button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-sm border-card-light-border"
          >
            Huỷ
          </Button>
          <Button
            onClick={() => onSave(form)}
            disabled={!isValid || isPending}
            className="rounded-sm border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)]"
          >
            {isPending ? "Đang lưu..." : isEdit ? "Lưu thay đổi" : "Tạo gói"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminSubscriptionsPageContent() {
  const catalog = useTierCatalog();
  // Tier/plan split deployed: tiers with features and 1 / 12-month plans; otherwise the older flat tiers.
  if (catalog.data?.kind === "membership") {
    const tiers = catalog.data.tiers;
    const plans = tiers.flatMap((t) => t.plans);
    return (
      <StaffShell
        title="Quản lý Gói dịch vụ"
        label="Thanh toán"
        description="Hạng gói (Free, Plus, Pro...) với token mỗi ngày và tính năng; gói thời hạn 1 hoặc 12 tháng là thứ khách mua."
        icon={CreditCard}
        accent="var(--accent-gold)"
      >
        <div className="space-y-6">
          <StaffStatsGrid>
            <StaffStatCard label="Hạng gói" value={tiers.length} icon={<Package className="h-5 w-5" />} tone="blue" />
            <StaffStatCard label="Gói thời hạn đang bán" value={plans.filter((p) => p.isActive).length} icon={<CheckCircle className="h-5 w-5" />} tone="green" />
            <StaffStatCard label="Tính năng" value={FEATURE_CODES.length} icon={<Coins className="h-5 w-5" />} tone="gold" />
            <StaffStatCard
              label="Giá thấp nhất / tháng"
              value={(() => {
                const monthly = plans.filter((p) => p.isActive && p.durationMonths === 1).map((p) => p.price);
                return monthly.length ? formatVND(Math.min(...monthly)) : "—";
              })()}
              icon={<CircleDollarSign className="h-5 w-5" />}
              tone="amber"
            />
          </StaffStatsGrid>
          <MembershipTierManager tiers={tiers} isFetching={catalog.isFetching} />
        </div>
      </StaffShell>
    );
  }
  return <LegacyTiersPage tiers={catalog.data?.tiers ?? []} isLoading={catalog.isLoading} isFetching={catalog.isFetching} />;
}

/** The older flat tiers (title, price, months, tokens in one row), until the backend serves the tier/plan split. */
function LegacyTiersPage({ tiers, isLoading, isFetching }: { tiers: AdminTier[]; isLoading: boolean; isFetching: boolean }) {
  const updateTier = useAdminUpdateTier();

  // Form dialog
  const [formOpen, setFormOpen] = React.useState(false);
  const [formTarget, setFormTarget] = React.useState<AdminTier | null>(null);

  // Derived stats
  const activeCount = tiers.filter((t) => t.isActive).length;
  const totalRevenue = tiers.reduce((s, t) => s + t.amount, 0);
  const totalTokenPool = tiers.reduce((s, t) => s + t.limitedToken, 0);

  function openEdit(tier: AdminTier) {
    setFormTarget(tier);
    setFormOpen(true);
  }

  function handleSave(data: CreateTierPayload) {
    if (!formTarget) return;
    updateTier.mutate(
      { id: formTarget.tierId, payload: data },
      { onSuccess: () => setFormOpen(false) }
    );
  }

  const isPending = updateTier.isPending;

  return (
    <StaffShell
      title="Quản lý Gói dịch vụ"
      label="Thanh toán"
      description="Quản lý các gói Free, Plus, Pro và chính sách giá."
      icon={CreditCard}
      accent="var(--accent-gold)"
    >
      <div className="space-y-6">
        {/* Stats */}
        {!isLoading && (
          <StaffStatsGrid>
            <StaffStatCard
              label="Tổng số gói"
              value={tiers.length}
              icon={<Package className="h-5 w-5" />}
              tone="blue"
            />
            <StaffStatCard
              label="Đang hoạt động"
              value={activeCount}
              icon={<CheckCircle className="h-5 w-5" />}
              tone="green"
            />
            <StaffStatCard
              label="Tổng hạn mức ngày các gói"
              value={totalTokenPool.toLocaleString("vi-VN")}
              icon={<Coins className="h-5 w-5" />}
              tone="gold"
            />
            <StaffStatCard
              label="Tổng giá niêm yết các gói"
              value={formatVND(totalRevenue)}
              icon={<CircleDollarSign className="h-5 w-5" />}
              tone="amber"
            />
          </StaffStatsGrid>
        )}

        {/* Main card */}
        <section className="rounded-xl border p-6 space-y-5 bg-[var(--bg-surface)] border-border-card">
          {/* Header */}
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold text-content-heading">
                Danh sách gói dịch vụ
              </h2>
              <p className="text-sm text-content-muted">
                {isLoading ? (
                  "Đang tải..."
                ) : (
                  <>
                    {tiers.length} gói
                    {isFetching && (
                      <FetchingBadge active />
                    )}
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Cards grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded-sm border animate-pulse h-56 bg-card-light-border"
                />
              ))}
            </div>
          ) : tiers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-4">
              <div className="w-14 h-14 rounded-sm flex items-center justify-center bg-accent-gold/10 border border-accent-gold/20">
                <Package className="w-7 h-7 text-accent-gold" />
              </div>
              <div className="text-center space-y-1">
                <p className="text-sm font-semibold text-content-heading">
                  Chưa có gói dịch vụ nào
                </p>
                <p className="text-xs text-content-muted">
                  Chưa có gói dịch vụ nào để hiển thị.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {tiers.map((tier) => (
                <TierCard
                  key={tier.tierId}
                  tier={tier}
                  onEdit={openEdit}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Create / Edit dialog */}
      <TierFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={formTarget}
        onSave={handleSave}
        isPending={isPending}
      />
    </StaffShell>
  );
}
