"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Eye, EyeOff, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResetPassword } from "@/features/auth/hooks";

type AuthError = {
  response?: {
    data?: {
      message?: string;
    };
  };
  message?: string;
};

interface ResetPasswordFormProps {
  token: string;
}

export default function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const resetPassword = useResetPassword();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!token) {
      toast.error("Liên kết đặt lại mật khẩu không hợp lệ");
      return;
    }

    if (password.length < 8 || password.length > 100) {
      toast.error("Mật khẩu từ 8 đến 100 ký tự");
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Mật khẩu không khớp");
      return;
    }

    resetPassword.mutate(
      { token, newPassword: password, confirmPassword },
      {
        onSuccess: () =>
          toast.success("Đã đặt lại mật khẩu", {
            description: "Vui lòng đăng nhập bằng mật khẩu mới.",
          }),
        onError: (err: AuthError) =>
          toast.error("Không thể đặt lại mật khẩu", {
            description:
              err?.response?.data?.message ??
              err?.message ??
              "Vui lòng thử lại sau.",
          }),
      },
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-5 py-10 bg-[var(--bg-main)]">
      <div className="w-full max-w-md">
        <Link
          href="/login"
          className="archive-link mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại đăng nhập
        </Link>

        <div className="rounded-sm border border-border-card border-t-[3px] border-t-[var(--accent-gold)] p-6 sm:p-8 bg-[var(--bg-surface)]">
          <div className="mb-6 flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm bg-[var(--text-primary)] text-[var(--text-inverse)]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="archive-title mt-1 text-[28px]">
                Đặt lại mật khẩu
              </h1>
              <p className="mt-1 text-sm leading-6 text-content-muted">
                Tạo mật khẩu mới cho tài khoản HistoryTalk của bạn.
              </p>
            </div>
          </div>

          {!token && (
            <p className="mb-4 rounded-sm border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-sm text-[var(--accent-danger)]">
              Thiếu mã đặt lại mật khẩu. Vui lòng mở đúng liên kết trong email.
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <PasswordField
              id="password"
              label="Mật khẩu mới"
              value={password}
              show={showPassword}
              onChange={setPassword}
              onToggle={() => setShowPassword((value) => !value)}
            />
            <PasswordField
              id="confirmPassword"
              label="Xác nhận mật khẩu"
              value={confirmPassword}
              show={showConfirmPassword}
              onChange={setConfirmPassword}
              onToggle={() => setShowConfirmPassword((value) => !value)}
            />

            {confirmPassword && password !== confirmPassword && (
              <p className="text-xs text-[var(--accent-danger)]">Mật khẩu không khớp</p>
            )}

            <Button
              type="submit"
              disabled={resetPassword.isPending || !token}
              className="h-11 w-full rounded-sm border-0 text-[13px] font-bold uppercase tracking-[0.08em] shadow-none bg-[var(--accent-gold)] text-[#FFFFFF] hover:bg-[var(--accent-bronze)]"
            >
              {resetPassword.isPending ? "Đang cập nhật..." : "Đặt lại mật khẩu"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

function PasswordField({
  id,
  label,
  value,
  show,
  onChange,
  onToggle,
}: {
  id: string;
  label: string;
  value: string;
  show: boolean;
  onChange: (value: string) => void;
  onToggle: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label
        htmlFor={id}
        className="text-[11px] font-bold uppercase tracking-[0.1em] text-content-text"
      >
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 rounded-sm pr-10 text-sm shadow-none focus-visible:ring-0 focus-visible:border-[var(--accent-gold)] bg-[var(--bg-elevated)] border-[var(--text-primary)] text-content-text placeholder:text-[var(--text-muted)]"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={onToggle}
          className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-content-muted"
        >
          {show ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}
