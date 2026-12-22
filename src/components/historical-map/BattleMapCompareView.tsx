"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CircleHelp, Eye, PenLine, RotateCcw, X } from "lucide-react";
import { BattleMapCanvas } from "./BattleMapCanvas";
import { ANSWER_PREFIX, buildCompareMap, COMPARE_FACTIONS } from "./battle-map-practice";
import { missingHints, nextRankAt, practiceRank, type PracticeRecord } from "./battle-map-practice-progress";
import { CORRECT_SCORE, type BattleMapScore } from "./battle-map-scoring";
import { SYMBOL_LABELS, type BattleMap } from "./battle-map.types";
import styles from "./battle-map-compare.module.css";

const colorOf = (id: string) => COMPARE_FACTIONS.find(f => f.id === id)?.color;
const formatPercent = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/** A press shorter than this toggles the original map; a longer one only shows it while held. */
const HOLD_MS = 300;

export interface BattleMapAssignmentMeta {
  compareCount: number;
  maxCompareCount: number;
  penaltyPerCompare: number;
  estimatedScore?: number | null;
  finalScore?: number | null;
  reviewMode?: boolean;
}

/** "Kết quả so sánh": score and rank, progress against earlier tries, what is missing, and the maps side by side. */
export function BattleMapCompareView({ title, answer, attempt, score, progress, drawn = false, assignmentMeta, onSubmitFinal, onContinue, onRestart, onClose }: {
  /** Event title. */
  title: string;
  answer: BattleMap;
  attempt: BattleMap;
  score: BattleMapScore;
  /** This browser's record before and after this comparison. */
  progress?: { previous: PracticeRecord | null; record: PracticeRecord };
  /** The learner drew every symbol from scratch (hard level) instead of placing given ones. */
  drawn?: boolean;
  /** Assignment mode metadata: compare penalty + read-only review mode. */
  assignmentMeta?: BattleMapAssignmentMeta;
  /** Final submit callback when preview-comparing inside an assignment. */
  onSubmitFinal?: () => void;
  /** "Vẽ tiếp": back to the drawing. */
  onContinue: () => void;
  /** "Làm lại": a blank sheet. */
  onRestart?: () => void;
  /** "Đóng": back to the battle page. */
  onClose: () => void;
}) {
  // The comparison is shown by default; the original map shows while the button is held, or stays after a tap.
  const [pinned, setPinned] = useState(false);
  const [holding, setHolding] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const pressStart = useRef(0);
  /**
   * A graded assignment's preview comparison ("So sánh thử") must not reveal the answer, or one try would be enough
   * to copy it: only the learner's own symbols are shown, coloured by status, and the original map stays hidden.
   * The review after the final submission shows everything.
   */
  const hideAnswer = !!assignmentMeta && !assignmentMeta.reviewMode;
  const showAnswer = !hideAnswer && (pinned || holding);
  /** The easy level gives every symbol, so nothing is missing or extra: a symbol is in place, misplaced or not placed. */
  const placing = !assignmentMeta && !drawn;
  const compareMap = useMemo(() => {
    const built = buildCompareMap(answer, attempt, score);
    const full = placing ? { ...built, factions: built.factions.map(f =>
      f.id === "cmp-missed" ? { ...f, name: "Vị trí đúng" } : f.id === "cmp-extra" ? { ...f, name: "Sai chỗ" } : f) } : built;
    return hideAnswer ? { ...full, symbols: full.symbols.filter(s => !s.id.startsWith(ANSWER_PREFIX)) } : full;
  }, [answer, attempt, score, hideAnswer, placing]);
  const hints = useMemo(() => missingHints(answer, score), [answer, score]);
  /** "Thành / đồn lũy: sai phe (đáp án là Quân Pháp)" per near miss, shown when the "Gần đúng" row is hovered or tapped. */
  const partialReasons = useMemo(() => compareMap.symbols.filter(s => s.factionId === "cmp-partial")
    .map(s => ({ id: s.id, type: SYMBOL_LABELS[s.type], reason: s.label.replace(/^Gần đúng:?\s*/, "") || "lệch vị trí" })), [compareMap]);
  const correct = score.matches.filter(m => m.score >= CORRECT_SCORE).length;
  const wrongStep = score.matches.filter(m => m.wrongStep).length;
  const partial = score.matches.length - correct - wrongStep;
  const rank = practiceRank(score.percent);
  const nextAt = nextRankAt(score.percent);

  const previous = progress?.previous ?? null;
  const isNewBest = score.percent > 0 && !!previous && score.percent > previous.best;

  // Esc goes back to the drawing; captured so the editor underneath does not close as well.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onContinue();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onContinue]);

  const stats = placing ? [
    { id: "cmp-correct", label: "Đúng chỗ", value: correct, hint: "Đặt đúng vị trí." },
    { id: "cmp-partial", label: "Gần đúng", value: partial, hint: "Lệch vị trí, hoặc nằm ở chỗ của một ký hiệu cùng nhóm. Không tính điểm." },
    { id: "cmp-extra", label: "Sai chỗ", value: score.extraIds.length, hint: "Đặt quá xa vị trí đúng." },
    { id: "cmp-missed", label: "Chưa đặt", value: score.answerCount - score.attemptCount, hint: "Ký hiệu còn trong danh sách." },
  ] : [
    { id: "cmp-correct", label: "Đúng", value: correct, hint: "Đúng loại, đúng phe, đúng chỗ." },
    { id: "cmp-partial", label: "Gần đúng", value: partial, hint: `Lệch vị trí, khác loại cùng nhóm hoặc khác phe.${drawn ? " Không tính điểm." : ""}` },
    ...(drawn && answer.phases?.length ? [{ id: "cmp-step", label: "Sai giai đoạn", value: wrongStep, hint: "Đúng loại, đúng phe, đúng chỗ nhưng ở giai đoạn khác. Còn 50% điểm." }] : []),
    { id: "cmp-missed", label: "Thiếu", value: score.missedIds.length, hint: "Có trong lược đồ gốc, bạn chưa vẽ." },
    { id: "cmp-extra", label: "Thừa / sai", value: score.extraIds.length, hint: "Bạn vẽ nhưng lược đồ gốc không có ở đó." },
  ];

  // One canvas whose symbols change, never two swapped by key: a fresh canvas started back at 100% zoom with its
  // image loading again, so peeking while zoomed in jumped and the symbols flashed. Both maps share the image.
  const canvas = <BattleMapCanvas
    value={showAnswer ? answer : compareMap}
    title={showAnswer ? `Lược đồ gốc ${title}` : `So sánh lược đồ ${title}`}
    legendTitle={showAnswer ? undefined : "Chú giải so sánh"}
    legendDefaultOpen={false}
    symbolView={showAnswer ? undefined : s => ({ dim: s.factionId === "cmp-answer" })} />;

  return <section className={styles.compare} role="dialog" aria-modal="true" aria-labelledby="battle-compare-title">
    <header className={styles.header}>
      <div className={styles.headerTitle}>
        <h1 id="battle-compare-title">
          {assignmentMeta?.reviewMode ? "Xem lại bài vẽ đối chiếu" : "Kết quả so sánh"}
        </h1>
        <p>{title}</p>
      </div>
      <div className={styles.actions}>
        {!assignmentMeta?.reviewMode && (
          <button type="button" className={styles.primary} autoFocus onClick={onContinue}><PenLine size={15} />{placing ? "Chỉnh tiếp" : "Vẽ tiếp"}</button>
        )}
        {!assignmentMeta?.reviewMode && onSubmitFinal && (
          <button type="button" className={styles.primary} onClick={onSubmitFinal}>Nộp bài chính thức</button>
        )}
        {!assignmentMeta && onRestart && (
          <button type="button" onClick={onRestart}><RotateCcw size={15} />Làm lại</button>
        )}
        <button type="button" onClick={onClose}><X size={15} />Đóng</button>
      </div>
    </header>

    <div className={styles.layout}>
      <aside className={styles.summary}>
        <p className={styles.percent}>{formatPercent(score.percent)}%</p>
        {/* The same rule as scorePlacement: right symbols over the original's count, a wrong step worth half. */}
        {!assignmentMeta && <div className={styles.formulaRow}>
          <p className={styles.formula}>
            {/* Plain words, not a formula: "0 đúng + ½ × 1 sai giai đoạn / 16" read as maths homework. */}
            Đúng {correct}/{score.answerCount} ký hiệu
            {wrongStep > 0 && <> · {wrongStep} ký hiệu đúng chỗ nhưng sai giai đoạn (được nửa điểm)</>}
          </p>
          {/* The rules stay folded behind "?": the sum above is usually enough. */}
          <button type="button" className={styles.helpBtn} aria-label="Cách tính điểm" title="Cách tính điểm"
            aria-expanded={rulesOpen} aria-controls="battle-score-rules" onClick={() => setRulesOpen(o => !o)}><CircleHelp size={15} /></button>
          {rulesOpen && <div className={styles.rulesPop}>
            <strong>Cách tính điểm</strong>
            <ul id="battle-score-rules" className={styles.rules} role="note">
              <li>Điểm = số ký hiệu đúng ÷ tổng số ký hiệu.</li>
              <li>
                <b>Đúng</b> là {placing ? "" : "đúng loại, đúng phe, "}đặt gần đúng chỗ, lệch không quá cỡ một ký hiệu. Mũi tên phải đúng hướng.
              </li>
              {placing
                ? <li>Ký hiệu giống nhau đổi chỗ cho nhau vẫn được tính.</li>
                : answer.phases?.length ? <li>Đúng nhưng sai giai đoạn: được nửa.</li> : null}
              <li>Còn lại không có điểm{placing ? "" : ", vẽ thừa cũng không bị trừ"}.</li>
            </ul>
          </div>}
        </div>}
        <p className={styles.rankTitle}>{rank.title}</p>
        <p className={styles.rankMessage}>
          {nextAt !== null
            ? <>Thêm {formatPercent(Math.max(0.1, nextAt - score.percent))}% nữa là lên hạng {practiceRank(nextAt).title}.</>
            : rank.message}
        </p>
        {progress && previous && <p className={styles.record}>
          {isNewBest
            ? <>Kỷ lục mới, lần trước {formatPercent(previous.last)}%.</>
            : <>Lần trước {formatPercent(previous.last)}%, cao nhất {formatPercent(progress.record.best)}%.</>}
        </p>}

        {assignmentMeta && (
          <div className={styles.block}>
            <h2>Chấm điểm bài tập</h2>
            <p className={styles.text}>
              Đã dùng <b>{assignmentMeta.compareCount}/{assignmentMeta.maxCompareCount}</b> lần so sánh thử
              {assignmentMeta.compareCount > 0
                ? ` (trừ ${assignmentMeta.compareCount * assignmentMeta.penaltyPerCompare} điểm).`
                : " (không bị trừ điểm)."}
              {assignmentMeta.reviewMode && assignmentMeta.finalScore != null && (
                <> Điểm chốt: <b>{assignmentMeta.finalScore.toFixed(2)} / 10</b>.</>
              )}
              {!assignmentMeta.reviewMode && assignmentMeta.estimatedScore != null && (
                <> Điểm dự kiến nếu nộp ngay: <b>{assignmentMeta.estimatedScore.toFixed(2)} / 10</b>.</>
              )}
            </p>
          </div>
        )}

        <div className={styles.block}>
          <h2>{placing ? "Bài làm của bạn" : "Bài vẽ của bạn"}</h2>
          <ul className={styles.rows}>
            {stats.map(s => {
              const details = s.id === "cmp-partial" && partialReasons.length > 0;
              return <li key={s.id} title={details ? undefined : s.hint} tabIndex={details ? 0 : undefined} className={details ? styles.hasDetails : undefined}>
                <i style={{ background: colorOf(s.id) }} aria-hidden="true" />
                <span>{s.label}</span>
                <b>{s.value}</b>
                {details && <div className={styles.details} role="tooltip">
                  <p>{s.hint}</p>
                  <ul>{partialReasons.map(r => <li key={r.id}><strong>{r.type}</strong>: {r.reason}</li>)}</ul>
                </div>}
              </li>;
            })}
          </ul>
        </div>

        {hints.length > 0 && <div className={styles.block}>
          <h2>{placing ? "Cần nhớ lại" : "Còn thiếu"}</h2>
          <ul className={styles.rows}>
            {hints.map(h => <li key={h.key}>
              <span>{h.label}{h.faction && <small>{h.faction}</small>}</span>
              <b>{h.count}</b>
            </li>)}
          </ul>
        </div>}

        {assignmentMeta && <p className={styles.note}>
          Vẽ thiếu hay vẽ thừa đều bị trừ điểm. Mũi tên phải đúng chiều. Chữ và số thứ tự không chấm.
        </p>}
      </aside>

      <div className={styles.canvasWrap}>
        {!hideAnswer && <div className={styles.viewSwitch}>
          <button type="button" aria-pressed={showAnswer} className={styles.peek}
            title="Nhấn giữ để xem lược đồ gốc, thả ra để quay lại. Bấm một lần để bật / tắt."
            onPointerDown={e => {
              if (e.button !== 0) return;
              pressStart.current = performance.now();
              e.currentTarget.setPointerCapture(e.pointerId);
              setHolding(true);
            }}
            onPointerUp={() => {
              setHolding(false);
              if (performance.now() - pressStart.current < HOLD_MS) setPinned(p => !p);
            }}
            onPointerCancel={() => setHolding(false)}
            // Keyboard (Enter / Space) has no pointer events: toggle.
            onClick={e => { if (e.detail === 0) setPinned(p => !p); }}
            onContextMenu={e => e.preventDefault()}>
            <Eye size={15} aria-hidden="true" />
            {pinned ? "Đang xem lược đồ gốc · bấm để quay lại" : holding ? "Lược đồ gốc" : "Giữ để xem lược đồ gốc"}
          </button>
        </div>}
        <div className={styles.canvas}>{canvas}</div>
      </div>
    </div>
  </section>;
}
