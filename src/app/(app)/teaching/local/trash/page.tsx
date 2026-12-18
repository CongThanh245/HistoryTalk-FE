"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryState, localMeta } from "@/components/saas/local-content-ui";
import { SaasShell, formatDate } from "@/components/saas/saas-ui";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import { useLocalTrash, useLocalTrashMutations } from "@/features/saas/hooks-local-content";
import { LOCAL_KIND_LABELS } from "@/features/saas/hooks-teaching";
import type { LocalItem, LocalKind } from "@/services/local-content.service";

/** Teacher: deleted contexts or characters of the school (the kind of the list it was opened from). */
export default function LocalTrashPage() {
  return (
    <React.Suspense fallback={null}>
      <LocalTrash />
    </React.Suspense>
  );
}

function LocalTrash() {
  const kind: LocalKind = useSearchParams().get("kind") === "CHARACTER" ? "CHARACTER" : "CONTEXT";
  const label = LOCAL_KIND_LABELS[kind];
  return (
    <SaasShell
      variant="app"
      title={`Thùng rác · ${label}`}
      description={`${label} đã xóa khỏi Kho tư liệu. Khôi phục để dùng lại, hoặc xóa vĩnh viễn.`}
      backHref={`${ROUTES.TEACHING.LOCAL}?kind=${kind}`}
      backLabel={`Về danh sách ${label.toLowerCase()}`}
    >
      <TrashList key={kind} kind={kind} />
    </SaasShell>
  );
}

function TrashList({ kind }: { kind: LocalKind }) {
  const trash = useLocalTrash(kind);
  const { restore, purge } = useLocalTrashMutations();
  const [purging, setPurging] = React.useState<LocalItem | null>(null);
  const rows = trash.data?.items ?? [];

  return (
    <QueryState isLoading={trash.isLoading} isError={trash.isError} error={trash.error} onRetry={() => void trash.refetch()}>
      {rows.length === 0 ? (
        <EmptyState icon={Trash2} title="Thùng rác trống" description={`Chưa có ${LOCAL_KIND_LABELS[kind].toLowerCase()} nào bị xóa.`} />
      ) : (
        <ul className="divide-y divide-[var(--border-default)] border-y border-[var(--text-primary)]">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-content-heading">{c.name}</p>
                <p className="text-xs text-content-muted">
                  {c.description || c.title ? localMeta(c) : LOCAL_KIND_LABELS[kind]}
                  {c.deletedAt && ` · xóa ${formatDate(c.deletedAt)}`}
                  {c.createdBy?.fullName && ` · ${c.createdBy.fullName}`}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  className="btn-line disabled:opacity-60"
                  disabled={restore.isPending}
                  onClick={() =>
                    restore.mutate(
                      { kind, id: c.id },
                      {
                        onSuccess: () => toast.success(`Đã khôi phục “${c.name}”`),
                        onError: (e) => toast.error(apiErrorMessage(e, "Không khôi phục được.")),
                      },
                    )
                  }
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" /> Khôi phục
                </button>
                <button type="button" className="btn-line text-[var(--accent-danger)]" onClick={() => setPurging(c)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Xóa vĩnh viễn
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!purging}
        onOpenChange={(o) => !o && setPurging(null)}
        variant="danger"
        title={`Xóa vĩnh viễn “${purging?.name ?? ""}”?`}
        description="Nội dung, tài liệu đính kèm và liên kết sẽ bị xóa hẳn khỏi hệ thống. Không thể hoàn tác."
        confirmLabel="Xóa vĩnh viễn"
        onConfirm={() => {
          const target = purging;
          setPurging(null);
          if (!target) return;
          purge.mutate(
            { kind, id: target.id },
            {
              onSuccess: () => toast.success(`Đã xóa vĩnh viễn “${target.name}”`),
              onError: (e) => toast.error(apiErrorMessage(e, "Không xóa được.")),
            },
          );
        }}
      />
    </QueryState>
  );
}
