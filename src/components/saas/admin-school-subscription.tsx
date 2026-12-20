"use client";

import * as React from "react";
import { MAX_INT } from "@/lib/utils/content-validation";
import { CalendarCheck2, Loader2, PlusCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { StaffFormInput, StaffFormSelect, StaffFormTextarea } from "@/components/staff/staff-form";
import { Field, Panel, SectionHeading, formatDate, formatNumber } from "@/components/saas/saas-ui";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import {
  PACKAGE_ORDER,
  PACKAGE_SHORT_LABELS,
  canActivateAcademicCycle,
  canRenewAcademicCycle,
  millionTokens,
  suggestedNextCycle,
} from "@/features/saas/admin-schools";
import { useSchoolSubscriptionActions } from "@/features/saas/hooks-school-token";
import { ENTERPRISE_PACKAGE_TOKENS, type ApiSchool, type EnterprisePackage } from "@/services/school.service";
import { TOP_UP_MIN } from "@/services/school-token.service";

type Action = "renew" | "activate" | "topup" | null;

/**
 * System Admin (US-SP7-14): the school-year subscription (01/09 – 31/05). Renewal is only accepted in May and starts
 * on 01/09; activation (from 01/09) switches to the renewed package and carries over up to 20 % of the remaining pool;
 * a top-up adds tokens to the pool without changing the end date.
 */
export function SchoolSubscriptionPanel({ school }: { school: ApiSchool }) {
  const { renew, activate, topUp } = useSchoolSubscriptionActions(school.id);
  const [action, setAction] = React.useState<Action>(null);
  // A custom package renews into its contracted pool (without carry-over or top-ups) unless a new one is entered.
  const contractedPool = school.baseCustomTokenQuota ?? school.totalSchoolTokenQuota;
  const isCustom = school.packageType === "ENTERPRISE_CUSTOM";
  const [pkg, setPkg] = React.useState<EnterprisePackage>(
    isCustom || PACKAGE_ORDER.includes(school.packageType) ? school.packageType : "ENTERPRISE_MEDIUM",
  );
  const [customQuota, setCustomQuota] = React.useState(String(contractedPool || ""));
  const customQuotaNumber = Number(customQuota.replace(/[.\s,]/g, ""));
  const customQuotaError =
    pkg === "ENTERPRISE_CUSTOM" && (!Number.isInteger(customQuotaNumber) || customQuotaNumber <= 0)
      ? "Nhập số token lớn hơn 0"
      : pkg === "ENTERPRISE_CUSTOM" && customQuotaNumber > MAX_INT
        ? `Tối đa ${formatNumber(MAX_INT)} token`
        : null;
  const renewOptions: EnterprisePackage[] = isCustom ? [...PACKAGE_ORDER, "ENTERPRISE_CUSTOM"] : PACKAGE_ORDER;
  const nextPackagePool =
    school.nextPackageType === "ENTERPRISE_CUSTOM"
      ? (school.nextCustomTokenQuota ?? contractedPool)
      : school.nextPackageType
        ? ENTERPRISE_PACKAGE_TOKENS[school.nextPackageType]
        : null;
  const [amount, setAmount] = React.useState("1000000");
  const [note, setNote] = React.useState("");
  const defaultNextCycle = React.useMemo(
    () => suggestedNextCycle(school.subscriptionStartDate, school.subscriptionEndDate),
    [school.subscriptionStartDate, school.subscriptionEndDate],
  );
  const [nextStartDate, setNextStartDate] = React.useState(defaultNextCycle.startDate);
  const [nextEndDate, setNextEndDate] = React.useState(defaultNextCycle.endDate);

  const canRenew = canRenewAcademicCycle(school.subscriptionEndDate);
  const canActivate = canActivateAcademicCycle(school.subscriptionEndDate);
  const hasNextStart = Boolean(nextStartDate);
  const hasNextEnd = Boolean(nextEndDate);
  const dateError =
    hasNextStart !== hasNextEnd
      ? "Vui lòng chọn đầy đủ cả ngày bắt đầu và ngày kết thúc (hoặc để trống cả hai)."
      : hasNextStart && hasNextEnd && nextEndDate <= nextStartDate
        ? "Ngày kết thúc chu kỳ mới phải sau ngày bắt đầu."
        : null;
  const busy = renew.isPending || activate.isPending || topUp.isPending;
  // The school pool is an Integer on the backend, so the top-up must still fit in it.
  const maxTopUp = Math.max(0, MAX_INT - Math.max(0, school.totalSchoolTokenQuota ?? 0));
  const tokens = Number(amount.replace(/[.\s,]/g, ""));
  const amountError = !Number.isInteger(tokens) || tokens < TOP_UP_MIN ? `Tối thiểu ${formatNumber(TOP_UP_MIN)} token` : tokens > maxTopUp ? `Tối đa ${formatNumber(maxTopUp)} token` : null;
  const carryOver = Math.floor(Math.max(0, school.unallocatedTokenQuota) * 0.2);

  const fail = (fallback: string) => (e: unknown) => toast.error(apiErrorMessage(e, fallback));

  const openRenewDialog = () => {
    setNextStartDate(defaultNextCycle.startDate);
    setNextEndDate(defaultNextCycle.endDate);
    setAction("renew");
  };

  const confirm = () => {
    if (action === "renew") {
      if (customQuotaError) {
        toast.error(customQuotaError);
        return;
      }
      if (dateError) {
        toast.error(dateError);
        return;
      }
      const datePatch = nextStartDate && nextEndDate ? { subscriptionStartDate: nextStartDate, subscriptionEndDate: nextEndDate } : {};
      renew.mutate(
        pkg === "ENTERPRISE_CUSTOM"
          ? {
              packageType: pkg,
              // Unchanged: let the backend keep the contracted pool.
              ...(customQuotaNumber !== contractedPool ? { customTokenQuota: customQuotaNumber } : {}),
              ...datePatch,
            }
          : { packageType: pkg, ...datePatch },
        { onSuccess: () => toast.success(`Đã gia hạn ${PACKAGE_SHORT_LABELS[pkg]} cho năm học tới`), onError: fail("Không gia hạn được gói.") },
      );
    } else if (action === "activate") {
      activate.mutate(undefined, {
        onSuccess: (s) => toast.success("Đã kích hoạt năm học mới", { description: `Quỹ mới: ${formatNumber(s.totalSchoolTokenQuota)} token` }),
        onError: fail("Không kích hoạt được năm học mới."),
      });
    } else if (action === "topup") {
      if (amountError) {
        toast.error(amountError);
        return;
      }
      topUp.mutate(
        { additionalTokens: tokens, note: note.trim() || undefined },
        { onSuccess: () => toast.success(`Đã nạp thêm ${formatNumber(tokens)} token vào quỹ trường`), onError: fail("Không nạp thêm được token.") },
      );
    }
    setAction(null);
  };

  return (
    <Panel>
      <SectionHeading
        title="Gói năm học"
        description="Gói chạy theo chu kỳ năm học của trường (mặc định 01/09 – 31/05 hoặc tùy chỉnh). Quá ngày kết thúc mà chưa gia hạn, toàn bộ tài khoản của trường bị khóa."
      />
      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <dt className="text-[13px] font-semibold text-[var(--text-tertiary)]">Năm học hiện tại</dt>
          <dd className="font-semibold text-content-heading">
            {school.subscriptionStartDate && school.subscriptionEndDate
              ? `${formatDate(school.subscriptionStartDate)} – ${formatDate(school.subscriptionEndDate)}`
              : "—"}
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-[13px] font-semibold text-[var(--text-tertiary)]">Năm học tới</dt>
          <dd className="font-semibold text-content-heading">
            {school.renewedForNextYear
              ? `Đã gia hạn${school.nextPackageType ? ` · ${PACKAGE_SHORT_LABELS[school.nextPackageType]}` : ""}${
                  school.nextSubscriptionStartDate && school.nextSubscriptionEndDate
                    ? ` · ${formatDate(school.nextSubscriptionStartDate)} – ${formatDate(school.nextSubscriptionEndDate)}`
                    : ""
                }`
              : "Chưa gia hạn"}
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-[13px] font-semibold text-[var(--text-tertiary)]">Hạn mức mặc định</dt>
          <dd className="font-semibold text-content-heading">
            {school.defaultDailyStudentQuota ? `${formatNumber(school.defaultDailyStudentQuota)} token / học sinh / ngày` : "—"}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          className="btn-crimson disabled:opacity-60"
          disabled={busy || !canRenew}
          title={canRenew ? undefined : "Mở gia hạn trong tháng 5 hoặc trong vòng 31 ngày trước đến 30 ngày sau khi gói hết hạn"}
          onClick={openRenewDialog}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Gia hạn năm học tới
        </button>
        <button
          type="button"
          className="btn-ink disabled:opacity-60"
          disabled={busy || !school.renewedForNextYear}
          title={school.renewedForNextYear ? undefined : "Trường chưa gia hạn cho năm học tới"}
          onClick={() => setAction("activate")}
        >
          <CalendarCheck2 className="h-4 w-4" aria-hidden="true" /> Kích hoạt năm học mới
        </button>
        <button type="button" className="btn-line disabled:opacity-60" disabled={busy} onClick={() => setAction("topup")}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <PlusCircle className="h-4 w-4" aria-hidden="true" />} Nạp thêm token
        </button>
      </div>
      <p className="text-xs text-content-muted">
        Mở gia hạn trong tháng 5 hoặc từ 31 ngày trước đến 30 ngày sau ngày hết hạn
        {canRenew ? " (đang trong thời gian gia hạn)" : ""}. Kích hoạt năm học mới từ ngày{" "}
        {school.subscriptionEndDate ? formatDate(school.subscriptionEndDate) : "01/09"}
        {canActivate ? " (đã đủ điều kiện kích hoạt)" : " (chưa tới)"}.
      </p>

      <ConfirmDialog
        open={action === "renew"}
        onOpenChange={(o) => !o && setAction(null)}
        variant="primary"
        title={`Gia hạn ${school.name} cho năm học tới?`}
        description="Gói mới sẽ được kích hoạt sau khi gói hiện tại kết thúc."
        confirmLabel="Gia hạn"
        onConfirm={confirm}
      >
        <div className="space-y-3">
          <Field label="Gói năm học tới">
            <StaffFormSelect
              value={pkg}
              onValueChange={setPkg}
              options={renewOptions.map((p) => ({
                value: p,
                label:
                  p === "ENTERPRISE_CUSTOM"
                    ? `${PACKAGE_SHORT_LABELS[p]} · giữ quy mô hiện tại`
                    : `${PACKAGE_SHORT_LABELS[p]} · ${millionTokens(ENTERPRISE_PACKAGE_TOKENS[p])} token`,
              }))}
              className="w-full"
            />
          </Field>
          {pkg === "ENTERPRISE_CUSTOM" && (
            <Field
              label="Quỹ token năm học tới"
              required
              error={customQuotaError}
              htmlFor="renew-custom-quota"
            >
              <StaffFormInput
                id="renew-custom-quota"
                inputMode="numeric"
                value={customQuota}
                onChange={(e) => setCustomQuota(e.target.value)}
              />
              <p className="mt-1 text-xs text-content-muted">
                Mặc định là quỹ theo hợp đồng hiện tại ({formatNumber(contractedPool)} token, chưa tính phần chuyển sang và token mua thêm).
                Khi kích hoạt, trường được cộng thêm 20% quỹ còn dư.
              </p>
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Ngày bắt đầu chu kỳ mới" htmlFor="renew-start-date">
              <StaffFormInput
                id="renew-start-date"
                type="date"
                value={nextStartDate}
                onChange={(e) => setNextStartDate(e.target.value)}
              />
            </Field>
            <Field label="Ngày kết thúc chu kỳ mới" htmlFor="renew-end-date">
              <StaffFormInput
                id="renew-end-date"
                type="date"
                value={nextEndDate}
                onChange={(e) => setNextEndDate(e.target.value)}
              />
            </Field>
          </div>
          {dateError ? (
            <p className="text-xs font-medium text-[var(--accent-danger)]">{dateError}</p>
          ) : (
            <p className="text-xs text-content-muted">
              Có thể tùy chỉnh ngày bắt đầu – kết thúc chu kỳ mới, hoặc để trống cả hai để hệ thống giữ đúng chu kỳ năm trước.
            </p>
          )}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={action === "activate"}
        onOpenChange={(o) => !o && setAction(null)}
        variant="warning"
        title="Kích hoạt năm học mới?"
        description={`Trường chuyển sang ${school.nextPackageType ? PACKAGE_SHORT_LABELS[school.nextPackageType] : "gói đã gia hạn"} cho năm học mới. Quỹ mới = ${nextPackagePool != null ? `${formatNumber(nextPackagePool)} token của gói` : "token của gói"} + 20% quỹ còn dư (khoảng ${formatNumber(carryOver)} token); phần dư còn lại bị thu hồi.`}
        confirmLabel="Kích hoạt"
        onConfirm={confirm}
      />

      <ConfirmDialog
        open={action === "topup"}
        onOpenChange={(o) => !o && setAction(null)}
        variant="primary"
        title={`Nạp thêm token cho ${school.name}?`}
        description={`Token được cộng thẳng vào quỹ chung của trường; ngày hết hạn${school.subscriptionEndDate ? ` ${formatDate(school.subscriptionEndDate)}` : ""} không đổi.`}
        confirmLabel="Nạp thêm"
        onConfirm={confirm}
      >
        <div className="space-y-3">
          <Field label="Số token" required error={amountError} htmlFor="topup-amount">
            <StaffFormInput id="topup-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="Ghi chú" htmlFor="topup-note">
            <StaffFormTextarea id="topup-note" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[70px] resize-y" />
          </Field>
        </div>
      </ConfirmDialog>
    </Panel>
  );
}
