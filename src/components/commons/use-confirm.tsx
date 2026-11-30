"use client";

import * as React from "react";
import { ConfirmDialog } from "./confirm-dialog";

type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary" | "warning";
};

/**
 * The app's own confirm popup in place of the browser's `window.confirm`: `await confirm({...})` resolves true on
 * confirm, false on cancel or close. Render `dialog` once in the component.
 */
export function useConfirm() {
  const [pending, setPending] = React.useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);

  const confirm = React.useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    [],
  );

  const settle = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };

  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      onOpenChange={(open) => !open && settle(false)}
      title={pending?.title ?? ""}
      description={pending?.description}
      confirmLabel={pending?.confirmLabel}
      cancelLabel={pending?.cancelLabel}
      variant={pending?.variant ?? "primary"}
      onConfirm={() => settle(true)}
    />
  );

  return { confirm, dialog };
}
