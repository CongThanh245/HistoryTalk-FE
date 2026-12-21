"use client";

import * as React from "react";
import { Check, Loader2, Pencil, X } from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffFormInput } from "@/components/staff/staff-form";
import { LOOSE_PHONE_PATTERN, compactPhone } from "@/components/saas/admin-school-shared";
import { DIALOG_CLASS, DIALOG_TITLE_CLASS, Field, Panel, SectionHeading, TokenBar, formatNumber, isValidEmail } from "@/components/saas/saas-ui";
import { formatDateTime, schoolCreateError, schoolPool } from "@/features/saas/admin-schools";
import { useUpdateApiSchool } from "@/features/saas/hooks-api";
import type { ApiSchool } from "@/services/school.service";
import { SchoolSubscriptionPanel } from "@/components/saas/admin-school-subscription";

/* ───────────────────────── Thông tin ───────────────────────── */
function InfoItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1 border-b border-[var(--border-default)] pb-3">
      <dt className="text-[13px] font-semibold text-[var(--text-tertiary)]">{label}</dt>
      <dd className="text-sm text-content-heading">{children}</dd>
    </div>
  );
}

const Missing = () => <span className="text-content-muted">Chưa cập nhật</span>;

/** School record as returned by `GET /admin/schools/{id}`. */
export function SchoolInfoTab({ school }: { school: ApiSchool }) {
  const [editOpen, setEditOpen] = React.useState(false);

  return (
    <div className="space-y-6">
      <SchoolSubscriptionPanel school={school} />
      <SchoolTokenPoolCard school={school} />
      <Panel>
        <SectionHeading
          title="Thông tin liên hệ"
          actions={
            <button type="button" className="btn-line min-h-8 gap-1.5 px-3 text-xs" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Sửa thông tin
            </button>
          }
        />
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem label="Tên trường">{school.name}</InfoItem>
          <InfoItem label="Địa chỉ">{school.address || <Missing />}</InfoItem>
          <InfoItem label="Email liên hệ">
            <a href={`mailto:${school.contactEmail}`} className="break-all hover:text-[var(--accent-gold)]">
              {school.contactEmail}
            </a>
          </InfoItem>
          <InfoItem label="Điện thoại liên hệ">{school.contactPhone ? <span className="tabular-nums">{school.contactPhone}</span> : <Missing />}</InfoItem>
          <InfoItem label="Cam kết nội dung giáo viên">
            {school.localHistoryPolicyAccepted ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--status-success)]">
                <Check className="h-4 w-4" aria-hidden="true" /> Đã đồng ý
                {school.localHistoryPolicyAcceptedAt && (
                  <span className="tabular-nums text-content-muted">· {formatDateTime(school.localHistoryPolicyAcceptedAt)}</span>
                )}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[var(--status-warning)]">
                <X className="h-4 w-4" aria-hidden="true" /> Chờ quản trị trường xác nhận khi đăng nhập lần đầu
              </span>
            )}
          </InfoItem>
          <InfoItem label="Ngày tạo">
            <span className="tabular-nums">{formatDateTime(school.createdAt)}</span>
          </InfoItem>
        </dl>
      </Panel>

      <EditSchoolDialog school={school} open={editOpen} onOpenChange={setEditOpen} />
    </div>
  );
}

function EditSchoolDialog({
  school,
  open,
  onOpenChange,
}: {
  school: ApiSchool;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const update = useUpdateApiSchool();
  const [name, setName] = React.useState(school.name);
  const [address, setAddress] = React.useState(school.address ?? "");
  const [contactEmail, setContactEmail] = React.useState(school.contactEmail);
  const [contactPhone, setContactPhone] = React.useState(school.contactPhone ?? "");
  const [touched, setTouched] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setName(school.name);
      setAddress(school.address ?? "");
      setContactEmail(school.contactEmail);
      setContactPhone(school.contactPhone ?? "");
      setTouched(false);
    }
  }, [open, school]);

  const trimmedName = name.trim();
  const trimmedPhone = contactPhone.trim();
  const errors = {
    name: !trimmedName ? "Nhập tên trường" : trimmedName.length < 3 ? "Tên trường tối thiểu 3 ký tự" : null,
    contactEmail: !contactEmail.trim() ? "Nhập email liên hệ" : isValidEmail(contactEmail) ? null : "Email không hợp lệ",
    contactPhone: trimmedPhone && !LOOSE_PHONE_PATTERN.test(trimmedPhone) ? "Số điện thoại không hợp lệ" : null,
  };
  const hasErr = Boolean(errors.name || errors.contactEmail || errors.contactPhone);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (hasErr || update.isPending) return;
    update.mutate(
      {
        id: school.id,
        payload: {
          name: trimmedName,
          address: address.trim() || undefined,
          contactEmail: contactEmail.trim().toLowerCase(),
          contactPhone: trimmedPhone ? compactPhone(trimmedPhone) : undefined,
        },
      },
      {
        onSuccess: (updated) => {
          toast.success(`Đã cập nhật thông tin ${updated.name}`);
          onOpenChange(false);
        },
        onError: (err) => {
          toast.error(schoolCreateError(err).message);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !update.isPending && onOpenChange(o)}>
      <DialogContent className={cnSafe(DIALOG_CLASS, "sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle className={DIALOG_TITLE_CLASS}>Sửa thông tin trường</DialogTitle>
          <DialogDescription>Mã trường ({school.schoolCode}) và gói token hiện tại giữ nguyên.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Field label="Tên trường" required error={touched ? errors.name : null} htmlFor="edit-school-name">
            <StaffFormInput
              id="edit-school-name"
              maxLength={255}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Địa chỉ" htmlFor="edit-school-address">
            <StaffFormInput
              id="edit-school-address"
              maxLength={500}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email liên hệ" required error={touched ? errors.contactEmail : null} htmlFor="edit-school-email">
              <StaffFormInput
                id="edit-school-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </Field>
            <Field label="Điện thoại liên hệ" error={touched ? errors.contactPhone : null} htmlFor="edit-school-phone">
              <StaffFormInput
                id="edit-school-phone"
                type="tel"
                maxLength={20}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
              />
            </Field>
          </div>
          <DialogFooter>
            <button type="button" className="btn-line" onClick={() => onOpenChange(false)} disabled={update.isPending}>
              Hủy
            </button>
            <button type="submit" className="btn-crimson disabled:opacity-60" disabled={update.isPending}>
              {update.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang lưu...
                </>
              ) : (
                "Lưu thay đổi"
              )}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function cnSafe(...parts: (string | false | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/* ───────────────────────── Quỹ token ───────────────────────── */
function PoolFigure({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="space-y-1">
      <p className="text-[13px] font-semibold text-[var(--text-tertiary)]">{label}</p>
      <p className="text-2xl font-bold leading-[1.25] tabular-nums text-content-heading">{formatNumber(value)}</p>
      {hint && <p className="text-xs text-content-muted">{hint}</p>}
    </div>
  );
}

/** Shared pool of the school year: package + top-ups + carry-over, spent directly by student chats. */
export function SchoolTokenPoolCard({ school }: { school: ApiSchool }) {
  const pool = schoolPool(school);
  return (
    <Panel>
      <SectionHeading
        title="Quỹ token chung"
        description="Toàn bộ token của trường trong năm học. Học sinh chat tới đâu trừ thẳng vào quỹ tới đó, trong giới hạn hạn mức mỗi ngày."
      />
      <div className="grid gap-6 sm:grid-cols-3">
        <PoolFigure label="Tổng quỹ năm học" value={pool.total} hint="gói + nạp thêm + bảo lưu" />
        <PoolFigure label="Đã sử dụng" value={pool.allocated} hint={`${pool.percent}% tổng quỹ`} />
        <PoolFigure
          label="Còn lại"
          value={pool.unallocated}
          hint={school.defaultDailyStudentQuota ? `hạn mức ${formatNumber(school.defaultDailyStudentQuota)} token / học sinh / ngày` : undefined}
        />
      </div>
      <TokenBar used={pool.allocated} quota={pool.total} />
    </Panel>
  );
}
