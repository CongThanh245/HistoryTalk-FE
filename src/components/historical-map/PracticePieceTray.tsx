"use client";

import { useEffect, useState } from "react";
import { MousePointerClick, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { LinePath, SymbolGlyph } from "./BattleMapCanvas";
import { controlPoints, pointsRect } from "./battle-path";
import { isLineSymbol, SYMBOL_LABELS, type BattleMap, type BattleSymbol } from "./battle-map.types";
import styles from "./battle-map-editor.module.css";

/** The piece as it will look on the map: arrows keep their real shape and direction, so two of them can be told apart. */
function PieceThumb({ piece, color, aspect }: { piece: BattleSymbol; color: string; aspect: number }) {
  if (!isLineSymbol(piece.type)) {
    return <span className={styles.pieceThumb} style={{ color }}>
      <span style={{ transform: `rotate(${piece.rotation}deg)` }}><SymbolGlyph type={piece.type} /></span>
    </span>;
  }
  const r = pointsRect(controlPoints(piece, aspect));
  // A long arrow shrinks a lot here: a heavier stroke keeps its head, so its direction, readable.
  const weight = Math.max(1, r.w / 13, r.h / aspect / 8);
  const pad = 2 + weight;
  return <span className={styles.pieceThumb}>
    <svg viewBox={`${r.x - pad} ${r.y / aspect - pad} ${r.w + 2 * pad} ${r.h / aspect + 2 * pad}`} aria-hidden="true">
      <LinePath symbol={{ ...piece, id: `thumb-${piece.id}`, weight }} aspect={aspect} color={color} />
    </svg>
  </span>;
}

/** "Thử thách trí nhớ": the symbols of the current step, ready to be put on the map. */
export function PracticePieceTray({ pieces, map, armedId, onArm, onSelect, onTakeBack }: {
  /** Pieces of the current step. */
  pieces: BattleSymbol[];
  map: BattleMap;
  /** Piece the next click on the map puts down. */
  armedId: string | null;
  onArm: (id: string | null) => void;
  onSelect: (id: string) => void;
  onTakeBack: (id: string) => void;
}) {
  const [aspect, setAspect] = useState(1.6);
  useEffect(() => {
    let cancelled = false;
    const image = new window.Image();
    image.onload = () => { if (!cancelled && image.naturalWidth && image.naturalHeight) setAspect(image.naturalWidth / image.naturalHeight); };
    image.src = map.imageUrl;
    return () => { cancelled = true; };
  }, [map.imageUrl]);

  const placedIds = new Set(map.symbols.map(s => s.id));
  const waiting = pieces.filter(p => !placedIds.has(p.id));
  const placed = pieces.filter(p => placedIds.has(p.id));
  const content = (p: BattleSymbol) => {
    const faction = map.factions.find(f => f.id === p.factionId);
    return <>
      <PieceThumb piece={p} color={faction?.color ?? "#b91c1c"} aspect={aspect} />
      <span className={styles.layerText}><strong>{SYMBOL_LABELS[p.type]}</strong><small>{faction?.name}</small></span>
    </>;
  };

  return <div className={styles.tabPanel} data-tour="practice-tools">
    <div className={styles.group}>
      <h2>Chưa đặt ({waiting.length})</h2>
      {waiting.length > 0
        ? <p className={styles.hint}><MousePointerClick size={14} /><span><b>Bấm</b> một ký hiệu rồi bấm vào chỗ của nó trên bản đồ, hoặc <b>kéo thả</b> thẳng vào.</span></p>
        : <p className={styles.hint}>{pieces.length ? "Đã đặt hết. Kéo ký hiệu trên bản đồ nếu muốn chỉnh lại." : "Bước này không có ký hiệu cần đặt."}</p>}
      {waiting.length > 0 && <ul className={styles.layerList}>
        {waiting.map(p => <li key={p.id}>
          <button type="button" className={cn(styles.piece, armedId === p.id && styles.pieceArmed)} aria-pressed={armedId === p.id} draggable
            onDragStart={e => {
              e.dataTransfer.setData("application/x-battle-symbol", p.type);
              e.dataTransfer.effectAllowed = "copy";
              onArm(p.id);
            }}
            onClick={() => onArm(armedId === p.id ? null : p.id)}>
            {content(p)}
          </button>
        </li>)}
      </ul>}
    </div>
    {placed.length > 0 && <div className={styles.group}>
      <h2>Đã đặt ({placed.length})</h2>
      <ul className={styles.layerList}>
        {placed.map(p => <li key={p.id}>
          <button type="button" className={styles.piece} title="Tìm trên bản đồ" onClick={() => onSelect(p.id)}>{content(p)}</button>
          <button type="button" className={styles.iconButton} aria-label={`Lấy ${SYMBOL_LABELS[p.type]} ra khỏi bản đồ`} title="Lấy ra khỏi bản đồ" onClick={() => onTakeBack(p.id)}><Undo2 size={14} /></button>
        </li>)}
      </ul>
    </div>}
  </div>;
}
