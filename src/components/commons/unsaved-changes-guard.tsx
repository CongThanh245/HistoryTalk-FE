"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";

/**
 * Asks before an in-app link (sidebar, breadcrumb, header) leaves a form with unsaved changes. A client navigation
 * fires no "beforeunload", so without this the changes vanish silently. Closing the tab is covered here too.
 */
export function UnsavedChangesGuard({ dirty }: { dirty: boolean }) {
  const router = useRouter();
  const [target, setTarget] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setTarget(url.pathname + url.search + url.hash);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    // Capture phase: runs before Next's own link handler.
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [dirty]);

  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => !open && setTarget(null)}
      title="Bạn có thay đổi chưa lưu"
      description="Các thay đổi trên trang này sẽ mất nếu bạn rời đi bây giờ."
      confirmLabel="Bỏ thay đổi và rời đi"
      cancelLabel="Ở lại"
      variant="danger"
      onConfirm={() => {
        if (target) router.push(target);
        setTarget(null);
      }}
    />
  );
}
