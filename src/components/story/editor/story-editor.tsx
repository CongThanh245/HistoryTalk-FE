"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type FinalConnectionState,
  type IsValidConnection,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft,
  BookOpen,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CloudCheck,
  CloudOff,
  HardDrive,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  Redo2,
  Sparkles,
  Undo2,
  Save,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AiJobChip } from "./ai-job-chip";
import { cn } from "@/lib/utils/cn";
import { useStoryEditor } from "@/features/story/editor-store";
import { validateStory } from "@/features/story/graph-utils";
import { storyRepo, type StoryRepo, type StoryStorage } from "@/features/story/story-repo";
import { getApiErrorMessage } from "@/lib/utils/api-error";
import { useAuthStore } from "@/store/auth.store";
import { StoryAiDialog } from "./story-ai-dialog";
import { StoryGuide, useStoryGuideFirstRun } from "./story-guide";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { StaffPublishToggle } from "@/components/staff/staff-publish-toggle";
import { sampleStory } from "@/features/story/story-sample";
import { findCharacter } from "@/features/story/story-assets";
import { ADDABLE_KINDS, KIND_META } from "@/features/story/story-meta";
import type { StoryFlowNode, StoryIssue, StoryNodeKind } from "@/features/story/types";
import "@/features/story/story.css";
import { StoryPlayer } from "../player/story-player";
import { ScaledStage } from "../player/scaled-stage";
import { DeletableEdge } from "./deletable-edge";
import { EditorContext } from "./editor-context";
import type { DocumentImage } from "@/features/story/story-assets";
import { NodeInspector } from "./node-inspector";
import { PublishBlockBanner } from "./publish-block-banner";
import { DRAG_MIME, NodePalette } from "./node-palette";
import { storyNodeTypes } from "./story-nodes";

const edgeTypes = { deletable: DeletableEdge };
const defaultEdgeOptions = {
  type: "deletable",
  markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: "var(--text-tertiary)" },
};

type QuickAdd = { x: number; y: number; flow: { x: number; y: number }; from?: { source: string; handle: string } };
/** `jump` restarts the player at `from` (a card clicked while the docked preview is open). */
type Preview = { from?: string; docked: boolean; jump?: number };

function ToolButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 cursor-pointer place-items-center rounded-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-deep)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function SaveStatus({
  saving,
  savedAt,
  storage,
  failed,
  held,
  unsaved,
}: {
  saving: boolean;
  savedAt: Date | null;
  storage: StoryStorage;
  failed: boolean;
  held: boolean;
  unsaved: boolean;
}) {
  if (held && unsaved)
    return (
      <span
        className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent-gold)]"
        title="Kịch bản đang xuất bản nên chỉ lưu được khi không còn vấn đề nào. Học sinh vẫn xem bản đã lưu trước đó. Muốn lưu nháp khi còn vấn đề: gỡ xuất bản."
      >
        <CloudOff className="size-3.5" /> Chưa lưu · xử lý hết vấn đề rồi bấm Lưu
      </span>
    );
  if (unsaved && !saving)
    return (
      <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent-gold)]" title="Học sinh vẫn xem bản đã lưu trước đó cho tới khi bấm Lưu.">
        <CloudOff className="size-3.5" /> Có thay đổi chưa lưu
      </span>
    );
  if (saving)
    return (
      <span className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
        <Loader2 className="size-3.5 animate-spin" /> Đang lưu…
      </span>
    );
  if (failed)
    return (
      <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent-gold)]" title="Thay đổi sẽ được lưu lại ở lần sửa tiếp theo, hoặc bấm Ctrl S">
        <CloudOff className="size-3.5" /> Chưa lưu được
      </span>
    );
  if (storage === "local")
    return (
      <span
        className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent-brass)]"
        title="Máy chủ chưa hỗ trợ lưu kịch bản (storyScript). Kịch bản đang được giữ trên trình duyệt này và sẽ tự chuyển lên máy chủ khi backend sẵn sàng."
      >
        <HardDrive className="size-3.5" /> Chỉ lưu trên trình duyệt này
      </span>
    );
  if (!savedAt) return null;
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
      <CloudCheck className="size-3.5" /> Đã lưu {savedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
    </span>
  );
}

function QuickAddMenu({ menu, onPick, onClose }: { menu: QuickAdd; onPick: (kind: StoryNodeKind) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      const kind = ADDABLE_KINDS.find((k) => KIND_META[k].shortcut === e.key);
      if (kind) {
        e.preventDefault();
        onPick(kind);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onPick, onClose]);

  return (
    <div
      ref={ref}
      className="story-fade-in absolute z-50 w-56 overflow-hidden rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.5)]"
      style={{ left: menu.x, top: menu.y }}
    >
      <p className="border-b border-[var(--border-default)] px-3 py-2 text-[12px] font-bold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
        {menu.from ? "Tạo bước tiếp theo" : "Thêm bước"}
      </p>
      {ADDABLE_KINDS.map((kind) => {
        const meta = KIND_META[kind];
        const Icon = meta.icon;
        return (
          <button
            key={kind}
            type="button"
            onClick={() => onPick(kind)}
            className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-[var(--bg-deep)]"
          >
            <span className="grid size-6 place-items-center rounded-sm text-white" style={{ background: meta.color }}>
              <Icon className="size-3.5" />
            </span>
            <span className="flex-1 font-medium">{meta.label}</span>
            <kbd className="rounded-[3px] border border-[var(--border-strong)] px-1 font-mono text-[12px] text-[var(--text-muted)]">{meta.shortcut}</kbd>
          </button>
        );
      })}
    </div>
  );
}

function EditorInner({ storyId, repo }: { storyId: string; repo: StoryRepo }) {
  const flow = useReactFlow<StoryFlowNode>();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const meta = useStoryEditor((s) => s.meta);
  const nodes = useStoryEditor((s) => s.nodes);
  const edges = useStoryEditor((s) => s.edges);
  const revision = useStoryEditor((s) => s.revision);
  const canUndo = useStoryEditor((s) => s.past.length > 0);
  const canRedo = useStoryEditor((s) => s.future.length > 0);
  const { load, toDoc, commit, undo, redo, onNodesChange, onEdgesChange, connect, addNode, duplicate, select, updateMeta } =
    useStoryEditor.getState();

  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [saving, setSaving] = useState(false);
  const [storage, setStorage] = useState<StoryStorage>("server");
  const [saveFailed, setSaveFailed] = useState(false);
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingRef = useRef(false);
  /** Message of the last failed save (the server says why a publish was refused). */
  const lastErrorRef = useRef("");
  /** True while the story is published and has errors: changes stay in the editor, not on the server. */
  const holdRef = useRef(false);
  /** Changes not on the server yet (drafts autosave; a published story waits for "Lưu"). */
  const [dirty, setDirty] = useState(false);
  const [publishBlock, setPublishBlock] = useState<string | null>(null);
  const cast = useStoryEditor((s) => s.cast);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [quickAdd, setQuickAdd] = useState<QuickAdd | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [liveId, setLiveId] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  // Guide with illustrations: opens by itself on the first visit, then from the "?" button.
  const [guideOpen, setGuideOpen] = useStoryGuideFirstRun(status === "ready");
  const [sampleConfirmOpen, setSampleConfirmOpen] = useState(false);
  const role = useAuthStore((s) => s.user?.role);
  const canUseAi = role === "CONTENT_ADMIN" || role === "TEACHER";

  // Load the context's story (or a new one) from the server. `storyId` is the context id.
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    repo
      .load(storyId)
      .then(({ doc, storage: where, isNew, cast }) => {
        if (cancelled) return;
        load(doc);
        useStoryEditor.getState().setCast(cast);
        setStorage(where);
        setSavedAt(isNew ? null : new Date(doc.updatedAt));
        setStatus("ready");
        requestAnimationFrame(() => fitOrStart());
      })
      .catch(() => {
        if (!cancelled) setStatus("missing");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on story change
  }, [storyId, repo, load, flow]);

  /**
   * Fit the whole story when it is readable that way; a long story would be
   * shrunk to unreadable cards, so start at the beginning at a working zoom instead.
   */
  function fitOrStart() {
    const box = wrapperRef.current?.getBoundingClientRect();
    const all = flow.getNodes();
    if (!box || !all.length) return;
    const bounds = flow.getNodesBounds(all);
    const zoom = Math.min(box.width / (bounds.width + 160), box.height / (bounds.height + 160), 1);
    if (zoom >= 0.6) {
      flow.fitView({ padding: 0.15, maxZoom: 1, duration: 300 });
      return;
    }
    const start = all.find((n) => n.type === "start") ?? all[0];
    flow.setViewport({ x: 80 - start.position.x * 0.8, y: box.height / 2 - start.position.y * 0.8, zoom: 0.8 }, { duration: 300 });
  }

  /** Saves the current story; saves run one after another so an older one never lands last. */
  const saveNow = useCallback((opts?: { quiet?: boolean }): Promise<StoryStorage | null> => {
    // A published story with errors is not sent: students keep the last good version until the errors are fixed.
    if (holdRef.current) {
      pendingRef.current = true;
      return Promise.resolve(null);
    }
    pendingRef.current = false;
    const run = async () => {
      const doc = toDoc();
      if (!doc) return null;
      const savedRevision = useStoryEditor.getState().revision;
      setSaving(true);
      try {
        const where = await repo.save(doc);
        setStorage(where);
        setSaveFailed(false);
        setSavedAt(new Date());
        // A change made while this save was in flight is still unsaved.
        if (useStoryEditor.getState().revision === savedRevision) setDirty(false);
        return where;
      } catch (e) {
        lastErrorRef.current = getApiErrorMessage(e, "Vui lòng thử lại.");
        setSaveFailed((already) => {
          if (!already && !opts?.quiet) toast.error("Không lưu được kịch bản", { description: lastErrorRef.current });
          return true;
        });
        return null;
      } finally {
        setSaving(false);
      }
    };
    const next = saveChainRef.current.then(run, run);
    saveChainRef.current = next;
    return next;
  }, [toDoc, repo]);

  // A draft autosaves a moment after the last change (each save is a request, so not on every keystroke).
  // A published story is what students see: it changes only when the author presses "Lưu".
  const isPublished = meta?.status === "published";
  useEffect(() => {
    if (status !== "ready" || revision === 0) return;
    pendingRef.current = true;
    setDirty(true);
    if (isPublished) return;
    const t = window.setTimeout(() => void saveNow(), 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a content change, not on publishing
  }, [revision, status, saveNow]);

  // Leaving with a change not yet sent: send it, and warn on a tab close.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!pendingRef.current) return;
      void saveNow();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (pendingRef.current) void saveNow();
    };
  }, [saveNow]);

  const narratorId = meta?.narratorId ?? null;
  const issues = useMemo(() => {
    const found = validateStory(nodes, edges);
    // Speakers must still belong to the context: a character deleted or unlinked since (its id stays in the step)
    // would show as an unnamed speaker, and the server refuses to publish it.
    // An empty cast is also what a failed character request gives: then leave it to the server.
    if (status !== "ready" || cast.length === 0) return found;
    const known = new Set(cast);
    for (const n of nodes) {
      const speakerId = "speakerId" in n.data ? n.data.speakerId : null;
      if (speakerId && !known.has(speakerId))
        found.push({ nodeId: n.id, level: "error", message: "Người nói không còn thuộc sự kiện lịch sử này (đã xóa hoặc bỏ liên kết). Chọn lại người nói." });
    }
    const start = nodes.find((n) => n.data.kind === "start");
    if (narratorId && !known.has(narratorId) && start)
      found.push({ nodeId: start.id, level: "error", message: "Nhân vật kể chính không còn thuộc sự kiện lịch sử này. Bỏ chọn bước trên khung vẽ rồi chọn lại nhân vật kể chính ở cột phải." });
    return found;
  }, [nodes, edges, cast, status, narratorId]);
  const issuesByNode = useMemo(() => {
    const map = new Map<string, StoryIssue[]>();
    for (const i of issues) map.set(i.nodeId, [...(map.get(i.nodeId) ?? []), i]);
    return map;
  }, [issues]);
  const connectedHandles = useMemo(() => new Set(edges.map((e) => `${e.source}:${e.sourceHandle ?? "next"}`)), [edges]);
  const [docImages, setDocImages] = useState<DocumentImage[]>([]);
  const contextId = meta?.contextId;
  useEffect(() => {
    if (!contextId) return;
    let live = true;
    repo.listDocumentImages(contextId).then((images) => live && setDocImages(images)).catch(() => {});
    return () => {
      live = false;
    };
  }, [contextId, repo]);
  const contextName = meta?.contextName ?? "";
  const editorContext = useMemo(
    () => ({ issuesByNode, connectedHandles, docImages, contextName }),
    [issuesByNode, connectedHandles, docImages, contextName],
  );
  const errorCount = issues.filter((i) => i.level === "error").length;
  const warningCount = issues.length - errorCount;
  const held = meta?.status === "published" && errorCount > 0;
  useEffect(() => {
    holdRef.current = held;
  }, [held]);
  /** The "Lưu" button and Ctrl S. */
  const saveByHand = () => {
    if (holdRef.current) {
      select(null);
      toast.error(`Chưa lưu: còn ${errorCount} vấn đề`, { description: "Kịch bản đang xuất bản nên phải xử lý hết vấn đề mới lưu được. Muốn lưu nháp thì gỡ xuất bản." });
      return;
    }
    void saveNow().then((where) => where && toast.success(isPublished ? "Đã lưu và cập nhật bản học sinh đang xem" : "Đã lưu"));
  };
  const saveByHandRef = useRef(saveByHand);
  useEffect(() => {
    saveByHandRef.current = saveByHand;
  });
  const selected = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  // Vừa xem vừa sửa: clicking a card while the docked preview is open plays from that card (the start card
  // plays from the beginning).
  const clickedId = selected.length === 1 ? selected[0].id : null;
  const clickedKind = selected.length === 1 ? selected[0].data.kind : null;
  const previewDocked = !!preview?.docked;
  const seenClickRef = useRef<string | null>(null);
  useEffect(() => {
    const isNew = clickedId !== seenClickRef.current;
    seenClickRef.current = clickedId;
    if (!previewDocked || !clickedId || !isNew) return;
    setPreview((p) => (p ? { ...p, from: clickedKind === "start" ? undefined : clickedId, jump: (p.jump ?? 0) + 1 } : p));
  }, [previewDocked, clickedId, clickedKind]);
  // The docked preview can be dragged by its title bar; null = its default corner.
  const [dockPos, setDockPos] = useState<{ x: number; y: number } | null>(null);
  const startDockDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!preview?.docked || (e.target as HTMLElement).closest("button")) return;
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    const dx = e.clientX - box.left;
    const dy = e.clientY - box.top;
    const move = (ev: PointerEvent) =>
      setDockPos({
        x: Math.min(Math.max(ev.clientX - dx, 0), window.innerWidth - box.width),
        y: Math.min(Math.max(ev.clientY - dy, 0), window.innerHeight - 40),
      });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };

  // Highlight the node the preview is on.
  const displayNodes = useMemo(
    () => (preview && liveId ? nodes.map((n) => (n.id === liveId ? { ...n, className: "story-live" } : n)) : nodes),
    [nodes, preview, liveId],
  );

  const focusNode = useCallback(
    (id: string) => {
      const node = flow.getNode(id);
      if (!node) return;
      select(id);
      const w = node.measured?.width ?? 260;
      const h = node.measured?.height ?? 120;
      flow.setCenter(node.position.x + w / 2, node.position.y + h / 2, { zoom: Math.max(flow.getZoom(), 0.9), duration: 450 });
    },
    [flow, select],
  );

  const addAtCenter = useCallback(
    (kind: StoryNodeKind) => {
      const box = wrapperRef.current?.getBoundingClientRect();
      if (!box) return;
      const base = flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
      // Place next to the selected node and link it, so clicking the palette builds a chain.
      const anchor = selected.length === 1 ? selected[0] : null;
      const handle = anchor ? (anchor.data.kind === "line" || anchor.data.kind === "start" ? "next" : null) : null;
      const position = anchor
        ? { x: anchor.position.x + 340, y: anchor.position.y }
        : { x: base.x - 130 + (Math.random() * 40 - 20), y: base.y - 60 + (Math.random() * 40 - 20) };
      const id = addNode(kind, position, anchor && handle && !connectedHandles.has(`${anchor.id}:next`) ? { source: anchor.id, handle } : undefined);
      requestAnimationFrame(() => focusNode(id));
    },
    [flow, selected, addNode, connectedHandles, focusNode],
  );

  const onDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      const kind = e.dataTransfer.getData(DRAG_MIME) as StoryNodeKind;
      if (!kind) return;
      const pos = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode(kind, { x: pos.x - 130, y: pos.y - 24 });
    },
    [flow, addNode],
  );

  const openQuickAdd = useCallback(
    (clientX: number, clientY: number, from?: QuickAdd["from"]) => {
      const box = wrapperRef.current?.getBoundingClientRect();
      if (!box) return;
      const x = Math.min(clientX - box.left, box.width - 232);
      const y = Math.min(clientY - box.top, box.height - 250);
      setQuickAdd({ x, y, flow: flow.screenToFlowPosition({ x: clientX, y: clientY }), from });
    },
    [flow],
  );

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid || !state.fromNode || state.fromHandle?.type !== "source") return;
      const point = "changedTouches" in event ? event.changedTouches[0] : event;
      openQuickAdd(point.clientX, point.clientY, { source: state.fromNode.id, handle: state.fromHandle.id ?? "next" });
    },
    [openQuickAdd],
  );

  const pickQuickAdd = useCallback(
    (kind: StoryNodeKind) => {
      if (!quickAdd) return;
      addNode(kind, { x: quickAdd.flow.x, y: quickAdd.flow.y - 22 }, quickAdd.from);
      setQuickAdd(null);
    },
    [quickAdd, addNode],
  );

  const isValidConnection: IsValidConnection = useCallback(
    (c) => c.source !== c.target && flow.getNode(c.target)?.type !== "start",
    [flow],
  );

  const openPreview = useCallback((from?: string) => setPreview({ from, docked: false }), []);

  const closePreview = useCallback(() => {
    setPreview(null);
    if (liveId && flow.getNode(liveId)) focusNode(liveId);
  }, [liveId, flow, focusNode]);

  const publish = () => {
    if (errorCount) {
      select(null);
      toast.error(`Còn ${errorCount} vấn đề cần xử lý trước khi xuất bản`, { description: "Danh sách vấn đề ở bảng bên phải." });
      return;
    }
    updateMeta({ status: "published" });
    setPublishBlock(null);
    void saveNow({ quiet: true }).then((where) => {
      // Refused (e.g. a local story whose context or characters students cannot see yet): keep the server's reason
      // on screen, and stay a draft so later autosaves are not refused too.
      if (where === null) {
        updateMeta({ status: "draft" });
        setPublishBlock(lastErrorRef.current || "Máy chủ từ chối xuất bản kịch bản.");
      } else if (where === "server") toast.success("Đã xuất bản", { description: "Học sinh mở sự kiện lịch sử này sẽ xem kịch bản thay cho video." });
      else if (where === "local")
        toast.warning("Đã đánh dấu xuất bản, nhưng học sinh chưa thấy được", {
          description: "Máy chủ chưa hỗ trợ lưu kịch bản. Kịch bản sẽ hiện với học sinh khi backend có trường storyScript.",
        });
    });
  };

  const unpublish = () => {
    updateMeta({ status: "draft" });
    holdRef.current = false;
    void saveNow().then((where) => {
      if (where) toast.success("Đã gỡ xuất bản", { description: "Học sinh sẽ thấy lại video giới thiệu (nếu có)." });
    });
  };

  // Editor shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = !!target.closest("input, textarea, select, [contenteditable]");
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveByHandRef.current();
        return;
      }
      if (typing || (preview && !preview.docked)) return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicate(selected.map((n) => n.id));
      } else if (!mod && !e.altKey && !preview && !quickAdd) {
        const kind = ADDABLE_KINDS.find((k) => KIND_META[k].shortcut === e.key);
        if (kind) addAtCenter(kind);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, quickAdd, selected, toDoc, undo, redo, duplicate, addAtCenter]);

  if (status === "missing") {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div>
          <p className="text-[18px] font-bold">Không tải được sự kiện lịch sử</p>
          <p className="mt-1 text-[13.5px] text-[var(--text-muted)]">Sự kiện lịch sử không tồn tại, đã bị xóa, hoặc mạng đang lỗi.</p>
          <Link href={repo.backHref} className="mt-3 inline-block text-[14px] font-semibold text-[var(--accent-gold)] underline">
            {repo.backLabel}
          </Link>
        </div>
      </div>
    );
  }

  /** Replaces the canvas with the worked example (undoable), for authors who do not know where to start. */
  /** Asks in the app's own dialog (not the browser's) before replacing a story that has steps. */
  const useSample = () => {
    if (useStoryEditor.getState().nodes.length > 1) setSampleConfirmOpen(true);
    else applySample();
  };
  const applySample = () => {
    const editor = useStoryEditor.getState();
    const speakerId = editor.cast[0] ?? null;
    const story = sampleStory(meta?.contextName || "sự kiện lịch sử này", speakerId, findCharacter(speakerId)?.name ?? null);
    editor.commit();
    useStoryEditor.setState({ nodes: story.nodes, edges: story.edges, revision: useStoryEditor.getState().revision + 1 });
    requestAnimationFrame(() => flow.fitView({ padding: 0.15, duration: 400, maxZoom: 1 }));
    toast.success("Đã mở kịch bản mẫu", { description: "Sửa chữ trong [ngoặc vuông] ở từng thẻ. Ctrl Z để hoàn tác." });
  };

  return (
    <EditorContext.Provider value={editorContext}>
      <div className="flex h-full min-h-0 flex-col">
        {/* Toolbar */}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--border-strong)] bg-[var(--bg-surface)] px-3">
          <Link
            href={repo.backHref}
            aria-label={repo.backLabel}
            className="grid size-9 place-items-center rounded-sm text-[var(--text-secondary)] hover:bg-[var(--bg-deep)]"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <input
                value={meta?.title ?? ""}
                onChange={(e) => updateMeta({ title: e.target.value })}
                aria-label="Tên kịch bản"
                className="field-sizing-content min-w-[120px] max-w-[420px] truncate rounded-sm border border-transparent bg-transparent px-1.5 py-0.5 text-[15px] font-bold outline-none hover:border-[var(--border-strong)] focus:border-[var(--text-primary)] focus:bg-[var(--bg-elevated)]"
              />
            </div>
            <div className="flex items-center gap-3 px-1.5">
              <span className="truncate text-[12px] text-[var(--text-muted)]">{meta?.contextName}</span>
              <SaveStatus saving={saving} savedAt={savedAt} storage={storage} failed={saveFailed} held={held} unsaved={isPublished && dirty} />
            </div>
          </div>

          <button
            type="button"
            onClick={saveByHand}
            disabled={!meta || saving || !dirty}
            title={
              held
                ? "Còn vấn đề: xử lý hết mới lưu được bản đang xuất bản"
                : isPublished
                  ? "Lưu và cập nhật bản học sinh đang xem (Ctrl S)"
                  : "Lưu ngay (bản nháp cũng tự lưu sau mỗi lần sửa) · Ctrl S"
            }
            className={cn(
              "flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-3 text-[13px] font-semibold disabled:cursor-default disabled:opacity-45",
              isPublished && dirty && !held
                ? "bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)]"
                : "border border-[var(--border-strong)] hover:bg-[var(--bg-deep)]",
            )}
          >
            <Save className="size-4" /> Lưu
          </button>

          {/* Same publish switch (with confirm) as the context and character forms, in line with the tools. */}
          <StaffPublishToggle
            compact
            className="h-9 shrink-0 py-0"
            isPublished={meta?.status === "published"}
            disabled={!meta || saving}
            canPublish={errorCount === 0}
            onBlockedAttempt={publish}
            entityLabel="kịch bản"
            audience={repo.audienceLabel}
            onPublish={publish}
            onUnpublish={unpublish}
          />
          <div className="flex items-center gap-0.5 border-r border-[var(--border-default)] pr-2">
            <ToolButton label="Hoàn tác (Ctrl Z)" onClick={undo} disabled={!canUndo}>
              <Undo2 className="size-4" />
            </ToolButton>
            <ToolButton label="Làm lại (Ctrl Y)" onClick={redo} disabled={!canRedo}>
              <Redo2 className="size-4" />
            </ToolButton>
          </div>

          {/* The story's check in one place: red "N vấn đề" to fix, or a green tick when it is ready to publish.
              It opens the settings panel, which lists the errors / notes in detail. */}
          <button
            type="button"
            onClick={() => select(null)}
            title={errorCount ? "Xem danh sách vấn đề" : warningCount ? "Mọi nhánh đều đi tới kết thúc · xem các lưu ý" : "Mọi nhánh đều đi tới kết thúc"}
            className={cn(
              "flex h-9 cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-[12.5px] font-semibold",
              errorCount ? "text-[var(--accent-gold)] hover:bg-[var(--accent-gold-active-bg)]" : "text-[var(--accent-teal)] hover:bg-[var(--bg-deep)]",
            )}
          >
            {errorCount ? <CircleAlert className="size-4" /> : <CircleCheck className="size-4" />}
            {errorCount ? `${errorCount} vấn đề` : "Sẵn sàng xuất bản"}
            {!errorCount && warningCount > 0 && <span className="font-normal text-[var(--text-muted)]">· {warningCount} lưu ý</span>}
          </button>

          <ToolButton label="Hướng dẫn soạn kịch bản" onClick={() => setGuideOpen(true)}>
            <CircleHelp className="size-4" />
          </ToolButton>
          {canUseAi && <AiJobChip storyKey={meta?.contextId} />}
          {canUseAi && (
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              title="AI viết kịch bản, viết tiếp, thêm câu hỏi hoặc viết lại theo tài liệu của sự kiện lịch sử"
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-strong)] px-3 text-[13px] font-semibold hover:border-[var(--text-primary)]"
            >
              <Sparkles className="size-4" /> AI soạn
            </button>
          )}
          <button
            type="button"
            onClick={() => openPreview()}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--text-primary)] px-3 text-[13px] font-semibold hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]"
          >
            <Play className="size-4" /> Xem thử
          </button>
        </header>
        {canUseAi && <StoryAiDialog open={aiOpen} onOpenChange={setAiOpen} repo={repo} />}
        <StoryGuide open={guideOpen} onOpenChange={setGuideOpen} onUseSample={nodes.length <= 3 ? useSample : undefined} />
        <ConfirmDialog
          open={sampleConfirmOpen}
          onOpenChange={setSampleConfirmOpen}
          title="Thay bằng kịch bản mẫu?"
          description="Các bước đang có trên khung vẽ sẽ được thay bằng kịch bản mẫu. Bạn có thể hoàn tác bằng Ctrl Z."
          confirmLabel="Dùng kịch bản mẫu"
          cancelLabel="Giữ kịch bản hiện tại"
          variant="warning"
          onConfirm={() => {
            setSampleConfirmOpen(false);
            applySample();
          }}
        />
        {publishBlock && <PublishBlockBanner message={publishBlock} cast={cast} repo={repo} onClose={() => setPublishBlock(null)} />}

        <div className="flex min-h-0 flex-1">
          <NodePalette onAdd={addAtCenter} />

          <div
            ref={wrapperRef}
            className="relative min-w-0 flex-1"
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
            }}
            onDrop={onDrop}
            onDoubleClick={(e: ReactMouseEvent) => {
              if ((e.target as HTMLElement).classList.contains("react-flow__pane")) openQuickAdd(e.clientX, e.clientY);
            }}
          >
            <ReactFlow<StoryFlowNode>
              className="story-flow"
              nodes={displayNodes}
              edges={edges}
              nodeTypes={storyNodeTypes}
              edgeTypes={edgeTypes}
              defaultEdgeOptions={defaultEdgeOptions}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={connect}
              onConnectEnd={onConnectEnd}
              isValidConnection={isValidConnection}
              onNodeDragStart={() => commit()}
              onPaneClick={() => setQuickAdd(null)}
              deleteKeyCode={["Delete", "Backspace"]}
              multiSelectionKeyCode={["Shift", "Meta", "Control"]}
              zoomOnDoubleClick={false}
              snapToGrid
              snapGrid={[8, 8]}
              minZoom={0.2}
              maxZoom={1.8}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="var(--story-canvas-dot)" />
              <Controls showInteractive={false} position="bottom-left" />
              <MiniMap
                pannable
                zoomable
                position="bottom-right"
                nodeBorderRadius={4}
                nodeColor={(n) => KIND_META[(n.type as StoryNodeKind) ?? "line"].color}
                style={{ width: 180, height: 120 }}
              />
              {nodes.length <= 3 && (
                <Panel position="top-center">
                  {/* A set width: shrunk to its content, the panel wrapped every button and phrase onto two lines. */}
                  <div className="story-fade-in w-[min(440px,calc(100vw-4rem))] rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/90 px-5 py-3.5 text-[13px] text-[var(--text-tertiary)] backdrop-blur">
                    <ul className="space-y-1 leading-5">
                      <li>• Kéo các bước từ cột trái vào đây</li>
                      <li>• Kéo từ <span className="font-semibold text-[var(--accent-gold)]">chấm tròn</span> ra chỗ trống để tạo bước nối tiếp</li>
                      <li>• Nhấp đúp vào chỗ trống để thêm nhanh</li>
                    </ul>
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-dashed border-[var(--border-default)] pt-3">
                      <span className="whitespace-nowrap">Chưa biết bắt đầu?</span>
                      <button type="button" onClick={useSample} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-[var(--text-primary)] px-2.5 py-1 font-semibold text-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]">
                        <BookOpen className="size-3.5 shrink-0" /> Mở kịch bản mẫu
                      </button>
                      <button type="button" onClick={() => setGuideOpen(true)} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-1 py-1 font-semibold text-[var(--accent-gold)] hover:underline">
                        <CircleHelp className="size-3.5 shrink-0" /> Xem hướng dẫn
                      </button>
                    </div>
                  </div>
                </Panel>
              )}
            </ReactFlow>

            {quickAdd && <QuickAddMenu menu={quickAdd} onPick={pickQuickAdd} onClose={() => setQuickAdd(null)} />}
            {status === "loading" && (
              <div className="absolute inset-0 z-30 grid place-items-center bg-[var(--story-canvas)]">
                <span className="flex items-center gap-2 text-[13.5px] text-[var(--text-muted)]">
                  <Loader2 className="size-4 animate-spin" /> Đang tải kịch bản…
                </span>
              </div>
            )}
          </div>

          <NodeInspector selected={selected} issues={issues} issuesByNode={issuesByNode} onFocus={focusNode} onPreview={openPreview} />
        </div>
      </div>

      {/*
        One player for both modes (same tree, only classes change) so switching
        between full screen and docked keeps the learner's progress.
        Docked: the canvas stays usable and the live step lights up on it.
      */}
      {preview &&
        typeof document !== "undefined" &&
        createPortal(
        <div
          className={cn(
            "fixed flex flex-col",
            preview.docked
              ? cn(
                  "story-fade-in z-[70] w-[440px] overflow-hidden rounded-md border border-[var(--border-strong)] bg-black shadow-2xl",
                  !dockPos && "bottom-[150px] right-[356px] max-md:right-4",
                )
              : "inset-0 z-[80] bg-black",
          )}
          style={preview.docked && dockPos ? { left: dockPos.x, top: dockPos.y } : undefined}
        >
          <div
            onPointerDown={startDockDrag}
            className={cn(
              "flex items-center gap-2 text-[#F5F2EA]",
              preview.docked ? "cursor-move touch-none select-none bg-[#14110F] px-2 py-1" : "absolute top-4 left-1/2 z-[90] -translate-x-1/2 bg-black/60 backdrop-blur-sm",
            )}
          >
            {preview.docked && (
              <p className="min-w-0 truncate px-1 text-[12px] text-white/60" title="Kéo thanh này để di chuyển khung">
                <span className="font-bold uppercase tracking-wider">Xem thử</span> · bấm thẻ để phát từ thẻ đó
              </p>
            )}
            <button
              type="button"
              onClick={() => setPreview({ ...preview, docked: !preview.docked })}
              title={preview.docked ? "Phóng to" : "Thu nhỏ để vừa xem vừa sửa: bấm thẻ nào trên khung vẽ thì phát từ thẻ đó"}
              className={cn(
                "ml-auto flex shrink-0 cursor-pointer items-center gap-1.5 rounded-sm",
                preview.docked ? "p-1 hover:bg-white/10" : "border border-white/25 px-3 py-1.5 text-[12.5px] font-semibold hover:border-white",
              )}
            >
              {preview.docked ? <Maximize2 className="size-3.5" /> : <Minimize2 className="size-3.5" />}
              {!preview.docked && "Vừa xem vừa sửa"}
            </button>
            {preview.docked && (
              <button type="button" aria-label="Đóng" title="Đóng" onClick={closePreview} className="cursor-pointer rounded-sm p-1 hover:bg-white/10">
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <div className={preview.docked ? "aspect-video" : "min-h-0 flex-1"}>
            <ScaledStage fill={!preview.docked}>
              <StoryPlayer key={preview.jump ?? 0} nodes={nodes} edges={edges} title={meta?.title ?? ""} startAt={preview.from} onClose={closePreview} onNodeChange={setLiveId} />
            </ScaledStage>
          </div>
        </div>,
          document.body,
        )}
    </EditorContext.Provider>
  );
}

/** `repo` decides where the story lives: HistoryTalk's contexts (default) or a teacher's local context. */
export function StoryEditor({ storyId, repo = storyRepo }: { storyId: string; repo?: StoryRepo }) {
  return (
    <ReactFlowProvider>
      <EditorInner storyId={storyId} repo={repo} />
    </ReactFlowProvider>
  );
}
