"use client";

import { useSessionStore } from "@/store/session.store";
import { resetClientAuth } from "@/features/auth/auth-cookies";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function SessionExpiredDialog() {
  const isExpired = useSessionStore((s) => s.isExpired);
  const hideExpired = useSessionStore((s) => s.hideExpired);

  const handleConfirm = () => {
    resetClientAuth();
    hideExpired();
    // Already on the sign-in form (sent there by the server): just show it. Elsewhere, keep the page to come back to.
    const { pathname, search } = window.location;
    if (pathname === "/login") return;
    window.location.replace(`/login?next=${encodeURIComponent(pathname + search)}`);
  };

  return (
    <AlertDialog open={isExpired}>
      <AlertDialogContent
        onEscapeKeyDown={(e) => e.preventDefault()}
        // Above every other layer (dialogs z-110, alerts z-120, toasts): an expired session must never hide behind a modal.
        overlayClassName="z-[9999]"
        className="z-[9999] bg-bg-surface border-[var(--text-primary)]"
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="archive-title text-2xl">
            Phiên đăng nhập đã hết hạn
          </AlertDialogTitle>
          <AlertDialogDescription>
            Vui lòng đăng nhập lại để tiếp tục sử dụng HistoryTalk.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={handleConfirm}>
            Đăng nhập lại
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
