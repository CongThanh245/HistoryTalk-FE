"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";

/**
 * Link to a full-screen editor (story, battle map) from a form. Those editors save on their own, but the form
 * does not: following the link with unsaved form changes would drop them silently (a client navigation fires
 * no "beforeunload"), so ask first.
 */
export function GuardedEditorLink({
  href,
  dirty,
  className,
  children,
}: {
  href: string;
  /** The form has changes that are not saved yet. */
  dirty: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  return (
    <>
      <Link
        href={href}
        className={className}
        onClick={(e) => {
          if (!dirty) return;
          e.preventDefault();
          setConfirmOpen(true);
        }}
      >
        {children}
      </Link>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Bạn có thay đổi chưa lưu"
        description="Các thay đổi trong form này chưa được lưu và sẽ mất nếu mở trình soạn bây giờ. Ở lại để bấm Lưu trước, hoặc bỏ các thay đổi đó."
        confirmLabel="Bỏ thay đổi và mở"
        cancelLabel="Ở lại để lưu"
        variant="danger"
        onConfirm={() => {
          setConfirmOpen(false);
          router.push(href);
        }}
      />
    </>
  );
}
