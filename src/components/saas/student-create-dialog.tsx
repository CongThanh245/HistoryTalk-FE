"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffFormInput, StaffFormSelect } from "@/components/staff/staff-form";
import { DIALOG_CLASS, DIALOG_TITLE_CLASS, Field, isValidEmail } from "@/components/saas/saas-ui";
import { isValidVnPhone } from "@/components/saas/accounts-utils";
import { apiErrorMessage, apiErrorStatus, useStudentMutations } from "@/features/saas/hooks-api";
import type { ApiClassroom, ApiStudent, Gender } from "@/services/school.service";
import { isPersonName, PERSON_NAME_ERROR } from "@/lib/utils/content-validation";
import { cn } from "@/lib/utils/cn";

type Errors = Partial<Record<"fullName" | "email" | "phoneNumber" | "dob" | "password", string>>;

const NO_CLASS = "__none__";

function validate(v: {
  fullName: string;
  email: string;
  phoneNumber: string;
  dob: string;
  password: string;
}): Errors {
  const e: Errors = {};
  const name = v.fullName.trim();
  if (!name) e.fullName = "Nhập họ và tên học sinh";
  else if (name.length < 2 || name.length > 100) e.fullName = "Họ tên từ 2 đến 100 ký tự";
  else if (!isPersonName(name)) e.fullName = PERSON_NAME_ERROR;

  if (v.email.trim() && !isValidEmail(v.email)) e.email = "Email không hợp lệ";
  if (v.phoneNumber.trim() && !isValidVnPhone(v.phoneNumber)) e.phoneNumber = "Số di động Việt Nam 10 số, ví dụ 0912 345 678";
  if (v.dob.trim()) {
    const parsed = new Date(v.dob);
    const min = new Date("1900-01-01");
    const max = new Date();
    max.setFullYear(max.getFullYear() - 5);
    if (Number.isNaN(parsed.getTime()) || parsed < min || parsed > max) {
      e.dob = "Ngày sinh từ 1900-01-01 và học sinh tối thiểu 5 tuổi";
    }
  }
  if (v.password.trim() && v.password.trim().length < 6) {
    e.password = "Mật khẩu tối thiểu 6 ký tự";
  }
  return e;
}

export function StudentCreateDialog({
  open,
  onOpenChange,
  classes,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  classes: ApiClassroom[];
  onCreated: (student: ApiStudent) => void;
}) {
  const { create } = useStudentMutations();
  const [form, setForm] = React.useState({
    fullName: "",
    studentCode: "",
    email: "",
    dob: "",
    gender: "MALE" as Gender,
    phoneNumber: "",
    password: "",
    classroomId: NO_CLASS,
  });
  const [touched, setTouched] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<Errors>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  const [lastOpen, setLastOpen] = React.useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setForm({
        fullName: "",
        studentCode: "",
        email: "",
        dob: "",
        gender: "MALE",
        phoneNumber: "",
        password: "",
        classroomId: NO_CLASS,
      });
      setTouched(false);
      setServerErrors({});
      setFormError(null);
      create.reset();
    }
  }

  const errors = validate(form);
  const shown: Errors = touched ? { ...serverErrors, ...errors } : serverErrors;
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setServerErrors((s) => ({ ...s, [key]: undefined }));
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setFormError(null);
    if (Object.keys(errors).length) return;
    create.mutate(
      {
        fullName: form.fullName.trim().replace(/\s+/g, " "),
        studentCode: form.studentCode.trim() || undefined,
        email: form.email.trim() ? form.email.trim().toLowerCase() : undefined,
        dob: form.dob.trim() || undefined,
        gender: form.gender,
        phoneNumber: form.phoneNumber.trim() ? form.phoneNumber.replace(/[\s.()-]/g, "") : undefined,
        password: form.password.trim() || undefined,
        classroomId: form.classroomId !== NO_CLASS ? form.classroomId : undefined,
      },
      {
        onSuccess: (student) => {
          onOpenChange(false);
          onCreated(student);
        },
        onError: (error) => {
          if (apiErrorStatus(error) === 409) {
            setFormError(apiErrorMessage(error, "Mã học sinh hoặc email đã tồn tại"));
            return;
          }
          setFormError(apiErrorMessage(error, "Không tạo được tài khoản học sinh. Vui lòng thử lại."));
        },
      },
    );
  }

  const activeClasses = classes.filter((c) => c.status === "ACTIVE");

  return (
    <Dialog open={open} onOpenChange={(o) => !create.isPending && onOpenChange(o)}>
      <DialogContent className={cn(DIALOG_CLASS, "sm:max-w-lg")}>
        <form onSubmit={submit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle className={DIALOG_TITLE_CLASS}>Thêm học sinh mới</DialogTitle>
            <DialogDescription>
              Tạo tài khoản cho từng học sinh. Để trống mã học sinh/email/mật khẩu để hệ thống tự sinh theo quy tắc của trường.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Họ và tên" required error={shown.fullName} htmlFor="st-fullname">
              <StaffFormInput id="st-fullname" value={form.fullName} placeholder="VD: Nguyễn Văn An" onChange={(e) => set("fullName", e.target.value)} />
            </Field>
            <Field label="Mã học sinh (tùy chọn)" htmlFor="st-code">
              <StaffFormInput id="st-code" value={form.studentCode} placeholder="Tự sinh nếu để trống" onChange={(e) => set("studentCode", e.target.value)} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email (tùy chọn)" error={shown.email} htmlFor="st-email">
              <StaffFormInput id="st-email" type="email" value={form.email} placeholder="Tự tạo email hệ thống nếu trống" onChange={(e) => set("email", e.target.value)} />
            </Field>
            <Field label="Xếp vào lớp" htmlFor="st-class">
              <StaffFormSelect
                value={form.classroomId}
                onValueChange={(v) => set("classroomId", v)}
                options={[{ value: NO_CLASS, label: "Chưa xếp lớp" }, ...activeClasses.map((c) => ({ value: c.id, label: `Lớp ${c.className}` }))]}
                className="w-full"
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Ngày sinh" error={shown.dob} htmlFor="st-dob">
              <StaffFormInput id="st-dob" type="date" value={form.dob} onChange={(e) => set("dob", e.target.value)} />
            </Field>
            <Field label="Giới tính">
              <StaffFormSelect
                value={form.gender}
                onValueChange={(v) => set("gender", v as Gender)}
                options={[
                  { value: "MALE", label: "Nam" },
                  { value: "FEMALE", label: "Nữ" },
                  { value: "OTHER", label: "Khác" },
                ]}
                searchable={false}
                className="w-full"
              />
            </Field>
            <Field label="Số điện thoại" error={shown.phoneNumber} htmlFor="st-phone">
              <StaffFormInput id="st-phone" value={form.phoneNumber} placeholder="0912 345 678" onChange={(e) => set("phoneNumber", e.target.value)} />
            </Field>
          </div>

          <Field label="Mật khẩu ban đầu (tùy chọn)" error={shown.password} htmlFor="st-password" hint="Để trống để dùng mặc định {Mã HS}@{năm hiện tại}.">
            <StaffFormInput id="st-password" type="text" value={form.password} placeholder="Từ 6 ký tự trở lên" onChange={(e) => set("password", e.target.value)} />
          </Field>

          {formError && (
            <p role="alert" className="rounded-sm border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-sm text-[var(--accent-danger)]">
              {formError}
            </p>
          )}

          <DialogFooter>
            <button type="button" className="btn-line" disabled={create.isPending} onClick={() => onOpenChange(false)}>
              Hủy
            </button>
            <button type="submit" className="btn-crimson" disabled={create.isPending}>
              {create.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Tạo học sinh
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
