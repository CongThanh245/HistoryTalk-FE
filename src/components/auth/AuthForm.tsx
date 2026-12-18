"use client";

import { schoolErrorCode, stripErrorCode } from "@/lib/utils/api-error";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, X, LogIn } from "lucide-react";
import { toast } from "sonner";
import { useGoogleLogin, useLogin, useRegister, useResendVerification } from "@/features/auth/hooks";
import { BrandLogo } from "@/components/commons/brand-logo";
import { cn } from "@/lib/utils/cn";
import { ForgotPasswordDialog } from "@/components/auth/ForgotPasswordForm";
import { refreshAccessToken } from "@/configs/axios.client";
import { useAuthStore } from "@/store/auth.store";
import { getRoleHome } from "@/constants/roles";
import { safeNextPath } from "@/lib/utils/safe-next-path";

interface AuthFormProps {
  mode: "login" | "register";
  /** The page a signed-out visitor was sent here from (?next=…): said in a notice, so the redirect is not a mystery. */
  nextPath?: string | null;
}

/** Names of the pages that need an account, for the "sign in to open …" notice. */
const PAGE_NAMES: [prefix: string, name: string][] = [
  ["/grades", "Tiến độ học tập"],
  ["/profile", "Hồ sơ"],
  ["/chat-history", "Lịch sử trò chuyện"],
  ["/chat", "Trò chuyện với nhân vật"],
  ["/map", "Bản đồ lịch sử"],
  ["/quiz", "Câu đố lịch sử"],
  ["/classes", "Lớp học"],
  ["/assignments", "Bài tập"],
  ["/payment", "Thanh toán"],
  ["/home", "Trang chủ"],
];
const pageNameOf = (path: string) => PAGE_NAMES.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`))?.[1];

type AuthError = {
  response?: {
    data?: {
      message?: string;
    };
  };
  message?: string;
};

type GoogleCredentialResponse = {
  credential?: string;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              type?: "standard" | "icon";
              shape?: "rectangular" | "pill" | "circle" | "square";
              text?: "signin_with" | "signup_with" | "continue_with";
              width?: number;
              /** Button language (Google Identity Services); without it the browser's language is used. */
              locale?: string;
            },
          ) => void;
        };
      };
    };
  }
}

const GOOGLE_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const GOOGLE_AUTH_MODE = process.env.NEXT_PUBLIC_GOOGLE_AUTH_MODE ?? "id_token";
const GOOGLE_OAUTH_START_URL =
  process.env.NEXT_PUBLIC_GOOGLE_OAUTH_START_URL ??
  `${process.env.NEXT_PUBLIC_API_BASE_URL ?? ""}${(
    process.env.NEXT_PUBLIC_API_BASE_PATH ?? "/api/v1"
  ).replace(/\/api\/v1\/?$/, "")}/oauth2/authorization/google`;

/** Google's "G" in its four brand colours (kept as is on hover, like Google's own button). */
function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.5z" />
    </svg>
  );
}

export default function AuthForm({ mode, nextPath }: AuthFormProps) {
  const router = useRouter();
  const googleButtonRef = useRef<HTMLDivElement | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [userName, setUserName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [forgotOpen, setForgotOpen] = useState(false);

  const isRegister = mode === "register";

  // Sent here by the server because the session cookie is gone, while this browser still holds the old session:
  // try its refresh token. Still valid → straight back to the page; refused → refreshAccessToken() raises the
  // "Phiên đăng nhập đã hết hạn" dialog, and its button clears the old session and leaves this form.
  useEffect(() => {
    if (mode !== "login") return;
    const restore = () => {
      const { tokens, user } = useAuthStore.getState();
      if (!tokens?.refreshToken || !user) return;
      refreshAccessToken()
        .then(() => router.replace(safeNextPath(nextPath) ?? getRoleHome(user.role)))
        .catch(() => {});
    };
    if (useAuthStore.persist.hasHydrated()) restore();
    else return useAuthStore.persist.onFinishHydration(restore);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const login = useLogin();
  const googleLogin = useGoogleLogin();
  const register = useRegister();
  const resendVerification = useResendVerification();

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  function handleResendVerification() {
    if (!unverifiedEmail) return;
    resendVerification.mutate(
      { email: unverifiedEmail },
      {
        onSuccess: () => {
          setResendCooldown(60);
          toast.success("Đã gửi lại email xác thực", {
            description: "Vui lòng kiểm tra hộp thư Gmail của bạn.",
          });
        },
        onError: (err: AuthError) => {
          toast.error("Không thể gửi lại email", {
            description:
              err?.response?.data?.message ??
              err?.message ??
              "Vui lòng thử lại sau.",
          });
        },
      },
    );
  }

  const loading = login.isPending || register.isPending || googleLogin.isPending;
  const usesRedirectGoogleLogin = GOOGLE_AUTH_MODE === "redirect";

  useEffect(() => {
    if (usesRedirectGoogleLogin) return;
    if (!GOOGLE_CLIENT_ID || !googleButtonRef.current) return;
    const googleClientId = GOOGLE_CLIENT_ID;

    let disposed = false;

    function renderGoogleButton() {
      if (disposed || !window.google || !googleButtonRef.current) return;

      googleButtonRef.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => {
          if (!response.credential) {
            toast.error("Không nhận được Google ID token");
            return;
          }

          googleLogin.mutate(
            { idToken: response.credential },
            {
              onError: (err: AuthError) =>
                toast.error("Đăng nhập Google thất bại", {
                  description:
                    err?.response?.data?.message ??
                    err?.message ??
                    "Vui lòng thử lại.",
                }),
            },
          );
        },
      });
      const buttonWidth = Math.min(
        360,
        googleButtonRef.current.offsetWidth || 360,
      );
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: "outline",
        size: "large",
        type: "standard",
        shape: "rectangular",
        text: isRegister ? "signup_with" : "signin_with",
        width: buttonWidth,
        locale: "vi",
      });
    }

    if (window.google) {
      renderGoogleButton();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        `script[src="${GOOGLE_SCRIPT_SRC}"]`,
      );
      const script = existingScript ?? document.createElement("script");

      script.src = GOOGLE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = renderGoogleButton;

      if (!existingScript) {
        document.head.appendChild(script);
      }
    }

    return () => {
      disposed = true;
    };
  }, [googleLogin, isRegister, usesRedirectGoogleLogin]);

  function handleGoogleRedirect() {
    window.location.href = GOOGLE_OAUTH_START_URL;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Empty fields are caught here instead of costing a request that the backend rejects anyway.
    if (!email.trim() || !password || (isRegister && !userName.trim())) {
      toast.error(isRegister ? "Vui lòng nhập đủ tên người dùng, email và mật khẩu" : "Vui lòng nhập email và mật khẩu");
      return;
    }

    if (isRegister) {
      // RegisterRequest: user name 3–50, password ≥ 8 (the backend answers these with a general message only).
      const nameLength = userName.trim().length;
      if (nameLength < 3 || nameLength > 50) {
        toast.error("Tên người dùng từ 3 đến 50 ký tự");
        return;
      }
      if (password.length < 8) {
        toast.error("Mật khẩu tối thiểu 8 ký tự");
        return;
      }
      if (password !== confirmPassword) {
        toast.error("Mật khẩu không khớp");
        return;
      }
      register.mutate(
        { userName: userName.trim(), email: email.trim(), password, confirmPassword },
        {
          onSuccess: () => {
            toast.success("Đã đăng ký tài khoản", {
              description: "Vui lòng kiểm tra hộp thư Gmail để xác thực tài khoản.",
            });
            router.push(`/verify-email?email=${encodeURIComponent(email.trim())}`);
          },
          onError: (err: AuthError) =>
            toast.error("Đăng ký thất bại", {
              description: err?.response?.data?.message ?? "Vui lòng thử lại",
            }),
        },
      );
    } else {
      login.mutate(
        { email: email.trim(), password },
        {
          onError: (err: AuthError) => {
            const message = err?.response?.data?.message ?? err?.message ?? "Email hoặc mật khẩu không đúng";
            const code = schoolErrorCode(message);
            if (code === "EMAIL_NOT_VERIFIED") {
              setUnverifiedEmail(email.trim());
            } else {
              setUnverifiedEmail(null);
            }
            toast.error("Đăng nhập thất bại", {
              // Any locked / deactivated account (graduated student, disabled teacher, school admin or customer) gets
              // "ACCOUNT_DEACTIVATED: …", so the text must not assume the user is a student.
              description:
                code === "ACCOUNT_DEACTIVATED"
                  ? "Tài khoản đã bị vô hiệu hóa hoặc ngừng hoạt động. Vui lòng liên hệ quản trị viên nhà trường hoặc HistoryTalk nếu cần hỗ trợ."
                  : stripErrorCode(message),
            });
          },
        },
      );
    }
  }

  return (
    <div className="fixed inset-0 flex overflow-hidden bg-[var(--bg-main)]">
      <ForgotPasswordDialog
        open={forgotOpen}
        onOpenChange={setForgotOpen}
        defaultEmail={email.includes("@") ? email.trim() : ""}
      />
      {/* ── Left — Hero ── */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden flex-col bg-[var(--bg-deep)] border-r border-[var(--text-primary)]">
        <div
          aria-hidden
          className="absolute inset-0 bg-cover bg-center pointer-events-none"
          style={{
            backgroundImage: "url('/banner.png')",
          }}
        />
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(90deg, color-mix(in srgb, var(--bg-surface) 96%, transparent) 0%, color-mix(in srgb, var(--bg-surface) 84%, transparent) 36%, color-mix(in srgb, var(--bg-surface) 40%, transparent) 68%, color-mix(in srgb, var(--bg-surface) 12%, transparent) 100%)",
          }}
        />
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.045] pointer-events-none"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          }}
        />
        <div className="relative z-20 p-14 flex flex-col justify-between h-full">
          <div className="max-w-[460px]">
            <h1 className="archive-title mt-3 mb-5 text-[clamp(40px,4.4vw,60px)]">
              Khám phá lịch sử
              <br />
              theo cách
              <br />
              <em>hoàn toàn mới.</em>
            </h1>
            <div className="mb-5 h-px w-16 bg-[var(--accent-gold)]" aria-hidden="true" />
            <p className="text-base leading-relaxed max-w-sm text-content-text">
              Chat với nhân vật lịch sử, khám phá sự kiện qua dòng thời gian và
              kiểm tra kiến thức của bạn.
            </p>
          </div>
          <div className="flex items-end justify-between gap-6">
            <BrandLogo size="large" />
          </div>
        </div>
      </div>

      {/* ── Right — Form ── */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-5 sm:p-8 relative overflow-y-auto bg-[var(--bg-surface)]">
        <button
          onClick={() => router.push("/")}
          tabIndex={-1}
          className="absolute top-6 right-6 rounded-sm border border-transparent p-1.5 transition-colors cursor-pointer text-content-muted hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="w-full max-w-md sm:max-w-xl lg:max-w-md space-y-7">
          {/* Tabs */}
          <div className="grid grid-cols-2 border-b border-[var(--text-primary)] font-display text-[20px] font-bold uppercase tracking-[0.02em]">
            <Link
              href="/register"
              className={cn(
                "-mb-px pb-2.5 text-center transition-colors border-b-[3px]",
                isRegister
                  ? "text-content-heading border-[var(--accent-gold)]"
                  : "text-content-muted border-transparent hover:text-content-heading",
              )}
            >
              Đăng ký
            </Link>
            <Link
              href="/login"
              className={cn(
                "-mb-px pb-2.5 text-center transition-colors border-b-[3px]",
                !isRegister
                  ? "text-content-heading border-[var(--accent-gold)]"
                  : "text-content-muted border-transparent hover:text-content-heading",
              )}
            >
              Đăng nhập
            </Link>
          </div>

          {mode === "login" && nextPath?.startsWith("/") && (
            <div role="status" className="flex items-start gap-2.5 rounded-sm border border-[var(--accent-gold)] bg-[var(--bg-elevated)] px-3.5 py-3 text-sm leading-relaxed text-content-text">
              <LogIn className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
              <p>
                {pageNameOf(nextPath) ? <>Đăng nhập để mở <b>{pageNameOf(nextPath)}</b>.</> : "Bạn cần đăng nhập để mở trang này."}{" "}
                Sau khi đăng nhập, bạn sẽ được đưa lại đúng trang đó.
              </p>
            </div>
          )}

          <div className="space-y-5">
            {/* Google button */}
            <div
              className="flex min-h-12 w-full items-center justify-center"
              aria-disabled={loading}
            >
              {usesRedirectGoogleLogin ? (
                <Button
                  type="button"
                  onClick={handleGoogleRedirect}
                  disabled={loading}
                  className="h-12 w-full rounded-sm border text-sm font-semibold shadow-none bg-[var(--bg-elevated)] border-[var(--text-primary)] text-content-text hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]"
                  variant="outline"
                >
                  <GoogleIcon />
                  Tiếp tục với Google
                </Button>
              ) : GOOGLE_CLIENT_ID ? (
                <div ref={googleButtonRef} className={loading ? "opacity-60" : ""} />
              ) : (
                <button
                  type="button"
                  disabled
                  className="h-12 w-full rounded-sm border text-sm font-medium opacity-60 bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-text"
                >
                  Thiếu NEXT_PUBLIC_GOOGLE_CLIENT_ID
                </button>
              )}
            </div>

            {/* Divider */}
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[var(--border-strong)]" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-3 text-[10px] font-bold uppercase tracking-[0.12em] bg-[var(--bg-surface)] text-content-subtle">
                  hoặc email
                </span>
              </div>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {!isRegister && unverifiedEmail && (
                <div className="rounded-sm border border-[var(--accent-gold)] bg-[var(--bg-elevated)] p-3 text-xs leading-5 text-content-text space-y-2">
                  <p>
                    Tài khoản <strong>{unverifiedEmail}</strong> chưa được xác thực email.
                  </p>
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resendVerification.isPending || resendCooldown > 0}
                    className="font-bold uppercase tracking-[0.06em] text-[var(--accent-gold)] hover:text-[var(--accent-bronze)] disabled:opacity-60 cursor-pointer"
                  >
                    {resendVerification.isPending
                      ? "Đang gửi..."
                      : resendCooldown > 0
                        ? `Gửi lại sau ${resendCooldown}s`
                        : "Gửi lại email xác thực"}
                  </button>
                </div>
              )}
              {/* Username — chỉ hiện khi register */}
              {isRegister && (
                <div className="space-y-1.5">
                  <Label
                    htmlFor="userName"
                    className="text-[11px] font-bold uppercase tracking-[0.1em] text-content-text"
                  >
                    Tên người dùng
                  </Label>
                  <Input
                    id="userName"
                    type="text"
                    placeholder="Nhập tên người dùng"
                    value={userName}
                    autoFocus={isRegister}
                    onChange={(e) => setUserName(e.target.value)}
                    className="h-11 text-sm rounded-sm shadow-none focus-visible:ring-0 focus-visible:border-[var(--accent-gold)] bg-[var(--bg-elevated)] border-[var(--text-primary)] text-content-text placeholder:text-[var(--text-muted)]"
                  />
                </div>
              )}

              {/* Email */}
              <div className="space-y-1.5">
                <Label
                  htmlFor="email"
                  className="text-[11px] font-bold uppercase tracking-[0.1em] text-content-text"
                >
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="Nhập địa chỉ email của bạn"
                  value={email}
                  autoFocus={!isRegister}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-11 text-sm rounded-sm shadow-none focus-visible:ring-0 focus-visible:border-[var(--accent-gold)] bg-[var(--bg-elevated)] border-[var(--text-primary)] text-content-text placeholder:text-[var(--text-muted)]"
                />
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <Label
                    htmlFor="password"
                    className="text-[11px] font-bold uppercase tracking-[0.1em] text-content-text"
                  >
                    Mật khẩu
                  </Label>
                  {!isRegister && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setForgotOpen(true)}
                      className="text-xs underline-offset-2 hover:underline text-gold-on-light"
                    >
                      Quên mật khẩu?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Nhập mật khẩu của bạn"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-11 text-sm rounded-sm pr-10 shadow-none focus-visible:ring-0 focus-visible:border-[var(--accent-gold)] bg-[var(--bg-elevated)] border-[var(--text-primary)] text-content-text placeholder:text-[var(--text-muted)]"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-content-muted"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {isRegister && (
                  <p className="text-xs text-content-subtle">
                    Tối thiểu 8 ký tự, bao gồm chữ hoa, chữ thường và số
                  </p>
                )}
              </div>

              {/* Confirm Password — chỉ hiện khi register */}
              {isRegister && (
                <div className="space-y-1.5">
                  <Label
                    htmlFor="confirmPassword"
                    className="text-[11px] font-bold uppercase tracking-[0.1em] text-content-text"
                  >
                    Xác nhận mật khẩu
                  </Label>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder="Nhập lại mật khẩu của bạn"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="h-11 text-sm rounded-sm pr-10 shadow-none focus-visible:ring-0 focus-visible:border-[var(--accent-gold)] bg-[var(--bg-elevated)] border-[var(--text-primary)] text-content-text placeholder:text-[var(--text-muted)]"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() =>
                        setShowConfirmPassword(!showConfirmPassword)
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-content-muted"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {confirmPassword && password !== confirmPassword && (
                    <p className="text-xs text-[var(--accent-danger)]">
                      Mật khẩu không khớp
                    </p>
                  )}
                </div>
              )}

              {/* Submit */}
              <Button
                type="submit"
                className="w-full h-11 rounded-sm border-0 cursor-pointer mt-2 text-[13px] font-bold uppercase tracking-[0.08em] shadow-none bg-[var(--accent-gold)] text-[#FFFFFF] hover:bg-[var(--accent-bronze)]"
                disabled={loading}
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <svg
                      className="animate-spin h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      />
                    </svg>
                    {isRegister ? "Đang đăng ký..." : "Đang đăng nhập..."}
                  </span>
                ) : isRegister ? (
                  "Đăng ký"
                ) : (
                  "Đăng nhập"
                )}
              </Button>
            </form>

            {/* Terms */}
            <p className="text-xs text-center text-content-subtle">
              Bằng cách nhấp {isRegister ? "Đăng ký" : "Đăng nhập"}, bạn chấp
              nhận{" "}
              <Link
                href="/terms"
                className="hover:underline text-gold-on-light"
              >
                Điều khoản dịch vụ
              </Link>{" "}
              và{" "}
              <Link
                href="/privacy"
                className="hover:underline text-gold-on-light"
              >
                Chính sách quyền riêng tư
              </Link>{" "}
              của HistoryTalk.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
