"use client";

import { Loader2, Map as MapIcon } from "lucide-react";
import { ROUTES } from "@/constants/routes";
import { useEventDetail } from "@/features/events/hooks";
import { isBattleMap } from "@/components/historical-map/battle-map.types";
import { isGradableMap } from "@/components/historical-map/battle-map-scoring";
import { GuardedEditorLink } from "./guarded-editor-link";

/**
 * The context's battle map (optional): the drawn lược đồ played as the battle unfolds and used by "Thử thách trí
 * nhớ". Its editor lives on the map page; closing it comes back to this section.
 */
export function StaffContextBattleSection({ contextId, dirty }: { contextId: string; dirty: boolean }) {
  const { data: event, isLoading } = useEventDetail(contextId);
  const map = isBattleMap(event?.battleMap) && event!.battleMap!.imageUrl ? event!.battleMap! : null;
  const phases = map?.phases?.length ?? 0;
  const href = ROUTES.STAFF.BATTLE_EDITOR(contextId, ROUTES.STAFF.CONTEXT_DETAIL(contextId, "battle"));

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--content-muted)]">
        Không bắt buộc. Lược đồ trận đánh phát theo từng giai đoạn khi người học xem trận, và là đề bài của “Thử thách trí nhớ”.
      </p>
      {isLoading ? (
        <p className="flex items-center gap-2 text-sm text-[var(--content-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải lược đồ...
        </p>
      ) : map ? (
        <div className="rounded-sm border border-border-card bg-[var(--bg-elevated)] p-4 text-sm">
          <p className="font-semibold text-[var(--content-heading)]">Đã có lược đồ</p>
          <p className="mt-1 text-[var(--content-muted)]">
            {map.symbols.length} ký hiệu · {map.factions.length} phe · {phases ? `${phases} giai đoạn` : "chưa chia giai đoạn"}
          </p>
          <p className="mt-1 text-xs text-[var(--content-muted)]">
            {isGradableMap(map) ? "Người học chơi được “Thử thách trí nhớ”." : "Chưa đủ ký hiệu để mở “Thử thách trí nhớ”."}
          </p>
        </div>
      ) : (
        <p className="rounded-sm border border-dashed border-[var(--border-strong)] px-4 py-3 text-sm text-[var(--content-muted)]">
          Bối cảnh chưa có lược đồ trận đánh.
        </p>
      )}
      <GuardedEditorLink href={href} dirty={dirty} className="btn-crimson inline-flex">
        <MapIcon className="h-4 w-4" aria-hidden="true" /> {map ? "Mở trình soạn lược đồ" : "Soạn lược đồ"}
      </GuardedEditorLink>
    </div>
  );
}
