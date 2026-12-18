"use client";

import * as React from "react";
import { MAX_INT } from "@/lib/utils/content-validation";
import { Check, Coins, Pencil, Plus, RotateCcw, Save, Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { FetchingBadge } from "@/components/commons/fetching-indicator";
import { StaffFormInput, StaffFormLabel, StaffFormSelect } from "@/components/staff/staff-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  useCreateMembershipTier,
  useCreatePlan,
  useDeleteMembershipTier,
  useDeletePlan,
  useSetTierFeatures,
  useUpdateMembershipTier,
  useUpdatePlan,
} from "@/features/admin/tier.hooks";
import { cn } from "@/lib/utils/cn";
import {
  FEATURE_CODES,
  isFreeTier,
  type FeatureCode,
  type MembershipPlan,
  type MembershipTier,
  type TierPayload,
} from "@/services/admin.tier.service";
import { FEATURE_LABELS } from "@/features/payment/features";

/* Tier / plan / feature administration (System Admin): a tier is a rank with its daily tokens and features,
   its plans are what customers buy (1 or 12 months at a price). */

/** What each feature covers, shown on hover. Names come from FEATURE_LABELS so admin, pricing and the upgrade
    dialog say the same thing (the backend catalog names are partly English). */
const FEATURE_HINTS: Record<FeatureCode, string> = {
  VIDEO: "Video giới thiệu sự kiện lịch sử",
  VISUAL_NOVEL: "Nhân vật kể lại sự kiện kiểu visual novel",
  CHAT: "Nhắn tin với nhân vật lịch sử",
  EXAM: "Nhân vật hỏi, chấm và cho điểm",
  VOICE: "Nghe giọng đọc và gọi thoại",
  VIDEO_CALL: "Gọi video với chân dung nhép miệng",
  QUIZ: "Làm câu đố lịch sử",
  MAP: "Bản đồ và diễn biến trận đánh",
};

const DURATIONS = [1, 12] as const;
const durationLabel = (months: number) => (months === 12 ? "12 tháng" : `${months} tháng`);
const formatVND = (n: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
const sortFeatures = (codes: FeatureCode[]) => FEATURE_CODES.filter((c) => codes.includes(c));

type TierDialogState = { mode: "create" } | { mode: "edit"; tier: MembershipTier } | null;
type PlanDialogState = { tier: MembershipTier; plan?: MembershipPlan } | null;
type DeleteState = { kind: "tier"; tier: MembershipTier } | { kind: "plan"; tier: MembershipTier; plan: MembershipPlan } | null;

export function MembershipTierManager({ tiers, isFetching }: { tiers: MembershipTier[]; isFetching: boolean }) {
  const featureName = React.useCallback((code: FeatureCode) => FEATURE_LABELS[code], []);
  const [tierDialog, setTierDialog] = React.useState<TierDialogState>(null);
  const [planDialog, setPlanDialog] = React.useState<PlanDialogState>(null);
  const [toDelete, setToDelete] = React.useState<DeleteState>(null);
  const deleteTier = useDeleteMembershipTier();
  const deletePlan = useDeletePlan();

  const confirmDelete = () => {
    if (!toDelete) return;
    const done = { onSuccess: () => setToDelete(null) };
    if (toDelete.kind === "tier") deleteTier.mutate(toDelete.tier.tierId, done);
    else deletePlan.mutate(toDelete.plan.planId, done);
  };

  return (
    <section className="space-y-5 rounded-xl border border-border-card bg-[var(--bg-surface)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold text-content-heading">Hạng gói và gói thời hạn</h2>
          <p className="text-sm text-content-muted">
            {tiers.length} hạng gói
            {isFetching && <FetchingBadge active />}
          </p>
        </div>
        <Button
          onClick={() => setTierDialog({ mode: "create" })}
          className="gap-1.5 rounded-sm border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Hạng gói mới
        </Button>
      </div>

      <div className="space-y-4">
        {tiers.map((tier) => (
          <TierCard
            // Remounts when the saved features change, so the toggles start from them again.
            key={`${tier.tierId}:${tier.features.join(",")}`}
            tier={tier}
            featureName={featureName}
            onEdit={() => setTierDialog({ mode: "edit", tier })}
            onDelete={() => setToDelete({ kind: "tier", tier })}
            onAddPlan={() => setPlanDialog({ tier })}
            onEditPlan={(plan) => setPlanDialog({ tier, plan })}
            onDeletePlan={(plan) => setToDelete({ kind: "plan", tier, plan })}
          />
        ))}
      </div>

      <TierDialog state={tierDialog} tiers={tiers} featureName={featureName} onClose={() => setTierDialog(null)} />
      <PlanDialog state={planDialog} onClose={() => setPlanDialog(null)} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        variant="danger"
        title={toDelete?.kind === "tier" ? `Xóa hạng gói “${toDelete.tier.title}”?` : "Xóa gói thời hạn này?"}
        description={
          toDelete?.kind === "tier"
            ? "Hạng gói và mọi gói thời hạn của nó sẽ ngừng bán. Khách đang dùng vẫn giữ gói tới khi hết hạn."
            : toDelete
              ? `Gói ${toDelete.tier.title} ${durationLabel(toDelete.plan.durationMonths)} sẽ ngừng bán. Khách đã mua vẫn dùng tới khi hết hạn.`
              : undefined
        }
        confirmLabel="Xóa"
        isPending={deleteTier.isPending || deletePlan.isPending}
        onConfirm={confirmDelete}
      />
    </section>
  );
}

/* ───────────────────────── One tier ───────────────────────── */

function TierCard({
  tier,
  featureName,
  onEdit,
  onDelete,
  onAddPlan,
  onEditPlan,
  onDeletePlan,
}: {
  tier: MembershipTier;
  featureName: (code: FeatureCode) => string;
  onEdit: () => void;
  onDelete: () => void;
  onAddPlan: () => void;
  onEditPlan: (plan: MembershipPlan) => void;
  onDeletePlan: (plan: MembershipPlan) => void;
}) {
  const free = isFreeTier(tier);
  const [features, setFeatures] = React.useState<FeatureCode[]>(tier.features);
  const dirty = !sameSet(features, tier.features);
  const saveFeatures = useSetTierFeatures();
  const toggle = (code: FeatureCode) => setFeatures((f) => (f.includes(code) ? f.filter((c) => c !== code) : sortFeatures([...f, code])));
  const missing = DURATIONS.filter((d) => !tier.plans.some((p) => p.durationMonths === d));

  return (
    <article className={cn("rounded-lg border bg-[var(--bg-main)] p-5", tier.isActive ? "border-[var(--border-default)]" : "border-dashed border-[var(--border-strong)] opacity-80")}>
      {/* Header */}
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid h-10 min-w-10 shrink-0 place-items-center rounded-sm border border-[var(--border-strong)] px-2 text-xs font-bold tracking-wide text-content-heading">
          {tier.code}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold capitalize text-content-heading">{tier.title}</h3>
            <span className="text-xs text-content-muted">Cấp {tier.level}</span>
            {!tier.isActive && (
              <span className="rounded-full border border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-tertiary)]">
                Tạm dừng
              </span>
            )}
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-content-muted">
            <Coins className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
            {tier.dailyToken.toLocaleString("vi-VN")} token mỗi ngày
            {free && <span>· không bán, không hết hạn</span>}
          </p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Button variant="outline" size="sm" className="gap-1.5 rounded-sm" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Sửa
          </Button>
          {!free && (
            <Button variant="outline" size="sm" className="rounded-sm text-[var(--accent-danger)]" onClick={onDelete} aria-label={`Xóa hạng ${tier.title}`}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* Features */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-content-heading">
              Tính năng <span className="font-normal text-content-muted">· {features.length}/{FEATURE_CODES.length}</span>
            </p>
            {dirty && (
              <div className="flex gap-1.5">
                <Button variant="ghost" size="sm" className="h-7 gap-1 rounded-sm px-2 text-xs" onClick={() => setFeatures(tier.features)} disabled={saveFeatures.isPending}>
                  <RotateCcw className="h-3 w-3" aria-hidden="true" /> Hoàn tác
                </Button>
                <Button
                  size="sm"
                  className="h-7 gap-1 rounded-sm bg-[var(--text-primary)] px-2.5 text-xs text-[var(--text-inverse)]"
                  disabled={saveFeatures.isPending}
                  onClick={() => saveFeatures.mutate({ id: tier.tierId, codes: features })}
                >
                  <Save className="h-3 w-3" aria-hidden="true" /> {saveFeatures.isPending ? "Đang lưu..." : "Lưu tính năng"}
                </Button>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {FEATURE_CODES.map((code) => {
              const on = features.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={on}
                  title={FEATURE_HINTS[code]}
                  onClick={() => toggle(code)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-sm border px-2.5 py-2 text-left text-xs font-semibold transition-colors",
                    on
                      ? "border-[var(--accent-gold)] bg-[color-mix(in_srgb,var(--accent-gold)_10%,transparent)] text-content-heading hover:bg-[color-mix(in_srgb,var(--accent-gold)_18%,transparent)]"
                      : "border-[var(--border-default)] text-content-muted hover:border-[var(--border-strong)] hover:text-content-heading",
                  )}
                >
                  <span className={cn("grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[3px] border", on ? "border-[var(--accent-gold)] bg-[var(--accent-gold)] text-white" : "border-[var(--border-strong)]")}>
                    {on && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                  </span>
                  <span className="truncate">{featureName(code)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Plans */}
        <div className="space-y-2.5">
          <p className="text-[13px] font-semibold text-content-heading">Gói thời hạn</p>
          {free ? (
            <p className="text-xs text-content-muted">
              Hạng miễn phí không có gói thời hạn: mọi khách chưa mua gói đều ở hạng này.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-default)] border-y border-[var(--border-default)]">
              {tier.plans.map((plan) => (
                <li key={plan.planId} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="font-semibold text-content-heading">{durationLabel(plan.durationMonths)}</span>
                      <span className="tabular-nums text-content-text">{formatVND(plan.price)}</span>
                      {plan.label && <span className="text-xs text-[var(--accent-gold)]">{plan.label}</span>}
                    </p>
                    <p className={cn("text-[11px]", plan.isActive ? "text-[var(--status-success)]" : "text-content-subtle")}>
                      {plan.isActive ? "Đang bán" : "Ngừng bán"}
                    </p>
                  </div>
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-sm text-content-muted hover:bg-[var(--status-neutral-bg)]" onClick={() => onEditPlan(plan)} aria-label={`Sửa gói ${durationLabel(plan.durationMonths)}`}>
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-sm text-[var(--accent-danger)] hover:bg-[var(--status-neutral-bg)]" onClick={() => onDeletePlan(plan)} aria-label={`Xóa gói ${durationLabel(plan.durationMonths)}`}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
              {missing.length > 0 && (
                <li className="py-2">
                  <button
                    type="button"
                    onClick={onAddPlan}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold)] hover:text-[var(--accent-bronze)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Thêm gói {missing.map(durationLabel).join(" / ")}
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}

/* ───────────────────────── Dialogs ───────────────────────── */

const DIALOG = "staff-theme max-w-md rounded-xl border-border-card bg-[var(--bg-surface)] text-content-text";

function TierDialog({
  state,
  tiers,
  featureName,
  onClose,
}: {
  state: TierDialogState;
  tiers: MembershipTier[];
  featureName: (code: FeatureCode) => string;
  onClose: () => void;
}) {
  const editing = state?.mode === "edit" ? state.tier : null;
  const free = !!editing && isFreeTier(editing);
  const create = useCreateMembershipTier();
  const update = useUpdateMembershipTier();
  const empty = { code: "", title: "", level: String(Math.max(0, ...tiers.map((t) => t.level)) + 1), dailyToken: "", isActive: true, features: [] as FeatureCode[] };
  const [form, setForm] = React.useState(empty);
  const [shownFor, setShownFor] = React.useState<TierDialogState>(null);
  if (state !== shownFor) {
    setShownFor(state);
    if (state)
      setForm(
        editing
          ? { code: editing.code, title: editing.title, level: String(editing.level), dailyToken: String(editing.dailyToken), isActive: editing.isActive, features: editing.features }
          : empty,
      );
  }

  const level = Number(form.level);
  const daily = Number(form.dailyToken);
  const levelTaken = tiers.some((t) => t.level === level && t.tierId !== editing?.tierId);
  const errors = {
    code: !form.code.trim() ? "Nhập mã hạng" : form.code.trim().length > 50 ? "Tối đa 50 ký tự" : null,
    title: !form.title.trim() ? "Nhập tên hiển thị" : form.title.trim().length > 50 ? "Tối đa 50 ký tự" : null,
    level: form.level === "" || !Number.isInteger(level) || level < 0 || level > 1000 ? "Cấp là số nguyên từ 0 đến 1000" : levelTaken ? "Đã có hạng ở cấp này" : null,
    dailyToken: !Number.isInteger(daily) || daily < 1 ? "Số nguyên, ít nhất 1 token" : daily > MAX_INT ? "Số token quá lớn" : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const pending = create.isPending || update.isPending;

  const save = () => {
    const payload: TierPayload = { code: form.code.trim().toUpperCase(), title: form.title.trim(), level, dailyToken: daily, isActive: form.isActive };
    if (editing) update.mutate({ id: editing.tierId, payload }, { onSuccess: onClose });
    else create.mutate({ ...payload, featureCodes: form.features }, { onSuccess: onClose });
  };

  return (
    <Dialog open={!!state} onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className={DIALOG}>
        <DialogHeader>
          <DialogTitle className="text-content-heading">{editing ? `Sửa hạng ${editing.title}` : "Hạng gói mới"}</DialogTitle>
          <DialogDescription className="text-content-muted">
            {free
              ? "Hạng miễn phí giữ nguyên mã, cấp 0 và luôn hoạt động; chỉ đổi được tên và token mỗi ngày."
              : "Cấp càng cao thì hạng càng cao. Giá và thời hạn đặt ở phần Gói thời hạn sau khi tạo."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-1 sm:grid-cols-2">
          <FormField label="Mã hạng" error={form.code ? errors.code : null}>
            <StaffFormInput value={form.code} disabled={free} maxLength={50} placeholder="VD: PREMIUM" onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} />
          </FormField>
          <FormField label="Tên hiển thị" error={form.title ? errors.title : null}>
            <StaffFormInput value={form.title} maxLength={50} placeholder="VD: premium" onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          </FormField>
          <FormField label="Cấp" error={errors.level}>
            <StaffFormInput type="number" min={0} value={form.level} disabled={free} onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))} />
          </FormField>
          <FormField label="Token mỗi ngày" error={form.dailyToken ? errors.dailyToken : null}>
            <StaffFormInput type="number" min={1} value={form.dailyToken} placeholder="VD: 5000" onChange={(e) => setForm((f) => ({ ...f, dailyToken: e.target.value }))} />
          </FormField>
          <label className="flex items-center gap-2.5 text-sm text-content-heading sm:col-span-2">
            <Switch checked={form.isActive} disabled={free} onCheckedChange={(isActive) => setForm((f) => ({ ...f, isActive }))} />
            Đang hoạt động
          </label>
          {!editing && (
            <div className="space-y-1.5 sm:col-span-2">
              <StaffFormLabel>Tính năng</StaffFormLabel>
              <div className="grid grid-cols-2 gap-1.5">
                {FEATURE_CODES.map((code) => (
                  <label key={code} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--text-primary)]"
                      checked={form.features.includes(code)}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, features: e.target.checked ? sortFeatures([...f.features, code]) : f.features.filter((c) => c !== code) }))
                      }
                    />
                    {featureName(code)}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" className="rounded-sm" onClick={onClose} disabled={pending}>
            Hủy
          </Button>
          <Button onClick={save} disabled={!valid || pending} className="rounded-sm border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)]">
            {pending ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Tạo hạng gói"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlanDialog({ state, onClose }: { state: PlanDialogState; onClose: () => void }) {
  const create = useCreatePlan();
  const update = useUpdatePlan();
  const plan = state?.plan ?? null;
  // Durations the tier does not have yet (plus the plan's own when editing).
  const free = state ? DURATIONS.filter((d) => d === plan?.durationMonths || !state.tier.plans.some((p) => p.durationMonths === d)) : [];
  const [form, setForm] = React.useState({ duration: "1", price: "", label: "", isActive: true });
  const [shownFor, setShownFor] = React.useState<PlanDialogState>(null);
  if (state !== shownFor) {
    setShownFor(state);
    if (state)
      setForm(
        plan
          ? { duration: String(plan.durationMonths), price: String(plan.price), label: plan.label ?? "", isActive: plan.isActive }
          : { duration: String(free[0] ?? 1), price: "", label: "", isActive: true },
      );
  }
  const price = Number(form.price);
  const priceError = form.price !== "" && (!Number.isInteger(price) || price < 1 || price > MAX_INT) ? "Giá là số nguyên từ 1 đến 2.147.483.647 đồng" : null;
  const valid = form.price !== "" && !priceError && free.length > 0;
  const pending = create.isPending || update.isPending;

  const save = () => {
    if (!state) return;
    const durationMonths = Number(form.duration) as 1 | 12;
    const payload = { tierId: state.tier.tierId, durationMonths, price, label: form.label.trim() || null, displayOrder: durationMonths, isActive: form.isActive };
    if (plan) update.mutate({ id: plan.planId, payload }, { onSuccess: onClose });
    else create.mutate(payload, { onSuccess: onClose });
  };

  return (
    <Dialog open={!!state} onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className={DIALOG}>
        <DialogHeader>
          <DialogTitle className="text-content-heading">
            {plan ? "Sửa gói thời hạn" : "Thêm gói thời hạn"} · <span className="capitalize">{state?.tier.title}</span>
          </DialogTitle>
          <DialogDescription className="text-content-muted">Khách mua gói này để lên hạng {state?.tier.title} trong thời hạn đã chọn.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-1 sm:grid-cols-2">
          <FormField label="Thời hạn">
            <StaffFormSelect
              value={form.duration}
              onValueChange={(duration) => setForm((f) => ({ ...f, duration }))}
              options={free.map((d) => ({ value: String(d), label: durationLabel(d) }))}
            />
          </FormField>
          <FormField label="Giá (VND)" error={priceError}>
            <StaffFormInput type="number" min={1} value={form.price} placeholder="VD: 29500" onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
          </FormField>
          <FormField label="Nhãn (tùy chọn)" className="sm:col-span-2">
            <StaffFormInput value={form.label} maxLength={60} placeholder="VD: Tiết kiệm 15%" onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} />
          </FormField>
          <label className="flex items-center gap-2.5 text-sm text-content-heading sm:col-span-2">
            <Switch checked={form.isActive} onCheckedChange={(isActive) => setForm((f) => ({ ...f, isActive }))} />
            Đang bán
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" className="rounded-sm" onClick={onClose} disabled={pending}>
            Hủy
          </Button>
          <Button onClick={save} disabled={!valid || pending} className="rounded-sm border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)]">
            {pending ? "Đang lưu..." : plan ? "Lưu thay đổi" : "Thêm gói"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FormField({ label, error, className, children }: { label: string; error?: string | null; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <StaffFormLabel>{label}</StaffFormLabel>
      {children}
      {error && <p className="text-xs text-[var(--accent-danger)]">{error}</p>}
    </div>
  );
}

