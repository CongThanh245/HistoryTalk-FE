"use client";

import { Brain, MousePointerClick, PenTool, Trophy, X } from "lucide-react";
import type { PracticeRecord } from "./battle-map-practice-progress";
import styles from "./battle-map-level-picker.module.css";

export type PracticeLevel = "easy" | "hard";

const LEVELS = [
  { id: "easy", name: "Dễ", icon: MousePointerClick, title: "Đặt ký hiệu vào đúng chỗ", text: "Ký hiệu có sẵn, bạn chỉ cần nhớ mỗi cái nằm ở đâu." },
  { id: "hard", name: "Khó", icon: PenTool, title: "Tự vẽ lại từ đầu", text: "Chỉ có bản đồ trống và lời kể từng giai đoạn. Bạn tự vẽ quân và mũi tên đúng phe, đúng giai đoạn rồi so sánh với lược đồ gốc." },
] as const;

/** First step of "Thử thách trí nhớ": pick the level. */
export function BattleMapLevelPicker({ title, records, onPick, onClose }: {
  /** Event title. */
  title: string;
  /** Best result of each level in this browser. */
  records: Record<PracticeLevel, PracticeRecord | null>;
  onPick: (level: PracticeLevel) => void;
  onClose: () => void;
}) {
  return <div className={styles.backdrop}>
    <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="practice-level-title">
      <button type="button" className={styles.close} onClick={onClose} aria-label="Đóng"><X size={18} /></button>
      <p className={styles.eyebrow}><Brain size={15} aria-hidden="true" />Thử thách trí nhớ</p>
      <h1 id="practice-level-title">Chọn mức độ</h1>
      <p className={styles.lead}>{title}</p>
      <div className={styles.levels}>
        {LEVELS.map(level => {
          const record = records[level.id];
          return <button key={level.id} type="button" className={styles.level} autoFocus={level.id === "easy"} onClick={() => onPick(level.id)}>
            <span className={styles.levelHead}>
              <level.icon size={22} aria-hidden="true" />
              <b>{level.name}</b>
              {record && <span className={styles.best} title={`Đã thử ${record.attempts} lần`}>
                <Trophy size={12} aria-hidden="true" />{record.best.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
              </span>}
            </span>
            <strong>{level.title}</strong>
            <span className={styles.levelText}>{level.text}</span>
          </button>;
        })}
      </div>
    </section>
  </div>;
}
