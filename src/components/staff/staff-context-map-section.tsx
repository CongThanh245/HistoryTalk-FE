"use client";

import { Map as MapIcon } from "lucide-react";
import { ROUTES } from "@/constants/routes";
import { GuardedEditorLink } from "./guarded-editor-link";

/** Where the context sits on the battle map: its pin is placed on the map page (same as the teacher's "Bản đồ"). */
export function StaffContextMapSection({ contextId, contextName, dirty }: { contextId: string; contextName: string; dirty: boolean }) {
  return (
    <div className="flex flex-col gap-3 rounded-sm border border-border-card bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-[var(--content-heading)]">Ghim trên bản đồ</p>
        <p className="text-xs text-[var(--content-muted)]">
          Bản đồ lịch sử mở sẵn “{contextName || "bối cảnh này"}”: đặt ghim, kể diễn biến và đặt điểm camera. Người học thấy ghim khi
          bối cảnh đã xuất bản.
        </p>
      </div>
      <GuardedEditorLink href={`${ROUTES.STAFF.MAP}?battle=${contextId}`} dirty={dirty} className="btn-crimson inline-flex shrink-0">
        <MapIcon className="h-4 w-4" aria-hidden="true" /> Mở bản đồ
      </GuardedEditorLink>
    </div>
  );
}
