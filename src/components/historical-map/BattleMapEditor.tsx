"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, CircleHelp, Clapperboard, ClipboardCheck, Copy, Eye, GripVertical, ImageIcon, Keyboard, Layers, ListTree, Loader2, MousePointerClick, MoveHorizontal, Plus, Redo2, RotateCw, Save, Shapes, Sparkles, Trash2, Undo2, Upload, Users, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { getApiErrorMessage } from "@/lib/utils/api-error";
import { battleMapImageService } from "@/services/media.service";
import { useAuthStore } from "@/store/auth.store";
import { BattleMapCanvas, SymbolGlyph, type SymbolView } from "./BattleMapCanvas";
import { PracticePieceTray } from "./PracticePieceTray";
import { restorePieces } from "./battle-map-practice";
import { BattlePreview } from "./BattlePreview";
import { BattlePlanAiDialog, type BattlePlanAiStatus } from "./BattlePlanAiDialog";
import {
  autoEffect, defaultLineWeight, defaultSymbolSize, emptyBattleMap, isBattleMap, isLineSymbol, isNoteSymbol, isSymbolInYear, moveSymbol, PHASE_NARRATION_MAX, SYMBOL_EFFECTS, SYMBOL_GROUPS, SYMBOL_LABELS, SYMBOL_SIZE_MAX, SYMBOL_SIZE_MIN, withPoints,
  type BattleMap, type BattlePhase, type BattleSymbol, type BattleSymbolType, type MapPoint, type SymbolEffect,
} from "./battle-map.types";
import { LINE_WEIGHT_MAX, LINE_WEIGHT_MIN } from "./battle-path";
import { sceneDurationMs, splitSentences } from "./useBattlePlayback";
import styles from "./battle-map-editor.module.css";
import { SpotlightTour, type TourStep } from "@/components/commons/spotlight-tour";
import { useConfirm } from "@/components/commons/use-confirm";

type Tab = "image" | "factions" | "symbols" | "phases";
const TABS: { id: Tab; label: string; icon: typeof ImageIcon }[] = [
  { id: "image", label: "Ảnh nền", icon: ImageIcon },
  { id: "factions", label: "Phe", icon: Users },
  { id: "symbols", label: "Ký hiệu", icon: Shapes },
  { id: "phases", label: "Diễn biến", icon: Clapperboard },
];

/** Single-key tool shortcuts (Shift + key keeps the tool for placing several symbols). */
const TOOL_KEYS: Record<string, BattleSymbolType> = {
  a: "arrow", f: "flank", m: "march", r: "retreat", l: "defenseLine", s: "stakes", p: "ambush",
  i: "infantry", k: "cavalry", w: "navy", h: "fort", b: "headquarters", x: "clash", v: "victory", t: "label", n: "step",
};
/** Guided tour state per browser: "done" (finished) or "skipped". */
const TOUR_KEY = "ht.battleEditor.tour";
/** One-step spotlight on the phase bar, shown once to people who skipped the tour. */
/** Short walkthrough of "Thử thách trí nhớ", once per browser. */
const PRACTICE_TOUR_KEY = "ht.battlePractice.tour";
/** Short walkthrough of the hard level of "Thử thách trí nhớ", once per browser. */
const SKETCH_TOUR_KEY = "ht.battleSketch.tour";
const readStore = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeStore = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* storage unavailable */ } };
const KEY_OF = Object.fromEntries(Object.entries(TOOL_KEYS).map(([key, type]) => [type, key.toUpperCase()])) as Partial<Record<BattleSymbolType, string>>;

/** Short fingerprint of a saved map, to tell whether a local draft was based on it. */
const fingerprint = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) | 0;
  return `${text.length}:${h >>> 0}`;
};

const DEFAULT_FACTION_NAMES = ["Quân ta", "Quân địch"];

/** New maps start with two editable sides so admins can place symbols right away (replaced by the first real ones). */
function withDefaultFactions(map: BattleMap): BattleMap {
  if (map.factions.length > 0) return map;
  return { ...map, factions: [
    { id: crypto.randomUUID(), name: "Quân ta", color: "#1d4ed8" },
    { id: crypto.randomUUID(), name: "Quân địch", color: "#b91c1c" },
  ] };
}

/** A picture uploaded to the app's storage (Supabase), not a link pasted from the web. */
const isUploadedImage = (url: string) => /\.supabase\.co\/storage\//.test(url);

/** Side names compared as the learner reads them: case and spacing ignored. */
const sameFactionName = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi") === b.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");

/** Browser key of the unsaved draft of a map (see `draftId`). */

export const battleMapDraftKey = (uid: string | undefined, draftId: string) =>
  `historytalk:battle-map-draft:v2:${uid ?? "anonymous"}:${draftId}`;

/** Draft map stored under `key`, if any. */
function readDraft(key: string | null) {
  if (!key || typeof window === "undefined") return null;
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null") as { map?: unknown; savedAt?: number; base?: string } | null;
    return raw && isBattleMap(raw.map) ? { map: raw.map, savedAt: Number(raw.savedAt) || Date.now(), base: raw.base } : null;
  } catch { return null; }
}

export interface BattleMapAssignmentCompareConfig {
  used: number;
  max: number;
  penaltyPerTry: number;
  busy?: boolean;
  onCompare: (map: BattleMap) => Promise<void>;
}

export function BattleMapEditor({ initialValue, title, onSave, onDelete, onClose, legacyNarration = "", draftId, mode = "author", practiceTarget, practiceSteps, practicePieces, aiContextId, assignmentCompare, year }: {
  initialValue: BattleMap; title: string; onClose: () => void;
  /** Year of the battle: forces that did not exist yet are not offered. */
  year?: number;
  /** Identifies the map for the unsaved draft kept in this browser (e.g. the event id); omit to keep no draft. */
  draftId?: string;
  /** Publishes the map to the server; rejects when the save failed. In practice and sketch mode: compares or submits the drawing. */
  onSave: (map: BattleMap) => Promise<void>;
  /** Removes the map from the server: runs when an author saves after "Xóa hết". Omit to not allow saving an empty map. */
  onDelete?: () => Promise<void>;
  /** Narration from before phases existed (map pin description). Read-only: only seeds the first split. */
  legacyNarration?: string;
  /**
   * "practice": a learner redraws the map on the admin's background to compare it. Only the symbols tab, a short
   * tour of its own, no side editing, phases, preview or export; "So sánh" replaces "Lưu". The drawing lives in the
   * browser draft, which is restored on its own and kept after comparing or closing.
   * "sketch": the hard level, the same blank sheet with every drawing tool and the side tools, following the battle's
   * own phases step by step like practice (no symbol is given, no phase is created by the learner). "So sánh" compares it too;
   * the drawing stays in the browser draft and the back button just leaves (a "Xong" beside "So sánh" read as submit).
   */
  mode?: "author" | "practice" | "sketch";
  /** Practice: number of graded symbols in the original map, shown as a goal while drawing. */
  practiceTarget?: number;
  /**
   * Practice on a map with phases: graded symbols per step (phase id, "" = the always-shown layer). The learner
   * then redraws the battle step by step, reading each phase's narration, instead of the whole map at once.
   */
  practiceSteps?: Record<string, number>;
  /**
   * Practice: the symbols are given and the learner only puts each one in its place (see practicePieces). Replaces the
   * drawing tools and the right column; a placed symbol keeps the id of its piece. Omit to draw from scratch.
   */
  practicePieces?: BattleSymbol[];
  /** Historical context the map belongs to: authors can then draft the map with AI from its documents. */
  aiContextId?: string;
  /** Assignment mode: separates preview compare (with penalty) from final submit. */
  assignmentCompare?: BattleMapAssignmentCompareConfig;
}) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const practice = mode === "practice";
  const sketch = mode === "sketch";
  /** A learner's own sheet (practice or sketch): browser-only, restored without asking. */
  const learner = practice || sketch;
  /** Phase tools (grouping, narration, camera): authors only; both levels of the challenge follow the battle's own steps. */
  const phaseTools = !learner;
  const uid = useAuthStore(state => state.user?.uid);
  const role = useAuthStore(state => state.user?.role);
  /** Drafting with AI is for the people who author content, like every other content edit. */
  const canUseAi = !learner && !!aiContextId && (role === "CONTENT_ADMIN" || role === "TEACHER");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiNotice, setAiNotice] = useState("");
  /** A plan running (or finished) in the background while the dialog is closed. */
  const [aiStatus, setAiStatus] = useState<BattlePlanAiStatus>(null);
  const draftKey = draftId ? battleMapDraftKey(uid, draftId) : null;
  const [{ start, blankSheet }] = useState(() => {
    const blank = withDefaultFactions(initialValue);
    if (!learner) return { start: blank, blankSheet: null };
    const stored = readDraft(draftKey);
    // A learner's drawing is compared with the blank sheet, so it stays "unsaved" and keeps being written to the draft.
    // A sketch may also have added sides of its own. Its symbols keep only a step of the battle: drafts from before the
    // steps were given carry the learner's own phases, which now count as the starting positions.
    const steps = new Set((blank.phases ?? []).map(p => p.id));
    // Sides of the original map, plus a side an older draft added itself only while it still has symbols (sides can no
    // longer be added: an unused one, such as a second "quân địch", would stay as a chip forever).
    const sketchFactions = (map: BattleMap) => [
      ...blank.factions,
      ...map.factions.filter(f => !blank.factions.some(b => b.id === f.id) && map.symbols.some(x => x.factionId === f.id)),
    ];
    const own = (symbols: BattleSymbol[]) => symbols.map(s => s.phaseId && !steps.has(s.phaseId) ? { ...s, phaseId: undefined } : s);
    return { start: stored ? { ...blank, symbols: practicePieces ? restorePieces(practicePieces, stored.map.symbols) : own(stored.map.symbols), ...(sketch && { factions: sketchFactions(stored.map) }) } : blank, blankSheet: JSON.stringify(blank) };
  });
  /** The map plus its undo history. */
  const [doc, setDoc] = useState(() => ({ value: start, past: [] as BattleMap[], future: [] as BattleMap[], at: 0 }));
  const value = doc.value;
  /** Every edit goes through here; a burst of changes (a drag, typing a note) becomes one undo step. */
  const setValue = (next: (v: BattleMap) => BattleMap) => setDoc(d => {
    const v = next(d.value);
    if (v === d.value) return d;
    const now = Date.now();
    return { value: v, past: now - d.at > 600 ? [...d.past.slice(-99), d.value] : d.past, future: [], at: now };
  });
  const undo = () => setDoc(d => d.past.length ? { value: d.past[d.past.length - 1], past: d.past.slice(0, -1), future: [d.value, ...d.future], at: 0 } : d);
  const redo = () => setDoc(d => d.future.length ? { value: d.future[0], past: [...d.past, d.value], future: d.future.slice(1), at: 0 } : d);
  const [saved, setSaved] = useState(() => blankSheet ?? JSON.stringify(start));
  /** Unsaved work found in this browser from an earlier visit, waiting for "Khôi phục" / "Bỏ". Practice restores it directly. */
  const [draft, setDraft] = useState<{ map: BattleMap; savedAt: number; stale: boolean } | null>(() => {
    if (learner) return null;
    const stored = readDraft(draftKey);
    if (!stored || JSON.stringify(stored.map) === JSON.stringify(start)) return null;
    return { map: stored.map, savedAt: stored.savedAt, stale: stored.base !== fingerprint(JSON.stringify(start)) };
  });
  const [hasDraft, setHasDraft] = useState(!!initialValue.imageUrl);
  const [tab, setTab] = useState<Tab>(start.imageUrl ? "symbols" : "image");
  // The link box is for pasting a web picture: an uploaded one (our storage) is not shown there as a raw URL.
  /** Selected symbols: one opens the inspector, several get the "move to phase" bar. */
  const [selection, setSelection] = useState<string[]>([]);
  const selectedId = selection.length === 1 ? selection[0] : null;
  const setSelectedId = (id: string | null) => setSelection(id ? [id] : []);
  const [placingType, setPlacingType] = useState<BattleSymbolType | null>(null);
  const pieces = practice ? practicePieces : undefined;
  /** Piece the next click (or drop) on the map puts down. */
  const [armedId, setArmedId] = useState<string | null>(null);
  const armed = pieces?.find(p => p.id === armedId && !value.symbols.some(s => s.id === p.id));
  /** The tool stays on after placing (double-click a tool or Shift + its key). */
  const [toolLocked, setToolLocked] = useState(false);
  /** Symbol just placed: its note is typed right on the map. */
  const [quickLabel, setQuickLabel] = useState<string | null>(null);
  const pickTool = (type: BattleSymbolType | null, lock = false) => {
    setPlacingType(p => (type && p === type && !lock ? null : type));
    setToolLocked(!!type && lock);
  };
  const [factionId, setFactionId] = useState(start.factions[0]?.id ?? "");
  const [newName, setNewName] = useState("");
  /** Feedback of the last "Thêm phe": a sample side it took the place of, said out loud. */
  const [factionNote, setFactionNote] = useState("");
  const [newColor, setNewColor] = useState("#15803d");
  const [error, setError] = useState("");
  const [clipboard, setClipboard] = useState<BattleSymbol | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Phase that new symbols go into; null = background layer (always shown). */
  const [phaseId, setPhaseId] = useState<string | null>(learner && practiceSteps?.[""] ? null : start.phases?.[0]?.id ?? null);
  const [showPast, setShowPast] = useState(true);
  /** "Phân giai đoạn": every symbol shown with its phase number, for grouping after placing them all. */
  const [sorting, setSorting] = useState(false);
  /** Spotlight tour on screen (first visit, or reopened with the ? button). */
  const [tour, setTour] = useState<"full" | null>(null);
  // First visit: walk through drawing → grouping into phases → narration → preview (skippable).
  const tourKey = practice ? PRACTICE_TOUR_KEY : sketch ? SKETCH_TOUR_KEY : TOUR_KEY;
  useEffect(() => {
    if (readStore(tourKey)) return;
    const t = window.setTimeout(() => setTour("full"), 700);
    return () => window.clearTimeout(t);
  }, []);
  // A teacher who skipped the tour is not stopped again by a modal when creating the first phase: the phase bar
  // carries its own hint, and the ? button reopens the walkthrough.
  const closeTour = (finished: boolean) => {
    writeStore(tourKey, finished ? "done" : "skipped");
    setTour(null);
  };
  /** List row being dragged, and where it would land (row id + side, or a phase button). */
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const [dropPhase, setDropPhase] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  /** The camera frame of the active phase is being dragged on the map. */
  const [drawingFrame, setDrawingFrame] = useState(false);
  /** "Chạy thử" replays the appear effect of one symbol. */
  const [effectPreview, setEffectPreview] = useState<{ id: string; n: number } | null>(null);
  const selected = value.symbols.find(s => s.id === selectedId);
  const phases = value.phases ?? [];
  const activePhase = phases.find(p => p.id === phaseId) ?? null;
  const phaseIndexOf = (symbol: BattleSymbol) => symbol.phaseId ? phases.findIndex(p => p.id === symbol.phaseId) : -1;
  const activeFaction = value.factions.find(f => f.id === factionId);
  const mapDirty = JSON.stringify(value) !== saved;
  const dirty = mapDirty;
  /** Nothing left on the sheet (after "Xóa hết"): saving it deletes the stored map. */
  const blank = !value.imageUrl.trim() && !value.symbols.length && !phases.length;
  const canSave = learner ? value.symbols.length > 0 : dirty && (!!value.imageUrl.trim() || (blank && hasDraft && !!onDelete));
  const canDraw = value.mode === "custom" && !!value.imageUrl && !!activeFaction;

  const update = (patch: Partial<BattleMap>) => setValue(v => ({ ...v, ...patch }));
  const changeSymbol = (id: string, patch: Partial<BattleSymbol>) =>
    setValue(v => ({ ...v, symbols: v.symbols.map(s => s.id === id ? { ...s, ...patch } : s) }));
  const removeSymbols = (ids: string[]) => {
    update({ symbols: value.symbols.filter(s => !ids.includes(s.id)) });
    setSelection(sel => sel.filter(id => !ids.includes(id)));
  };
  /** Author's "Xóa hết": back to a new sheet, one undo step. The server keeps its map until "Lưu". */
  const clearAll = async () => {
    if (!(await confirm({
      title: "Xóa hết lược đồ?",
      description: "Ảnh nền, phe, ký hiệu và giai đoạn trên màn hình sẽ được dọn sạch để soạn lại từ đầu. Bản đang lưu chỉ thay đổi khi bạn bấm Lưu; bấm nhầm thì Hoàn tác (Ctrl+Z). Nếu lược đồ đã dùng để giao bài, học sinh xem lại bài cũ sẽ được đối chiếu với lược đồ mới.",
      confirmLabel: "Xóa hết",
      variant: "danger",
    }))) return;
    const fresh = withDefaultFactions(emptyBattleMap());
    // The new sides take over the old ids, so the picked side stays valid through undo and redo.
    const factions = fresh.factions.map((f, i) => ({ ...f, id: value.factions[i]?.id ?? f.id }));
    setValue(() => ({ ...fresh, factions }));
    pickTool(null); setSelection([]); setPhaseId(null); setFactionId(factions[0].id);
    setDrawingFrame(false); setSorting(false); setQuickLabel(null); setAiNotice(""); setError("");
    setTab("image");
  };
  const removeSymbol = (id: string) => removeSymbols(selection.length > 1 && selection.includes(id) ? selection : [id]);
  const selectSymbol = (id: string | null, additive = false) => {
    if (id && additive) { setSelection(sel => sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]); return; }
    setSelectedId(id);
    // Picking a faded symbol of another phase switches to that phase (in sorting mode everything is shown).
    const symbol = id ? value.symbols.find(s => s.id === id) : undefined;
    if (symbol && phases.length && !sorting) setPhaseId(phaseIndexOf(symbol) === -1 ? null : symbol.phaseId!);
    // A learner has one side picker (left): it follows the picked symbol, so changing it recolours that symbol.
    if (symbol && learner) setFactionId(symbol.factionId);
  };
  const close = async () => {
    // A learner's drawing stays in the browser draft, so leaving loses nothing.
    if (learner) { onClose(); return; }
    if (dirty && !(await confirm({ title: "Bỏ các thay đổi chưa lưu?", description: "Các thay đổi trên lược đồ chưa được lưu sẽ mất.", confirmLabel: "Bỏ thay đổi", cancelLabel: "Ở lại", variant: "warning" }))) return;
    try { if (draftKey && dirty) localStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
    onClose();
  };

  // Keeps unsaved work in this browser, so a closed tab or an expired session loses nothing.
  useEffect(() => {
    if (!draftKey || draft) return; // a pending draft is kept until the admin restores or drops it
    const timer = window.setTimeout(() => {
      try {
        if (mapDirty) localStorage.setItem(draftKey, JSON.stringify({ map: value, savedAt: Date.now(), base: fingerprint(saved) }));
        else localStorage.removeItem(draftKey);
      } catch { /* storage full or unavailable */ }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [draftKey, draft, value, saved, mapDirty]);

  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => { if (dirty && !learner) e.preventDefault(); };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, learner]);

  const addSymbol = (type: BattleSymbolType, x = 50, y = 50, shape?: { points: MapPoint[] }) => {
    if (!canDraw) return;
    if (pieces) {
      if (!armed) return;
      update({ symbols: [...value.symbols, moveSymbol(armed, x, y)] });
      setSelectedId(armed.id); setArmedId(null);
      return;
    }
    const id = crypto.randomUUID();
    // A new symbol reuses the note of the latest same-type symbol of this side, so a legend row covers them all.
    const sameKind = value.symbols.filter(s => s.type === type && s.factionId === factionId);
    const label = type === "label" ? "Chú thích" : type === "step" ? String(value.symbols.filter(s => s.type === "step").length + 1) : sameKind.at(-1)?.label ?? "";
    const symbol: BattleSymbol = { id, type, factionId, label, x, y, size: defaultSymbolSize(type), rotation: 0, ...(defaultLineWeight(type) && { weight: defaultLineWeight(type) }), ...(activePhase && { phaseId: activePhase.id }) };
    update({ symbols: [...value.symbols, shape ? withPoints(symbol, shape.points) : symbol] });
    // The new symbol stays selected so its handles can be dragged right away; its note is typed in place.
    setSelectedId(id);
    setQuickLabel(id);
    if (!toolLocked) setPlacingType(null);
  };

  const duplicate = (symbol: BattleSymbol) => {
    const id = crypto.randomUUID();
    const copy = {
      ...moveSymbol(symbol, Math.min(100, symbol.x + 3), Math.min(100, symbol.y + 3)), id,
      // A copied symbol whose side was deleted joins the side currently being drawn.
      factionId: value.factions.some(f => f.id === symbol.factionId) ? symbol.factionId : factionId,
    };
    if (!value.factions.some(f => f.id === copy.factionId)) return null;
    update({ symbols: [...value.symbols, copy] });
    setSelectedId(id);
    return copy;
  };

  // ── Phases ──
  const changePhase = (id: string, patch: Partial<BattlePhase>) => update({ phases: phases.map(p => p.id === id ? { ...p, ...patch } : p) });
  const newPhase = (): BattlePhase => ({ id: crypto.randomUUID(), title: `Giai đoạn ${phases.length + 1}`, narration: "", camera: "auto" });
  const addPhase = () => {
    const phase = newPhase();
    update({ phases: [...phases, phase] });
    setPhaseId(phase.id); setSelectedId(null);
  };
  /** Moves symbols into a phase (null = background, "new" = a phase created for them). */
  const assignPhase = (ids: string[], target: string | null | "new") => {
    if (!ids.length) return;
    const created = target === "new" ? newPhase() : null;
    const id = created ? created.id : target;
    update({
      ...(created && { phases: [...phases, created] }),
      symbols: value.symbols.map(s => ids.includes(s.id) ? { ...s, phaseId: id ?? undefined } : s),
    });
    setSelection([]);
    // Follow the symbols so they stay visible, unless every phase is already shown.
    if (!sorting || created) setPhaseId(id);
  };
  /** Moves a symbol before/after another one: within a phase, array order is appear order. */
  const reorder = (id: string, targetId: string, after: boolean) => {
    if (id === targetId) return;
    const moving = value.symbols.find(s => s.id === id);
    if (!moving) return;
    const rest = value.symbols.filter(s => s.id !== id);
    const at = rest.findIndex(s => s.id === targetId) + (after ? 1 : 0);
    update({ symbols: [...rest.slice(0, at), moving, ...rest.slice(at)] });
  };
  /** Phase buttons accept list rows dropped on them (the whole selection when the row is part of it). */
  const phaseDropProps = (target: string | null) => {
    const key = target ?? "base";
    return {
      "data-drop-target": dropPhase === key || undefined,
      onDragOver: (e: React.DragEvent) => { if (!dragId) return; e.preventDefault(); setDropPhase(key); },
      onDragLeave: () => setDropPhase(p => (p === key ? null : p)),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        if (dragId) assignPhase(selection.includes(dragId) ? selection : [dragId], target);
        setDragId(null); setDropAt(null); setDropPhase(null);
      },
    };
  };
  const movePhase = (id: string, dir: -1 | 1) => {
    const i = phases.findIndex(p => p.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= phases.length) return;
    const next = [...phases]; [next[i], next[j]] = [next[j], next[i]];
    update({ phases: next });
  };
  const removePhase = async (phase: BattlePhase) => {
    const count = value.symbols.filter(s => s.phaseId === phase.id).length;
    if (count > 0 && !(await confirm({ title: `Xóa giai đoạn «${phase.title}»?`, description: `${count} ký hiệu thuộc giai đoạn này cũng bị xóa.`, confirmLabel: "Xóa giai đoạn", variant: "danger" }))) return;
    const i = phases.indexOf(phase);
    const next = phases.filter(p => p !== phase);
    update({ phases: next, symbols: value.symbols.filter(s => s.phaseId !== phase.id) });
    setPhaseId(next[Math.max(0, i - 1)]?.id ?? null); setSelectedId(null);
  };
  /** First split of a legacy map: every paragraph of the narration becomes a phase. */
  const splitIntoPhases = () => {
    const paragraphs = legacyNarration.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    const next: BattlePhase[] = (paragraphs.length ? paragraphs : [""]).map((part, i) => ({
      id: crypto.randomUUID(), title: `Giai đoạn ${i + 1}`, narration: part.slice(0, PHASE_NARRATION_MAX), camera: "auto",
    }));
    update({ phases: next });
    setPhaseId(next[0].id);
    setTab("symbols");
  };
  const activeIndex = activePhase ? phases.indexOf(activePhase) : -1;
  /** Either level on a map with phases: the battle is redrawn step by step (null = starting positions, then each phase). */
  // A phase with neither narration nor anything to draw (an empty one left by the author) is skipped.
  const storySteps: (string | null)[] = learner && phases.length ? [...(practiceSteps?.[""] ? [null] : []),
    ...phases.filter(p => p.narration.trim() || practiceSteps?.[p.id]).map(p => p.id)] : [];
  const stepAt = storySteps.indexOf(activePhase?.id ?? null);
  const drawnIn = (id: string | null) => value.symbols.filter(s => s.type !== "label" && s.type !== "step"
    && (id ? s.phaseId === id : phaseIndexOf(s) === -1)).length;
  // The phase being edited is solid. For the author every other phase stays on the map, faint (toggle), so the whole
  // battle is in view and a click on a faint symbol opens its phase; hiding the later ones meant switching to
  // "Luôn hiện" to see anything after an AI plan. A learner still sees earlier phases faint and later ones hidden.
  // "Luôn hiện" is the overview: every symbol at full strength.
  const symbolView = phases.length === 0 ? undefined : (s: BattleSymbol): SymbolView => {
    const i = phaseIndexOf(s);
    const enter = effectPreview?.id === s.id ? { delay: 0, key: String(effectPreview.n) } : undefined;
    if (sorting || i === -1 || i === activeIndex || activeIndex === -1) return { enter };
    if (!showPast) return { hidden: true };
    return !learner || i < activeIndex ? { dim: true } : { hidden: true };
  };
  const listedSymbols = phases.length ? value.symbols.filter(s => phaseIndexOf(s) === activeIndex) : value.symbols;
  // Every placed symbol carries its phase number once phases exist, so the grouping is visible without a special mode.
  const phaseBadge = phases.length ? (s: BattleSymbol) => { const i = phaseIndexOf(s); return i === -1 ? undefined : String(i + 1); } : undefined;
  /** Phase shared by the whole selection (null = background), undefined when it is mixed. */
  const selectionPhase = (() => {
    const owners = new Set(value.symbols.filter(s => selection.includes(s.id)).map(s => s.phaseId ?? null));
    return owners.size === 1 ? [...owners][0] : undefined;
  })();
  // Phase picker floated at the selection: a multi-selection always, a single symbol once there are phases to choose from.
  const selectionToolbar = phaseTools && value.mode === "custom" && !drawingFrame && (selection.length > 1 || (selection.length === 1 && phases.length > 0)) ? (
    <div className={styles.selectionBar} role="toolbar" aria-label="Đưa ký hiệu đã chọn vào giai đoạn">
      <span>{selection.length > 1 ? `${selection.length} ký hiệu · giai đoạn` : "Giai đoạn"}</span>
      {phases.length > 0 && <button type="button" aria-pressed={selectionPhase === null} title="Hiện suốt trận" onClick={() => assignPhase(selection, null)}>Luôn hiện</button>}
      {phases.map((p, i) => <button key={p.id} type="button" aria-pressed={selectionPhase === p.id} title={p.title} onClick={() => assignPhase(selection, p.id)}>{i + 1}</button>)}
      <button type="button" onClick={() => assignPhase(selection, "new")}><Plus size={13} />{phases.length ? "Mới" : "Tạo giai đoạn"}</button>
    </div>
  ) : undefined;
  const pieceTourSteps: TourStep[] = [
    {
      target: '[data-tour="practice-tools"]',
      title: "Ký hiệu có sẵn ở đây",
      body: <>Bạn chỉ cần nhớ <b>mỗi ký hiệu nằm ở đâu</b>. Bấm một ký hiệu để chọn, mũi tên đã đúng hình và đúng chiều.</>,
    },
    {
      target: '[data-tour="canvas"]',
      title: "Đặt vào bản đồ",
      body: <>Bấm vào chỗ của ký hiệu, hoặc <b>kéo thả</b> nó từ danh sách. Đặt rồi vẫn kéo đi chỗ khác được.</>,
    },
    ...(storySteps.length > 1 ? [{
      target: '[data-tour="practice-story"]',
      title: "Làm theo từng bước",
      body: <>Đọc lời kể để nhớ lại trận đánh. Đặt xong thì bấm <b>Bước tiếp</b>, danh sách sẽ đổi sang ký hiệu của bước sau.</>,
    }] : []),
    {
      target: '[data-tour="practice-compare"]',
      title: "Xong thì bấm So sánh",
      body: <>Bạn có thể so sánh rồi chỉnh tiếp nhiều lần. Xem lại hướng dẫn bằng nút <b>?</b>.</>,
    },
  ];
  const practiceTourSteps: TourStep[] = pieces ? pieceTourSteps : [
    ...(storySteps.length ? [{
      target: '[data-tour="practice-story"]',
      title: "Vẽ theo diễn biến",
      body: <>Trận đánh được kể lại <b>từng giai đoạn</b>. Đọc lời kể rồi vẽ đúng những gì nó mô tả: phe nào, đóng quân ở đâu,
        tiến công từ đâu tới đâu. Xong thì bấm <b>Bước tiếp</b> để sang giai đoạn sau.</>,
    }] : []),
    {
      target: '[data-tour="practice-factions"]',
      title: "Chọn phe bạn muốn vẽ",
      body: sketch
        ? <>Mỗi phe một màu. Vẽ nhầm phe thì ký hiệu đó không có điểm.</>
        : <>Mỗi phe một màu. Đổi phe trước khi vẽ cánh quân của phe đó, vì vẽ nhầm phe sẽ chỉ được nửa số điểm.</>,
    },
    {
      target: '[data-tour="practice-tools"]',
      title: "Chọn đúng loại mũi tên",
      body: <>
        Mỗi loại có hình riêng: <b>Tiến công</b> nét đậm liền, <b>Vu hồi</b> thân rỗng hai viền,
        <b> Cơ động</b> nét mảnh có dấu ›››, <b>Rút lui</b> nét đứt có gạch ở đuôi.
        {sketch ? " Vẽ đúng vị trí nhưng sai loại thì không có điểm." : " Vẽ đúng vị trí nhưng sai loại chỉ được nửa số điểm."}
      </>,
    },
    {
      target: '[data-tour="canvas"]',
      title: "Vẽ lên bản đồ",
      body: <>
        <svg className={styles.tourDrag} viewBox="0 0 240 56" aria-hidden="true">
          <path className={styles.tourDragLine} d="M14 44C70 44 120 12 208 16" pathLength={1} />
          <path className={styles.tourDragHead} d="M204 6 226 17 205 27Z" />
          <circle className={styles.tourDragDot} r="7" />
        </svg>
        Với mũi tên: <b>nhấn giữ rồi kéo</b> theo hướng tiến quân, đầu mũi tên nằm ở điểm cuối. Tên loại đang vẽ hiện ngay cạnh đầu mũi tên. Với đơn vị quân: chỉ cần <b>bấm</b> vào vị trí.
      </>,
    },
    ...(sketch && storySteps.length ? [{
      target: '[data-tour="practice-story"]',
      title: "Vẽ đúng giai đoạn",
      body: <>Ký hiệu bạn vẽ thuộc về giai đoạn đang chọn ở thanh trên. Vẽ đúng chỗ nhưng sai giai đoạn chỉ được 50% điểm. Lỡ vẽ nhầm bước thì chọn ký hiệu rồi đổi mục <b>Thuộc bước</b>.</>,
    }] : []),
    sketch ? {
      target: '[data-tour="practice-compare"]',
      title: "Xong thì bấm So sánh",
      body: <>Bạn có thể so sánh rồi vẽ tiếp nhiều lần. Bài vẽ tự lưu trên máy này, lần sau mở lại vẫn còn. Xem lại hướng dẫn bằng nút <b>?</b>.</>,
    } : {
      target: '[data-tour="practice-compare"]',
      title: assignmentCompare ? "So sánh thử & Nộp bài" : "Xong thì bấm So sánh",
      body: assignmentCompare
        ? <>Bạn có tối đa <b>{assignmentCompare.max} lần So sánh thử</b> (mỗi lần trừ <b>{assignmentCompare.penaltyPerTry} điểm</b>). Khi chắc chắn, bấm <b>Nộp bài</b> để chấm điểm chính thức.</>
        : <>Bộ đếm cạnh đó cho biết bạn đã vẽ bao nhiêu ký hiệu. Bạn có thể vẽ tiếp và so sánh nhiều lần. Xem lại hướng dẫn bằng nút <b>?</b>.</>,
    },
  ];

  // A map without a background cannot take symbols yet ("Cần có ảnh nền…"): the walkthrough starts there.
  const authorSteps: TourStep[] = [
    ...(value.imageUrl ? [] : [{
      target: '[data-tour="settings"]', before: () => setTab("image"),
      title: "Thêm ảnh nền",
      body: <>Dán đường dẫn hoặc tải lên ảnh nền của trận (lược đồ trống, bản đồ vùng…) và ghi nguồn ảnh. Có ảnh nền rồi mới đặt được ký hiệu.</>,
    }]),
    {
      target: '[data-tour="settings"]', before: () => setTab("symbols"),
      title: "Đặt ký hiệu",
      body: <>Chọn phe và một ký hiệu (quân, mũi tên tiến công…) rồi bấm lên lược đồ. Với mũi tên: nhấn giữ và kéo theo đường đi.</>,
    },
    {
      target: '[data-tour="canvas"]',
      title: "Vẽ hết diễn biến trước",
      body: <>Cứ đặt toàn bộ ký hiệu của trận, chưa cần nghĩ tới thứ tự. Ký hiệu chưa chia sẽ hiện suốt trận («Luôn hiện»).</>,
    },
    {
      target: '[data-tour="canvas"]',
      title: "Gom thành giai đoạn",
      body: <><b>Kéo chuột khoanh vùng</b> (hoặc <kbd>Shift</kbd> + bấm) các ký hiệu cùng một bước. Một thanh nhỏ hiện ngay cạnh: bấm <b>Tạo giai đoạn</b> hoặc số giai đoạn. Ký hiệu sẽ mang nhãn ①②.</>,
    },
    {
      target: '[data-tour="inspector"]',
      title: "Viết lời thuyết minh",
      body: <>Mỗi giai đoạn có tên và lời thuyết minh ở cột này (khi đang chọn ký hiệu, cột này hiện cài đặt của ký hiệu; bỏ chọn để quay lại giai đoạn). Khi phát, ký hiệu của giai đoạn hiện dần theo giọng đọc.</>,
    },
    {
      target: '[data-tour="preview"]',
      title: "Xem trước",
      body: <>Phát thử đúng như người học sẽ xem, trước khi bấm Lưu. Mở lại hướng dẫn này bất cứ lúc nào bằng nút <b>?</b>.</>,
    },
  ];
  const tourSteps: TourStep[] = authorSteps.map((step, i) => ({ ...step, title: `${i + 1}. ${step.title}` }));
  const pickPhase = (id: string | null) => { setArmedId(null); setPhaseId(id); setSelectedId(null); setDrawingFrame(false); };
  const setCamera = (phase: BattlePhase, camera: BattlePhase["camera"]) => {
    changePhase(phase.id, { camera });
    // Picking "Khung" without a frame yet goes straight to drawing one.
    setDrawingFrame(camera === "frame" && !phase.focus);
    if (camera === "frame") { setPlacingType(null); setSelectedId(null); }
  };

  // Esc steps back; Ctrl+C / Ctrl+V copy-paste, Ctrl+D duplicate, Delete removes — ignored while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Escape works wherever focus is (clicking the image leaves focus on <body>).
      if (e.key === "Escape") {
        e.preventDefault();
        if (drawingFrame) setDrawingFrame(false);
        else if (armed) setArmedId(null);
        else if (placingType) pickTool(null);
        else if (selection.length) setSelection([]);
        else close();
        return;
      }
      if (e.defaultPrevented || value.mode !== "custom") return;
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable=true]")) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && (key === "z" || key === "y")) { e.preventDefault(); if (key === "y" || e.shiftKey) redo(); else undo(); }
      // Given pieces are only placed, moved or taken back: no drawing, copying or moving between steps.
      else if (pieces) { if ((e.key === "Delete" || e.key === "Backspace") && selection.length) { e.preventDefault(); removeSymbols(selection); } }
      else if (!mod && !e.altKey && TOOL_KEYS[key] && canDraw) { e.preventDefault(); setDrawingFrame(false); pickTool(TOOL_KEYS[key], e.shiftKey); }
      // Q switches the side being drawn.
      else if (!mod && !e.altKey && key === "q" && value.factions.length > 1) {
        e.preventDefault();
        const i = value.factions.findIndex(f => f.id === factionId);
        setFactionId(value.factions[(i + 1) % value.factions.length].id);
      }
      else if (mod && key === "c" && selected) { e.preventDefault(); setClipboard(selected); }
      else if (mod && key === "v" && clipboard) { e.preventDefault(); const pasted = duplicate(clipboard); if (pasted) setClipboard(pasted); }
      else if (mod && key === "d" && selected) { e.preventDefault(); duplicate(selected); }
      else if ((e.key === "Delete" || e.key === "Backspace") && selection.length) { e.preventDefault(); removeSymbols(selection); }
      // 1–9 moves the selection into that phase, 0 back to the background layer.
      else if (/^[0-9]$/.test(e.key) && !mod && !e.altKey && selection.length && phases.length) {
        const n = Number(e.key);
        if ((n === 0 && (!learner || storySteps.includes(null))) || phases[n - 1]) { e.preventDefault(); assignPhase(selection, n === 0 ? null : phases[n - 1].id); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const uploadImage = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      const imageUrl = await battleMapImageService.upload(file);
      update({ imageUrl });
      return imageUrl;
    } catch (err) {
      setError(getApiErrorMessage(err, "Không tải được ảnh lên. Vui lòng thử lại."));
      return null;
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (learner) {
      setError("");
      try { await onSave(value); return true; }
      catch (err) { setError(getApiErrorMessage(err, "Không so sánh được lược đồ. Hãy thử lại.")); return false; }
    }
    if (blank) {
      if (!onDelete || !(await confirm({
        title: "Xóa lược đồ đã lưu?",
        description: "Lược đồ đang trống. Lưu lại sẽ xóa lược đồ của trận này, người học không còn thấy diễn biến. Sự kiện, nhân vật và ghim trên bản đồ vẫn giữ nguyên.",
        confirmLabel: "Xóa lược đồ",
        variant: "danger",
      }))) return false;
      setSaving(true);
      setError("");
      try {
        await onDelete();
        setSaved(JSON.stringify(value)); setHasDraft(false);
        return true;
      } catch (err) {
        setError(getApiErrorMessage(err, "Không xóa được lược đồ. Hãy thử lại."));
        return false;
      } finally {
        setSaving(false);
      }
    }
    if (!learner && value.factions.some(f => !f.name.trim())) { setTab("factions"); setError("Điền tên cho tất cả các phe trước khi lưu."); return false; }
    const twin = value.factions.find((f, i) => value.factions.findIndex(g => sameFactionName(g.name, f.name)) !== i);
    if (!learner && twin) { setTab("factions"); setError(`Có hai phe cùng tên “${twin.name.trim()}”. Đổi tên hoặc xóa bớt một phe trước khi lưu.`); return false; }
    setSaving(true);
    setError("");
    try {
      if (mapDirty) {
        let map = value;
        // Drafts from the old browser-only editor embed the image as a data URL; upload it before publishing.
        if (map.imageUrl.startsWith("data:")) {
          const blob = await (await fetch(map.imageUrl)).blob();
          const ext = blob.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
          const imageUrl = await uploadImage(new File([blob], `battle-map.${ext}`, { type: blob.type }));
          if (!imageUrl) return false;
          map = { ...map, imageUrl };
        }
        await onSave(map);
        setSaved(JSON.stringify(map)); setHasDraft(true);
      }
      return true;
    } catch (err) {
      setError(getApiErrorMessage(err, "Không lưu được lược đồ. Hãy thử lại."));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const busy = saving || uploading;

  const drawnCount = value.symbols.filter(s => s.type !== "label" && s.type !== "step").length;
  return <section className={styles.editor} aria-label={practice ? pieces ? "Thử thách trí nhớ: đặt ký hiệu vào lược đồ trận đánh" : "Thử thách trí nhớ: vẽ lại lược đồ trận đánh" : sketch ? "Thử thách trí nhớ mức khó: tự vẽ lại lược đồ trận đánh" : "Chỉnh sửa lược đồ trận đánh"}>
    {confirmDialog}
    <header className={styles.header}>
      <button type="button" autoFocus onClick={close} aria-label="Quay lại" title={learner ? "Quay lại · bài vẽ vẫn được giữ trên máy này" : "Quay lại"}><ArrowLeft size={18} /></button>
      <div className={styles.headerTitle}>
        <h1>{pieces ? "Thử thách trí nhớ · Dễ" : practice ? "Thử thách trí nhớ" : sketch ? "Thử thách trí nhớ · Khó" : "Chỉnh sửa lược đồ trận đánh"}</h1>
        <p>{title}</p>
      </div>
      {learner ? <span className={styles.practiceGoal} role="status" title="Bài vẽ chỉ lưu trên trình duyệt này, không gửi lên máy chủ.">
        {practiceTarget ? <>
          <span className={styles.practiceGoalText}>
            <b>{drawnCount}</b> / {practiceTarget} ký hiệu
          </span>
          <span className={styles.practiceGoalBar} aria-hidden="true">
            <span style={{ width: `${Math.min(100, (drawnCount / practiceTarget) * 100)}%` }} />
          </span>
        </> : <span className={styles.practiceGoalText}>
          {value.symbols.length ? `${value.symbols.length} ký hiệu · lưu trên máy này` : "Đặt ký hiệu lên ảnh nền để bắt đầu"}
        </span>}
      </span> : <span className={cn(styles.saveState, dirty && styles.saveStateDirty)} role="status" title="Lược đồ đã lưu sẽ hiển thị cho người học ở trang trận đánh.">
        {saving ? "Đang lưu…" : uploading ? "Đang tải ảnh lên…" : dirty ? "Có thay đổi chưa lưu" : hasDraft ? "Đã lưu" : "Chưa có lược đồ"}
      </span>}
      <button type="button" onClick={undo} disabled={!doc.past.length} aria-label="Hoàn tác" title="Hoàn tác (Ctrl+Z)"><Undo2 size={16} /></button>
      <button type="button" onClick={redo} disabled={!doc.future.length} aria-label="Làm lại" title="Làm lại (Ctrl+Shift+Z)"><Redo2 size={16} /></button>
      {learner && <button type="button" onClick={async () => {
        if (value.symbols.length > 0 && !(await confirm({
          title: pieces ? "Lấy hết ký hiệu ra?" : "Xóa hết ký hiệu đã vẽ?",
          description: pieces ? "Các ký hiệu trở về danh sách chưa đặt. Bấm Hoàn tác (Ctrl+Z) nếu muốn lấy lại." : "Toàn bộ các ký hiệu trên bản đồ sẽ bị xóa (bạn vẫn có thể bấm Hoàn tác Ctrl+Z để khôi phục).",
          confirmLabel: pieces ? "Lấy ra hết" : "Xóa hết",
          variant: "warning",
        }))) return;
        setValue(v => ({ ...v, symbols: [] }));
        setSelection([]);
      }}
        disabled={!value.symbols.length}
        aria-label={pieces ? "Lấy hết ký hiệu ra" : "Xóa hết ký hiệu"} title={pieces ? "Đưa mọi ký hiệu về danh sách (Ctrl+Z để lấy lại)" : "Xóa hết ký hiệu đã vẽ (Ctrl+Z để lấy lại)"}><Trash2 size={16} /><span>{pieces ? "Đặt lại" : "Xóa hết"}</span></button>}
      {!learner && <>
        <button type="button" onClick={() => void clearAll()} disabled={blank || busy} aria-label="Xóa hết lược đồ"
          title="Xóa hết ảnh nền, phe, ký hiệu và giai đoạn để soạn lại (Ctrl+Z để lấy lại)"><Trash2 size={16} /><span>Xóa hết</span></button>
        <button type="button" onClick={() => setTour("full")} aria-label="Xem hướng dẫn" title="Xem hướng dẫn"><CircleHelp size={16} /></button>
        {canUseAi && (aiStatus && !aiOpen
          ? <button type="button" onClick={() => { pickTool(null); setSelection([]); setAiOpen(true); }}
            className={cn(aiStatus.kind === "ready" && styles.primary)} role="status"
            title={aiStatus.kind === "running" ? "AI đang chạy ngầm, bạn cứ tiếp tục chỉnh lược đồ. Bấm để xem." : aiStatus.kind === "ready" ? "Bấm để đặt các điểm mốc và đưa vào bản đồ" : "Bấm để xem lỗi và tạo lại"}>
            {aiStatus.kind === "running" ? <><Loader2 size={16} className="animate-spin" /><span>AI đang lập lược đồ… {aiStatus.progress}%</span></>
              : aiStatus.kind === "ready" ? <><Sparkles size={16} /><span>AI đã lập xong · đặt {aiStatus.anchors} điểm mốc</span></>
                : <><X size={16} /><span>AI tạo lỗi · xem</span></>}
          </button>
          : <button type="button" onClick={() => { pickTool(null); setSelection([]); setAiOpen(true); }} aria-label="Tạo bằng AI"
            title="AI lập phe, điểm mốc và diễn biến từ tài liệu của trận đánh"><Sparkles size={16} /><span>Tạo bằng AI</span></button>)}
        <button type="button" data-tour="preview" aria-label="Xem trước" title="Phát thử như người học sẽ xem (không lưu)" disabled={!value.imageUrl.trim()}
          onClick={() => { pickTool(null); setSelectedId(null); setDrawingFrame(false); setPreviewing(true); }}><Eye size={16} /><span>Xem trước</span></button>
      </>}
      {learner && <button type="button" onClick={() => setTour("full")} aria-label="Xem hướng dẫn" title="Xem hướng dẫn"><CircleHelp size={16} /></button>}
      {sketch && <button type="button" aria-label="Xem trước" title="Phát lại diễn biến bạn đã vẽ" disabled={!value.symbols.length}
        onClick={() => { pickTool(null); setSelectedId(null); setDrawingFrame(false); setPreviewing(true); }}><Eye size={16} /><span>Xem trước</span></button>}
      {practice && assignmentCompare
        ? <>
            <button
              type="button"
              data-tour="practice-compare"
              aria-label="So sánh thử với lược đồ gốc"
              title={
                assignmentCompare.used >= assignmentCompare.max
                  ? `Đã dùng hết ${assignmentCompare.max} lần so sánh thử`
                  : `So sánh thử (trừ ${assignmentCompare.penaltyPerTry} điểm / lần)`
              }
              disabled={!canSave || busy || assignmentCompare.busy || assignmentCompare.used >= assignmentCompare.max}
              onClick={() => {
                pickTool(null);
                setSelection([]);
                void assignmentCompare.onCompare(value);
              }}
            >
              <Eye size={16} />
              <span>So sánh thử ({assignmentCompare.used}/{assignmentCompare.max} · -{assignmentCompare.penaltyPerTry}đ)</span>
            </button>
            <button
              type="button"
              className={styles.primary}
              aria-label="Nộp bài chính thức"
              title="Nộp bài và chấm điểm chính thức"
              disabled={!canSave || busy || assignmentCompare.busy}
              onClick={() => {
                pickTool(null);
                setSelection([]);
                void save();
              }}
            >
              <ClipboardCheck size={16} />
              <span>Nộp bài</span>
            </button>
          </>
        : learner
        ? <button type="button" data-tour="practice-compare" className={styles.primary} aria-label="So sánh với lược đồ gốc" title="Chấm bài vẽ so với lược đồ gốc" disabled={!canSave || busy}
          onClick={() => { pickTool(null); setSelection([]); void save(); }}><ClipboardCheck size={16} /><span>So sánh</span></button>
        : <button type="button" className={styles.primary} aria-label="Lưu lược đồ" disabled={!canSave || busy} onClick={() => void save()}>{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}<span>Lưu</span></button>}
    </header>

    {canUseAi && <BattlePlanAiDialog open={aiOpen} onOpenChange={setAiOpen} contextId={aiContextId!} title={title} map={value} onStatusChange={setAiStatus}
      onApply={(next, skipped) => {
        const firstNew = next.phases?.[(value.phases ?? []).length];
        setValue(() => next);
        if (firstNew) { setPhaseId(firstNew.id); setTab("phases"); }
        setAiNotice(skipped
          ? `Đã thêm lược đồ do AI lập (Ctrl+Z để hoàn tác). ${skipped} ký hiệu bị bỏ vì thiếu điểm mốc.`
          : "Đã thêm lược đồ do AI lập. Kiểm tra lại rồi lưu (Ctrl+Z để hoàn tác).");
      }} />}
    {aiNotice && <div role="status" className={styles.aiNotice}>
      <Sparkles size={14} /><span>{aiNotice}</span>
      <button type="button" aria-label="Đóng thông báo" onClick={() => setAiNotice("")}><X size={14} /></button>
    </div>}

    {previewing && <BattlePreview value={value} title={title} legacyNarration={legacyNarration}
      startScene={Math.max(0, activeIndex)} portal onClose={() => setPreviewing(false)} />}

    <div className={cn(styles.layout, pieces && styles.layoutPieces)}>
      <aside className={styles.settings} data-tour="settings">
        {pieces ? <PracticePieceTray map={value} armedId={armed?.id ?? null}
          pieces={storySteps.length ? pieces.filter(p => phaseIndexOf(p) === activeIndex) : pieces}
          onArm={id => { setArmedId(id); setSelection([]); }} onSelect={id => { setArmedId(null); setSelectedId(id); }}
          onTakeBack={id => removeSymbols([id])} /> : <>
        <div className={styles.tabs} role="tablist" aria-label="Nhóm thiết lập">
          {TABS.filter(t => !learner || t.id === "symbols").map(t => <button key={t.id} type="button" role="tab" id={`map-tab-${t.id}`} data-tour={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls="map-tab-panel"
            className={cn(styles.tab, tab === t.id && styles.tabActive)} onClick={() => setTab(t.id)}>
            <t.icon size={16} />{t.label}
          </button>)}
        </div>

        <div className={styles.tabPanel} role="tabpanel" id="map-tab-panel" aria-labelledby={`map-tab-${tab}`}>
          {tab === "image" && <>
            <div className={styles.group}>
              <h2>Ảnh nền</h2>
              {value.imageUrl && <p className={styles.hint}>
                {isUploadedImage(value.imageUrl) || value.imageUrl.startsWith("data:") ? "Đang dùng ảnh bạn đã tải lên." : "Đang dùng ảnh từ đường dẫn trên web."}
              </p>}
              <label className={styles.upload}>
                {uploading ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
                <span><strong>{uploading ? "Đang tải ảnh lên…" : value.imageUrl ? "Đổi ảnh (tải từ máy)" : "Tải ảnh từ máy"}</strong><small>PNG, JPG, WebP · tối đa 10 MB</small></span>
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={e => {
                  const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
                  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) { setError("Chọn ảnh PNG, JPG hoặc WebP không quá 10 MB."); return; }
                  void uploadImage(file);
                }} />
              </label>
              <label className={styles.field}>Nguồn ảnh
                <input value={value.imageSource} maxLength={500} onChange={e => update({ imageSource: e.target.value })} placeholder="Ví dụ: Bảo tàng Lịch sử Quốc gia" />
              </label>
            </div>
            {value.imageUrl && value.mode === "custom" && <button type="button" className={styles.nextStep} onClick={() => setTab("symbols")}>Tiếp theo: đặt ký hiệu →</button>}
          </>}

          {tab === "factions" && <div className={styles.group}>
            <h2>Các phe tham chiến</h2>
            <p className={styles.hint}>Mỗi phe một màu. Ký hiệu sẽ tô theo màu phe và hiện trong chú giải.</p>
            <ul className={styles.factionList}>
              {value.factions.map(f => {
                const count = value.symbols.filter(s => s.factionId === f.id).length;
                return <li className={styles.factionRow} key={f.id}>
                  <input type="color" aria-label={`Màu của ${f.name}`} value={f.color} onChange={e => update({ factions: value.factions.map(item => item.id === f.id ? { ...item, color: e.target.value } : item) })} />
                  <input aria-label={`Tên phe ${f.name}`} value={f.name} maxLength={80} placeholder="Tên phe" onChange={e => update({ factions: value.factions.map(item => item.id === f.id ? { ...item, name: e.target.value } : item) })} />
                  <small title="Số ký hiệu của phe này">{count}</small>
                  <button type="button" className={styles.iconButton} aria-label={`Xóa phe ${f.name}`} title="Xóa phe" onClick={async () => {
                    if (count > 0 && !(await confirm({ title: `Xóa phe ${f.name}?`, description: `${count} ký hiệu thuộc phe này cũng bị xóa.`, confirmLabel: "Xóa phe", variant: "danger" }))) return;
                    const factions = value.factions.filter(item => item.id !== f.id);
                    update({ factions, symbols: value.symbols.filter(s => s.factionId !== f.id) });
                    if (factionId === f.id) setFactionId(factions[0]?.id ?? "");
                  }}><Trash2 size={15} /></button>
                </li>;
              })}
            </ul>
            <form className={styles.factionRow} onSubmit={e => {
              e.preventDefault(); if (!newName.trim()) return;
              // Two sides of the same name could not be told apart in the legend or when comparing: pick the one there.
              const existing = value.factions.find(f => sameFactionName(f.name, newName));
              if (existing) {
                setFactionId(existing.id); setNewName("");
                setFactionNote(`Đã có phe “${existing.name.trim()}”, không thêm phe trùng tên.`);
                return;
              }
              const id = crypto.randomUUID();
              const faction = { id, name: newName.trim(), color: newColor };
              // "Quân ta" / "Quân địch" only let a blank map start drawing: a real side takes out the first one still
              // unused. The new side always goes to the end of the list (where the author looks) and the swap is said,
              // so the add never looks like it did nothing.
              const spare = value.factions.find(f => DEFAULT_FACTION_NAMES.includes(f.name) && !value.symbols.some(s => s.factionId === f.id));
              update({ factions: [...value.factions.filter(f => f.id !== spare?.id), faction] });
              setFactionNote(spare ? `Đã thêm “${faction.name}” và bỏ phe mẫu “${spare.name}” chưa dùng.` : `Đã thêm “${faction.name}”.`);
              setFactionId(id); setNewName("");
            }}>
              <input type="color" aria-label="Màu phe mới" value={newColor} onChange={e => setNewColor(e.target.value)} />
              <input aria-label="Tên phe mới" placeholder="Thêm phe, ví dụ: Quân Nguyên" value={newName} maxLength={80} onChange={e => setNewName(e.target.value)} />
              <button type="submit" className={styles.iconButton} aria-label="Thêm phe" title="Thêm phe" disabled={!newName.trim()}><Plus size={18} /></button>
            </form>
            {factionNote && <p className={styles.hint} role="status">{factionNote}</p>}
          </div>}

          {tab === "phases" && phases.length > 0 && <div className={styles.group}>
            <h2>Các giai đoạn</h2>
            <p className={styles.hint}><Clapperboard size={14} /> Chọn giai đoạn để đặt ký hiệu. Tên và lời thuyết minh sửa ở cột bên phải.</p>
            <ol className={styles.phaseList}>
              {phases.map((p, i) => <li key={p.id} className={cn(styles.phaseCard, p.id === phaseId && styles.phaseCardActive)}>
                <button type="button" className={styles.phaseHead} aria-pressed={p.id === phaseId} onClick={() => pickPhase(p.id)}>
                  <b className={styles.phaseNum}>{i + 1}</b>
                  <span><strong>{p.title || "Chưa đặt tên"}</strong>
                    <small>{value.symbols.filter(x => x.phaseId === p.id).length} ký hiệu · ≈ {Math.round(sceneDurationMs(p.narration) / 1000)} giây</small></span>
                </button>
              </li>)}
            </ol>
            <button type="button" onClick={addPhase}><Plus size={16} />Thêm giai đoạn</button>
          </div>}

          {tab === "phases" && phases.length === 0 && <div className={styles.group}>
            <h2>Diễn biến theo giai đoạn</h2>
            <div className={styles.callout}>
              {/* The walkthrough explains phases; this block only offers the next step. */}
              <span>Chưa có giai đoạn nào.</span>
              <button type="button" className={styles.nextStep} onClick={splitIntoPhases}><Clapperboard size={16} />{legacyNarration.trim() ? "Chia thành giai đoạn" : "Tạo giai đoạn đầu tiên"}</button>
              <button type="button" className={styles.tourLink} onClick={() => setTour("full")}><CircleHelp size={14} />Xem hướng dẫn</button>
            </div>
            {legacyNarration.trim() && <div className={styles.group}>
              <h2>Thuyết minh cũ</h2>
              <p className={styles.legacyNarration}>{legacyNarration}</p>
              <small className={styles.fieldHint}>Đang được đọc ở trang trận đánh cho tới khi bạn chia giai đoạn và lưu.</small>
            </div>}
          </div>}

          {tab === "symbols" && <>
            {!value.imageUrl ? <div className={styles.callout}>
              Cần có ảnh nền trước khi đặt ký hiệu.
              <button type="button" onClick={() => setTab("image")}>Thêm ảnh nền</button>
            </div> : value.mode === "image" ? <div className={styles.callout}>
              Đang dùng ảnh đã vẽ sẵn ký hiệu nên lớp tự vẽ đang ẩn.
              <button type="button" onClick={() => update({ mode: "custom" })}>Chuyển sang tự vẽ</button>
            </div> : <>
              <div className={styles.group} data-tour="practice-factions">
                <h2>{learner && selection.length ? "Phe của ký hiệu đang chọn" : "Vẽ cho phe"}</h2>
                <div className={styles.chips} role="radiogroup" aria-label="Phe cho ký hiệu mới">
                  {value.factions.map(f => <button key={f.id} type="button" role="radio" aria-checked={factionId === f.id}
                    className={cn(styles.chip, factionId === f.id && styles.chipActive)} style={{ "--chip": f.color } as React.CSSProperties}
                    onClick={() => {
                      setFactionId(f.id);
                      if (learner && selection.length) setValue(v => ({ ...v, symbols: v.symbols.map(s => selection.includes(s.id) ? { ...s, factionId: f.id } : s) }));
                    }}><i />{f.name || "Chưa đặt tên"}</button>)}
                  {/* A learner draws for the original map's sides only: a side of their own never matched one (sides are scored by id). */}
                  {!learner && <button type="button" className={styles.chip} onClick={() => setTab("factions")}><Plus size={14} />Phe</button>}
                </div>
              </div>
              {/* .hint is a flex row (icon + text): the text needs one wrapper or every word and <kbd> becomes its own column. */}
              <p className={styles.hint}><MousePointerClick size={14} /><span><b>Bấm</b> để đặt ký hiệu, <b>kéo</b> để vẽ mũi tên và phòng tuyến.</span></p>
              <details className={styles.shortcuts}>
                <summary><Keyboard size={14} aria-hidden="true" />Phím tắt</summary>
                <dl>
                  <dt>Đặt liên tục</dt><dd>Bấm đúp ký hiệu, hoặc <kbd>Shift</kbd> + phím</dd>
                  <dt>Thôi đặt</dt><dd><kbd>Esc</kbd></dd>
                  <dt>Đổi phe</dt><dd><kbd>Q</kbd></dd>
                  <dt>Hoàn tác</dt><dd><kbd>Ctrl</kbd> + <kbd>Z</kbd></dd>
                </dl>
              </details>
              {SYMBOL_GROUPS.map((group, i) => <div className={styles.group} key={group.title} data-tour={i === 0 ? "practice-tools" : undefined}>
                <h2>{group.title}</h2>
                <div className={styles.tools} style={{ color: activeFaction?.color }}>
                  {group.types.filter(type => isSymbolInYear(type, year) || initialValue.symbols.some(s => s.type === type)).map(type => <button key={type} type="button" disabled={!canDraw} draggable={canDraw} aria-pressed={placingType === type}
                    className={cn(placingType === type && styles.toolActive)} data-locked={placingType === type && toolLocked || undefined}
                    title={`${SYMBOL_LABELS[type]}${KEY_OF[type] ? ` (phím ${KEY_OF[type]})` : ""} · bấm đúp để đặt liên tục`}
                    onDragStart={e => { e.dataTransfer.setData("application/x-battle-symbol", type); e.dataTransfer.effectAllowed = "copy"; }}
                    onClick={() => pickTool(type)} onDoubleClick={() => pickTool(type, true)}>
                    {KEY_OF[type] && <kbd className={styles.toolKey} aria-hidden="true">{KEY_OF[type]}</kbd>}
                    <SymbolGlyph type={type} /><span>{SYMBOL_LABELS[type]}</span>
                  </button>)}
                </div>
              </div>)}
            </>}
          </>}
        </div>
        </>}
      </aside>

      <SpotlightTour steps={learner ? practiceTourSteps : tourSteps} open={tour !== null} onClose={closeTour} />
      <main className={styles.workspace} data-tour="canvas">
        {draft && <div className={styles.draftBanner} role="status">
          <span>Có bản nháp chưa lưu trên máy này ({new Date(draft.savedAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}).
            {draft.stale && " Lược đồ đã được lưu lại sau thời điểm đó, khôi phục sẽ ghi đè bản mới hơn."}</span>
          <button type="button" onClick={() => { const map = draft.map; setValue(() => map); setDraft(null); }}>Khôi phục</button>
          <button type="button" onClick={() => setDraft(null)}>Bỏ bản nháp</button>
        </div>}
        {error && <p className={styles.error} role="alert">{error}<button type="button" aria-label="Đóng thông báo" onClick={() => setError("")}><X size={14} /></button></p>}
        {storySteps.length > 0 && (() => {
          const key = activePhase?.id ?? null;
          // The hard level says nothing about what each step holds: no per-step count to aim for.
          const target = sketch ? 0 : practiceSteps?.[key ?? ""] ?? 0;
          const drawn = drawnIn(key);
          const prev = storySteps[stepAt - 1], next = storySteps[stepAt + 1];
          return <div className={styles.storyStep} data-tour="practice-story" aria-live="polite">
            <div className={styles.storyNav}>
              <div className={cn(styles.phaseSteps, styles.storySteps)} role="group" aria-label="Giai đoạn đang vẽ">
                {storySteps.map(id => {
                  const i = id ? phases.findIndex(p => p.id === id) : -1;
                  const goal = sketch ? 0 : practiceSteps?.[id ?? ""] ?? 0;
                  return <button key={id ?? "start"} type="button" aria-pressed={id === key} className={id ? undefined : styles.phaseStepWide}
                    title={id ? `${i + 1}. ${phases[i].title}` : "Bố trí ban đầu"} data-done={(goal > 0 && drawnIn(id) >= goal) || undefined}
                    onClick={() => pickPhase(id)} {...phaseDropProps(id)}>{id ? i + 1 : "Ban đầu"}</button>;
                })}
              </div>
              {/* Count and step buttons share the row with the steps: the card stays short, so the map keeps its height. */}
              <div className={styles.storyActions}>
                <span className={styles.storyCount}>
                  {target ? <>Bước này: <b>{drawn}</b> / {target} ký hiệu</> : drawn ? <>Bước này: <b>{drawn}</b> ký hiệu</> : sketch ? "Bước này chưa vẽ ký hiệu nào" : `Bước này không có ký hiệu cần ${pieces ? "đặt" : "vẽ"}`}
                </span>
                <button type="button" disabled={prev === undefined} onClick={() => pickPhase(prev!)}><ArrowLeft size={14} />Bước trước</button>
                {next !== undefined
                  ? <button type="button" className={styles.primary} onClick={() => pickPhase(next)}>Bước tiếp<ArrowRight size={14} /></button>
                  : <span className={styles.storyLast}>Bước cuối · xong thì bấm <b>So sánh</b></span>}
              </div>
            </div>
            <h2>{activePhase ? `Giai đoạn ${activeIndex + 1}: ${activePhase.title || "Chưa đặt tên"}` : "Bố trí ban đầu"}</h2>
            <p className={styles.storyText}>{activePhase
              ? activePhase.narration.trim() || "Giai đoạn này không có lời kể."
              : `Trước khi giao chiến: ${pieces ? "đặt" : "vẽ"} các vị trí có sẵn như thành lũy, doanh trại, bãi cọc, nơi mai phục và lực lượng đóng quân của mỗi phe.`}</p>
          </div>;
        })()}
        {phases.length > 0 && !learner && <div className={styles.phaseBar} data-tour="phase-bar">
          <div className={styles.phaseSteps} role="group" aria-label="Giai đoạn đang soạn">
            <button type="button" className={styles.phaseStepWide} aria-pressed={!activePhase} title="Ký hiệu hiện suốt trận (địa danh, thành lũy…)" onClick={() => pickPhase(null)} {...phaseDropProps(null)}>Luôn hiện</button>
            {phases.map((p, i) => <button key={p.id} type="button" aria-pressed={p.id === phaseId} aria-label={`Giai đoạn ${i + 1}: ${p.title}`} title={p.title}
              onClick={() => pickPhase(p.id)} {...phaseDropProps(p.id)}>{i + 1}</button>)}
            <button type="button" aria-label="Thêm giai đoạn" title="Thêm giai đoạn" onClick={addPhase}><Plus size={15} /></button>
          </div>
          <strong className={styles.phaseCurrent}>{activePhase ? activePhase.title || "Chưa đặt tên" : "Lớp luôn hiện"}</strong>
          {/* The phase's narration lives in the right column, which only shows it with nothing selected: this jumps there. */}
          {drawingFrame && <span className={styles.drawHint}>Kéo trên lược đồ để khoanh vùng camera · Esc để hủy</span>}
          {value.mode === "custom" && <button type="button" className={styles.sortToggle} aria-pressed={sorting} title="Hiện mọi ký hiệu kèm số giai đoạn để gom nhóm"
            onClick={() => { setSorting(s => !s); setDrawingFrame(false); }}><ListTree size={15} />Phân giai đoạn</button>}
          {!drawingFrame && !sorting && value.mode === "custom" && activePhase && (learner ? activeIndex > 0 : phases.length > 1) && <label className={styles.phaseToggle}><input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} />{learner ? "Hiện mờ giai đoạn trước" : "Hiện mờ các giai đoạn khác"}</label>}
        </div>}
        {sorting && <p className={styles.sortHint}>Chọn ký hiệu (giữ <kbd>Shift</kbd> để chọn thêm, hoặc kéo khung trên vùng trống), rồi bấm phím <kbd>1</kbd>–<kbd>9</kbd> để đưa vào giai đoạn, <kbd>0</kbd> để đưa về «Luôn hiện».</p>}
        <BattleMapCanvas value={value} title={title} selectedId={selectedId} selectedIds={selection} placingType={pieces ? armed?.type ?? null : placingType} stamp={!!pieces} placingColor={activeFaction?.color}
          symbolView={symbolView} phaseBadge={pieces ? undefined : phaseBadge} selectionToolbar={selectionToolbar}
          onMarquee={value.mode === "custom" && !pieces ? (ids, additive) => setSelection(sel => additive ? [...new Set([...sel, ...ids])] : ids) : undefined}
          cameraFrame={activePhase?.camera === "frame" ? activePhase.focus ?? null : null}
          onDrawFrame={drawingFrame && activePhase ? rect => {
            changePhase(activePhase.id, { camera: "frame", focus: rect });
            setDrawingFrame(false);
          } : undefined}
          onSelect={value.mode === "custom" ? selectSymbol : undefined} onMove={(id, x, y) => setValue(v => ({ ...v, symbols: v.symbols.map(s => s.id === id ? moveSymbol(s, x, y) : s) }))}
          onPointsChange={pieces ? undefined : (id, points) => setValue(v => ({ ...v, symbols: v.symbols.map(s => s.id === id ? withPoints(s, points) : s) }))}
          onTransform={pieces ? undefined : (id, patch) => changeSymbol(id, patch)}
          onAdd={addSymbol} onDelete={removeSymbol} legendTitle={title}
          quickLabel={quickLabel && value.symbols.some(s => s.id === quickLabel) ? {
            id: quickLabel, onChange: label => changeSymbol(quickLabel, { label }), onDone: () => setQuickLabel(null),
          } : undefined} />
      </main>

      {!pieces && <aside className={styles.inspector} data-tour="inspector" aria-label={selection.length > 1 ? "Ký hiệu đã chọn" : selected ? "Chỉnh ký hiệu" : activePhase ? "Chỉnh giai đoạn" : "Danh sách ký hiệu"}>
        {selection.length > 1 ? <>
          <div className={styles.inspectorHead}>
            <Layers size={17} />
            <h2>Đã chọn {selection.length} ký hiệu</h2>
            <button type="button" className={styles.iconButton} aria-label="Bỏ chọn" title="Bỏ chọn (Esc)" onClick={() => setSelection([])}><X size={16} /></button>
          </div>
          {!practice && <div className={styles.field}>Chuyển vào giai đoạn
            <div className={styles.phaseSteps} role="group" aria-label="Chuyển các ký hiệu đã chọn vào">
              <button type="button" className={styles.phaseStepWide} onClick={() => assignPhase(selection, null)}>Luôn hiện</button>
              {phases.map((p, i) => <button key={p.id} type="button" title={p.title} onClick={() => assignPhase(selection, p.id)}>{i + 1}</button>)}
              <button type="button" className={styles.phaseStepWide} onClick={() => assignPhase(selection, "new")}><Plus size={14} />Giai đoạn mới</button>
            </div>
          </div>}
          {phases.length > 0 && <p className={styles.hint}><span>Hoặc bấm phím <kbd>1</kbd>–<kbd>{Math.min(9, phases.length)}</kbd>, phím <kbd>0</kbd> để đưa về «Luôn hiện».</span></p>}
          <ul className={styles.layerList}>
            {value.symbols.filter(s => selection.includes(s.id)).map(s => {
              const faction = value.factions.find(f => f.id === s.factionId);
              const i = phaseIndexOf(s);
              return <li key={s.id}>
                <button type="button" onClick={() => selectSymbol(s.id)}>
                  <span className={styles.layerGlyph} style={{ color: faction?.color }}><SymbolGlyph type={s.type} text={s.label} /></span>
                  <span className={styles.layerText}><strong>{s.label || SYMBOL_LABELS[s.type]}</strong><small>{i === -1 ? "Luôn hiện" : `Giai đoạn ${i + 1}`} · {faction?.name}</small></span>
                </button>
                <button type="button" className={styles.iconButton} aria-label="Bỏ khỏi lựa chọn" title="Bỏ khỏi lựa chọn" onClick={() => selectSymbol(s.id, true)}><X size={14} /></button>
              </li>;
            })}
          </ul>
          <button type="button" className={styles.delete} onClick={() => removeSymbols(selection)}><Trash2 size={15} />Xóa {selection.length} ký hiệu</button>
        </> : selected ? <>
          <div className={styles.inspectorHead}>
            <span className={styles.inspectorGlyph} style={{ color: value.factions.find(f => f.id === selected.factionId)?.color }}><SymbolGlyph type={selected.type} text={selected.label} /></span>
            <h2>{SYMBOL_LABELS[selected.type]}</h2>
            <button type="button" className={styles.iconButton} aria-label="Bỏ chọn" title="Bỏ chọn (Esc)" onClick={() => setSelectedId(null)}><X size={16} /></button>
          </div>
          <label className={styles.field}>
            {selected.type === "step" ? "Số / ký tự trong vòng tròn" : selected.type === "label" ? "Nội dung chữ trên lược đồ" : "Ghi chú"}
            <input value={selected.label} maxLength={selected.type === "step" ? 3 : 120}
              placeholder={selected.type === "step" ? "1" : selected.type === "label" ? "Ví dụ: Sông Bạch Đằng" : "Ví dụ: Quân Nguyên rút chạy"}
              aria-describedby={isNoteSymbol(selected.type) ? "symbol-note-hint" : undefined}
              onChange={e => changeSymbol(selected.id, { label: e.target.value })} />
          </label>
          {isNoteSymbol(selected.type) && <small id="symbol-note-hint" className={styles.fieldHint}>Hiện trong bảng chú giải và khi rê chuột vào ký hiệu.</small>}
          {isNoteSymbol(selected.type) && (() => {
            const others = value.symbols.filter(s => s.id !== selected.id && s.type === selected.type && s.factionId === selected.factionId && s.label !== selected.label);
            return others.length > 0 && <button type="button" className={styles.applyAll}
              onClick={() => update({ symbols: value.symbols.map(s => others.some(o => o.id === s.id) ? { ...s, label: selected.label } : s) })}>
              Dùng ghi chú này cho {others.length} ký hiệu {SYMBOL_LABELS[selected.type].toLowerCase()} khác của phe này
            </button>;
          })()}
          {!learner && <div className={styles.field}>Thuộc phe
            <div className={styles.chips} role="radiogroup" aria-label="Thuộc phe">
              {value.factions.map(f => <button key={f.id} type="button" role="radio" aria-checked={selected.factionId === f.id}
                className={cn(styles.chip, selected.factionId === f.id && styles.chipActive)} style={{ "--chip": f.color } as React.CSSProperties}
                onClick={() => changeSymbol(selected.id, { factionId: f.id })}><i />{f.name || "Chưa đặt tên"}</button>)}
            </div>
          </div>}
          {phases.length > 0 && <>
            <label className={styles.field}>{learner ? "Thuộc bước" : "Xuất hiện ở"}
              <select value={phaseIndexOf(selected) === -1 ? "" : selected.phaseId} onChange={e => {
                const next = e.target.value || null;
                changeSymbol(selected.id, { phaseId: next ?? undefined }); setPhaseId(next);
              }}>
                {(!learner || storySteps.includes(null)) && <option value="">{learner ? "Bố trí ban đầu" : "Luôn hiện"}</option>}
                {phases.map((p, i) => <option key={p.id} value={p.id}>{i + 1}. {p.title || "Chưa đặt tên"}</option>)}
              </select>
            </label>
            <small className={styles.fieldHint}>Phím tắt: <kbd>1</kbd>–<kbd>9</kbd> chuyển giai đoạn{!learner && <>, <kbd>0</kbd> về «Luôn hiện»</>}.</small>
            {phaseTools && <div className={styles.field}>Hiệu ứng xuất hiện
              <span className={styles.inline}>
                <select value={selected.effect ?? "auto"} onChange={e => {
                  changeSymbol(selected.id, { effect: e.target.value as SymbolEffect });
                  setEffectPreview(p => ({ id: selected.id, n: (p?.n ?? 0) + 1 }));
                }}>
                  {(Object.keys(SYMBOL_EFFECTS) as SymbolEffect[]).map(fx => <option key={fx} value={fx}>
                    {fx === "auto" ? `Tự động (${SYMBOL_EFFECTS[autoEffect(selected.type)].toLowerCase()})` : SYMBOL_EFFECTS[fx]}</option>)}
                </select>
                <button type="button" onClick={() => setEffectPreview(p => ({ id: selected.id, n: (p?.n ?? 0) + 1 }))}>Chạy thử</button>
              </span>
            </div>}
          </>}
          {isLineSymbol(selected.type) ? <>
            <label className={styles.field}>
              <span className={styles.fieldRow}>Độ đậm nét <output>{Math.round((selected.weight ?? 1) * 100)}%</output></span>
              <input type="range" min={LINE_WEIGHT_MIN} max={LINE_WEIGHT_MAX} step=".1" value={selected.weight ?? 1}
                onChange={e => changeSymbol(selected.id, { weight: Number(e.target.value) === 1 ? undefined : Number(e.target.value) })} />
            </label>
            <button type="button" className={styles.applyAll} onClick={() => changeSymbol(selected.id, selected.points
              ? { points: [...selected.points].reverse() } : { rotation: (selected.rotation + 180) % 360 })}>
              <ArrowLeftRight size={15} />Đảo chiều
            </button>
          </> : <>
            <label className={styles.field}>
              <span className={styles.fieldRow}>Hướng xoay <output>{selected.rotation}°</output></span>
              <input type="range" min="0" max="359" value={selected.rotation} onChange={e => changeSymbol(selected.id, { rotation: Number(e.target.value) })} />
            </label>
            <div className={styles.quickRotate} aria-label="Xoay nhanh">
              {[0, 90, 180, 270].map(deg => <button key={deg} type="button" aria-pressed={selected.rotation === deg} onClick={() => changeSymbol(selected.id, { rotation: deg })}>
                {({ 0: "→", 90: "↓", 180: "←", 270: "↑" } as Record<number, string>)[deg]}
              </button>)}
            </div>
            <label className={styles.field}>
              <span className={styles.fieldRow}>Kích thước <output>{selected.size}%</output></span>
              <input type="range" min={SYMBOL_SIZE_MIN} max={SYMBOL_SIZE_MAX} value={selected.size} onChange={e => changeSymbol(selected.id, { size: Number(e.target.value) })} />
            </label>
          </>}
          <ul className={styles.shortcuts}>
            <li><span>Di chuyển</span><em>Kéo ký hiệu, hoặc phím mũi tên</em></li>
            {isLineSymbol(selected.type) ? <>
              <li><span>Uốn đường</span><em>Kéo các điểm tròn trên đường · kéo điểm nhỏ ở giữa để thêm điểm uốn</em></li>
              <li><span>Bỏ điểm uốn</span><em>Nhấp đúp vào điểm tròn</em></li>
            </> : <>
              <li><span>Xoay</span><em>Kéo nút <RotateCw size={13} /> phía trên ký hiệu · giữ Shift để xoay từng 15°</em></li>
              <li><span>Kích thước</span><em>Kéo nút <MoveHorizontal size={13} /> bên cạnh ký hiệu</em></li>
            </>}
            <li><span>Nhân bản</span><em><kbd>Ctrl</kbd> + <kbd>C</kbd> rồi <kbd>Ctrl</kbd> + <kbd>V</kbd>, hoặc <kbd>Ctrl</kbd> + <kbd>D</kbd></em></li>
            <li><span>Xóa</span><em><kbd>Delete</kbd></em></li>
          </ul>
          <div className={styles.inspectorActions}>
            <button type="button" title="Nhân bản (Ctrl+D)" onClick={() => duplicate(selected)}><Copy size={15} />Nhân bản</button>
            <button type="button" className={styles.delete} title="Xóa (Delete)" onClick={() => removeSymbol(selected.id)}><Trash2 size={15} />Xóa ký hiệu</button>
          </div>
        </> : <>
          {activePhase && phaseTools && <>
            <div className={styles.inspectorHead}>
              <b className={styles.phaseNum}>{activeIndex + 1}</b>
              <h2>Giai đoạn {activeIndex + 1} / {phases.length}</h2>
              <button type="button" className={styles.iconButton} aria-label="Đưa giai đoạn lên trước" title="Lên trước" disabled={activeIndex === 0} onClick={() => movePhase(activePhase.id, -1)}><ArrowUp size={15} /></button>
              <button type="button" className={styles.iconButton} aria-label="Đưa giai đoạn xuống sau" title="Xuống sau" disabled={activeIndex === phases.length - 1} onClick={() => movePhase(activePhase.id, 1)}><ArrowDown size={15} /></button>
              <button type="button" className={styles.iconButton} aria-label="Xóa giai đoạn" title="Xóa giai đoạn" onClick={() => removePhase(activePhase)}><Trash2 size={15} /></button>
            </div>
            <label className={styles.field}>Tên giai đoạn
              <input value={activePhase.title} maxLength={120} placeholder="Ví dụ: Nhử địch vào bãi cọc" onChange={e => changePhase(activePhase.id, { title: e.target.value })} />
            </label>
            <label className={styles.field}>Lời thuyết minh
              <textarea id="phase-narration" className={cn(styles.narration, styles.phaseNarration)} value={activePhase.narration} maxLength={PHASE_NARRATION_MAX} rows={6}
                placeholder="Viết câu ngắn. Mỗi câu được đọc và hiện phụ đề riêng."
                onChange={e => changePhase(activePhase.id, { narration: e.target.value })} />
            </label>
            <small className={styles.narrationCount}>{splitSentences(activePhase.narration).length} câu · đọc ≈ {Math.round(sceneDurationMs(activePhase.narration) / 1000)} giây</small>
            <div className={styles.field}>Camera
              <div className={styles.segmented} role="group" aria-label="Camera của giai đoạn">
                {([["auto", "Tự động"], ["frame", "Khung"], ["full", "Toàn cảnh"]] as const).map(([cam, label]) =>
                  <button key={cam} type="button" aria-pressed={activePhase.camera === cam} onClick={() => setCamera(activePhase, cam)}>{label}</button>)}
              </div>
            </div>
            <div className={styles.cameraHint}>
              {activePhase.camera === "auto" && (value.mode === "image"
                ? "Ảnh vẽ sẵn không có ký hiệu để bám theo: chọn «Khung» để camera phóng vào đúng chỗ."
                : "Phóng vào vùng có ký hiệu của giai đoạn này.")}
              {activePhase.camera === "full" && "Giữ nguyên toàn bộ lược đồ."}
              {activePhase.camera === "frame" && (drawingFrame ? "Kéo trên lược đồ để khoanh vùng."
                : activePhase.focus ? "Camera phóng vào khung nét đứt trên lược đồ." : "Chưa có khung.")}
              {activePhase.camera === "frame" && !drawingFrame && <button type="button" onClick={() => { setDrawingFrame(true); setPlacingType(null); setSelectedId(null); }}>
                {activePhase.focus ? "Vẽ lại khung" : "Vẽ khung"}</button>}
            </div>
          </>}
          {phases.length > 0 && !activePhase && !learner && <p className={styles.hint}>Ký hiệu ở lớp này hiện suốt trận: địa danh, thành lũy, doanh trại…</p>}
          <div className={styles.inspectorHead}>
            <Layers size={17} />
            <h2>{learner && phases.length ? "Bạn đã vẽ ở bước này" : activePhase ? "Thứ tự xuất hiện" : phases.length ? "Lớp luôn hiện" : "Ký hiệu trên lược đồ"}</h2>
            <em>{listedSymbols.length}</em>
          </div>
          {listedSymbols.length === 0 ? <p className={styles.hint}>Chọn ký hiệu ở tab «Ký hiệu» bên trái rồi bấm lên lược đồ để đặt.</p>
            : <ul className={styles.layerList}>
              {listedSymbols.map((s, i) => {
                const faction = value.factions.find(f => f.id === s.factionId);
                const name = s.label || SYMBOL_LABELS[s.type];
                return <li key={s.id} className={styles.dragRow} draggable
                  data-dragging={dragId === s.id || undefined}
                  data-drop={dropAt?.id === s.id ? (dropAt.after ? "after" : "before") : undefined}
                  onDragStart={e => { setDragId(s.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", s.id); }}
                  onDragEnd={() => { setDragId(null); setDropAt(null); setDropPhase(null); }}
                  onDragOver={e => {
                    if (!dragId || dragId === s.id) return;
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    setDropAt({ id: s.id, after: e.clientY > r.top + r.height / 2 });
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    if (dragId && dropAt) reorder(dragId, dropAt.id, dropAt.after);
                    setDragId(null); setDropAt(null);
                  }}>
                  <span className={styles.dragHandle} aria-hidden="true"><GripVertical size={14} /></span>
                  <input type="checkbox" className={styles.rowCheck} checked={selection.includes(s.id)} aria-label={`Chọn ${name}`}
                    onChange={() => selectSymbol(s.id, true)} />
                  <button type="button" onClick={e => selectSymbol(s.id, e.shiftKey || e.ctrlKey || e.metaKey)}
                    title="Alt + ↑/↓ để đổi thứ tự"
                    onKeyDown={e => {
                      // Keyboard alternative to dragging.
                      if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                      const neighbour = listedSymbols[i + (e.key === "ArrowUp" ? -1 : 1)];
                      if (neighbour) { e.preventDefault(); reorder(s.id, neighbour.id, e.key === "ArrowDown"); }
                    }}>
                    <span className={styles.layerGlyph} style={{ color: faction?.color }}><SymbolGlyph type={s.type} text={s.label} /></span>
                    <span className={styles.layerText}><strong>{s.type === "step" ? `${SYMBOL_LABELS.step} ${s.label}` : s.label || SYMBOL_LABELS[s.type]}</strong><small>{s.label && s.type !== "step" ? `${SYMBOL_LABELS[s.type]} · ` : ""}{faction?.name}</small></span>
                  </button>
                  <button type="button" className={styles.iconButton} aria-label={`Xóa ${s.label || SYMBOL_LABELS[s.type]}`} title="Xóa" onClick={() => removeSymbol(s.id)}><Trash2 size={14} /></button>
                </li>;
              })}
            </ul>}
        </>}
      </aside>}
    </div>
  </section>;
}
