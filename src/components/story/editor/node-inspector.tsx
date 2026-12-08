"use client";

import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CircleAlert,
  Copy,
  Crosshair,
  ImagePlus,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils/cn";
import { useStoryEditor } from "@/features/story/editor-store";
import { option, storyStats } from "@/features/story/graph-utils";
import { COLOR_BACKGROUNDS, STORY_BACKGROUNDS, findBackground, isUploadedBackground, storyCharacters } from "@/features/story/story-assets";
import { battleMapImageService } from "@/services/media.service";
import { toast } from "sonner";
import { KIND_META, NARRATOR_LABEL } from "@/features/story/story-meta";
import type { StoryFlowNode, StoryIssue, StoryNodeData, StoryOption } from "@/features/story/types";
import { CharacterAvatar } from "../character-avatar";
import { BackgroundSearchDialog } from "./background-search";
import { useEditorContext } from "./editor-context";

// ── Small building blocks ─────────────────────────────────

function Field({ label, hint, count, max, children }: { label: string; hint?: string; count?: number; max?: number; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-[12px] font-semibold text-[var(--text-secondary)]">{label}</label>
        {count !== undefined && (
          <span className={cn("text-[11px] tabular-nums text-[var(--text-muted)]", max && count > max && "font-semibold text-[var(--accent-gold)]")}>
            {count}
            {max ? `/${max}` : ""}
          </span>
        )}
      </div>
      {children}
      {hint && <p className="text-[11px] leading-snug text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">{children}</p>;
}

function IconButton({ label, onClick, children, danger, disabled }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-8 shrink-0 cursor-pointer place-items-center rounded-sm border border-transparent text-[var(--text-tertiary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-deep)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-35",
        danger && "hover:border-[var(--accent-gold)] hover:bg-[var(--accent-gold-active-bg)] hover:text-[var(--accent-gold)]",
      )}
    >
      {children}
    </button>
  );
}

function IssueList({ issues, onFocus }: { issues: StoryIssue[]; onFocus?: (id: string) => void }) {
  if (!issues.length) return null;
  return (
    <ul className="space-y-1.5">
      {issues.map((issue, i) => {
        const error = issue.level === "error";
        const Icon = error ? CircleAlert : AlertTriangle;
        const body = (
          <>
            <Icon className={cn("mt-0.5 size-3.5 shrink-0", error ? "text-[var(--accent-gold)]" : "text-[var(--accent-brass)]")} />
            <span className="flex-1">{issue.message}</span>
            {onFocus && issue.nodeId && <Crosshair className="mt-0.5 size-3 shrink-0 opacity-0 group-hover:opacity-60" />}
          </>
        );
        const cls = cn(
          "group flex w-full items-start gap-2 rounded-sm border px-2.5 py-2 text-left text-[12px] leading-snug",
          error
            ? "border-[var(--accent-gold)]/30 bg-[var(--accent-gold-active-bg)] text-[var(--text-secondary)]"
            : "border-[var(--accent-brass)]/30 bg-[var(--accent-brass-soft)] text-[var(--text-secondary)]",
        );
        return (
          <li key={`${issue.nodeId}-${i}`}>
            {onFocus && issue.nodeId ? (
              <button type="button" className={cn(cls, "cursor-pointer hover:border-[var(--text-primary)]")} onClick={() => onFocus(issue.nodeId)}>
                {body}
              </button>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const BG_MAX_MB = 10;

function BackgroundTile({ css, name, active, onClick }: { css: string; name: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={name}
      onClick={onClick}
      className={cn(
        "relative aspect-video cursor-pointer overflow-hidden rounded-sm border-2 transition-transform hover:scale-[1.03]",
        active ? "border-[var(--accent-gold)]" : "border-transparent",
      )}
      style={{ background: css }}
    >
      <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1 py-px text-[9.5px] text-white">{name}</span>
    </button>
  );
}

/** Uploads an image as a background (same public image store as the battle-map backgrounds). */
function BackgroundUpload({ onUploaded }: { onUploaded: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <label
      className={cn(
        "grid h-12 cursor-pointer place-items-center rounded-sm border-2 border-dashed border-[var(--border-strong)] text-center text-[10.5px] leading-tight text-[var(--text-tertiary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]",
        busy && "pointer-events-none opacity-60",
      )}
      title="Tải ảnh của bạn làm cảnh nền"
    >
      <span className="flex flex-col items-center gap-0.5">
        <ImagePlus className="size-4" aria-hidden="true" />
        {busy ? "Đang tải..." : "Tải ảnh lên"}
      </span>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return void toast.error("Chỉ nhận ảnh PNG, JPG hoặc WebP.");
          if (file.size > BG_MAX_MB * 1024 * 1024) return void toast.error(`Ảnh quá lớn: tối đa ${BG_MAX_MB} MB.`);
          setBusy(true);
          try {
            onUploaded(await battleMapImageService.upload(file));
          } catch {
            toast.error("Không tải được ảnh lên. Vui lòng thử lại.");
          } finally {
            setBusy(false);
          }
        }}
      />
    </label>
  );
}

function SpeakerPicker({ value, onChange, narrator = true }: {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Offer "Người dẫn truyện" (no character). The story's main narrator is always one of the characters. */
  narrator?: boolean;
}) {
  // Only the context's own cast (never every character this browser has seen); a speaker already set on this step
  // stays listed so the step still shows who speaks.
  const cast = useStoryEditor((s) => s.cast);
  const characters = storyCharacters(value && !cast.includes(value) ? [...cast, value] : cast);
  const choices = [...(narrator ? [{ id: null, name: NARRATOR_LABEL }] : []), ...characters];
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-1.5">
        {choices.map((c) => {
          const active = value === c.id;
        const character = c.id ? characters.find((m) => m.id === c.id)! : null;
        return (
          <button
            key={c.id ?? "narrator"}
            type="button"
            onClick={() => onChange(c.id)}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-sm border px-2 py-1.5 text-left text-[12px] transition-colors",
              active
                ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-inverse)]"
                : "border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--text-primary)]",
            )}
          >
            <CharacterAvatar character={character} size={22} />
            <span className="truncate font-medium">{c.name}</span>
          </button>
        );
      })}
      </div>
      {characters.length === 0 && (
        <p className="text-[11.5px] leading-snug text-[var(--text-muted)]">
          Sự kiện lịch sử chưa có nhân vật nào. Liên kết nhân vật với sự kiện lịch sử (rồi mở lại trang này) để chọn họ kể chuyện.
        </p>
      )}
    </div>
  );
}

/**
 * The story's main narrator as portrait cards: the panel has room for the character's picture, which the small
 * chip (22px avatar) cropped away. One character fills the width; several share two columns.
 */
function NarratorPicker({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  const cast = useStoryEditor((s) => s.cast);
  const characters = storyCharacters(value && !cast.includes(value) ? [...cast, value] : cast);
  if (characters.length === 0) {
    return (
      <p className="text-[11.5px] leading-snug text-[var(--text-muted)]">
        Sự kiện lịch sử chưa có nhân vật nào. Liên kết nhân vật với sự kiện lịch sử (rồi mở lại trang này) để chọn họ kể chuyện.
      </p>
    );
  }
  const single = characters.length === 1;
  return (
    <div className={cn("grid gap-2", single ? "grid-cols-1" : "grid-cols-2")}>
      {characters.map((c) => {
        const active = value === c.id;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(c.id)}
            aria-pressed={active}
            className={cn(
              "group flex cursor-pointer flex-col overflow-hidden rounded-sm border text-left transition-colors",
              active ? "border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]" : "border-[var(--border-strong)] hover:border-[var(--text-primary)]",
            )}
          >
            <span className={cn("grid place-items-end justify-center bg-[var(--bg-deep)]", single ? "h-56" : "h-36")}>
              {c.portraitUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.portraitUrl} alt="" className="h-full w-full object-contain object-bottom" />
              ) : (
                <span className="mb-4">
                  <CharacterAvatar character={c} size={single ? 96 : 64} />
                </span>
              )}
            </span>
            <span className={cn("px-2.5 py-2", active ? "bg-[var(--text-primary)] text-[var(--text-inverse)]" : "bg-[var(--bg-elevated)]")}>
              <span className="block truncate text-[13px] font-semibold">{c.name}</span>
              {c.title && <span className={cn("block truncate text-[11.5px]", active ? "opacity-80" : "text-[var(--text-muted)]")}>{c.title}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OptionsEditor({
  items,
  onChange,
  correctId,
  onCorrect,
  min = 2,
  max = 4,
  placeholder,
}: {
  items: StoryOption[];
  onChange: (items: StoryOption[]) => void;
  correctId?: string | null;
  onCorrect?: (id: string) => void;
  min?: number;
  max?: number;
  placeholder: (i: number) => string;
}) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const update = (id: string, label: string) => onChange(items.map((o) => (o.id === id ? { ...o, label } : o)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  const add = () => {
    const o = option("");
    setFocusId(o.id);
    onChange([...items, o]);
  };

  return (
    <div className="space-y-1.5">
      {items.map((o, i) => (
        <div key={o.id} className="group flex items-center gap-1">
          {onCorrect ? (
            <button
              type="button"
              title="Đánh dấu là đáp án đúng"
              onClick={() => onCorrect(o.id)}
              className={cn(
                "grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border-2 transition-colors",
                correctId === o.id
                  ? "border-[var(--accent-teal)] bg-[var(--accent-teal)] text-white"
                  : "border-[var(--border-strong)] text-transparent hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)]",
              )}
            >
              <Check className="size-3.5" strokeWidth={3} />
            </button>
          ) : (
            <span className="grid size-7 shrink-0 place-items-center rounded-sm bg-[var(--story-choice)] text-[11px] font-bold text-white">{i + 1}</span>
          )}
          <Input
            value={o.label}
            autoFocus={focusId === o.id}
            placeholder={placeholder(i)}
            onChange={(e) => update(o.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && items.length < max) {
                e.preventDefault();
                add();
              }
            }}
            className="h-8 text-[13px]"
          />
          <div className="flex opacity-40 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <IconButton label="Lên" onClick={() => move(i, -1)} disabled={i === 0}>
              <ArrowUp className="size-3.5" />
            </IconButton>
            <IconButton label="Xuống" onClick={() => move(i, 1)} disabled={i === items.length - 1}>
              <ArrowDown className="size-3.5" />
            </IconButton>
            <IconButton label="Xóa" danger onClick={() => onChange(items.filter((x) => x.id !== o.id))} disabled={items.length <= min}>
              <X className="size-3.5" />
            </IconButton>
          </div>
        </div>
      ))}
      {items.length < max && (
        <button
          type="button"
          onClick={add}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-sm border border-dashed border-[var(--border-strong)] py-1.5 text-[12px] font-medium text-[var(--text-tertiary)] transition-colors hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
        >
          <Plus className="size-3.5" /> Thêm ({items.length}/{max})
        </button>
      )}
    </div>
  );
}

// ── Per-kind forms ────────────────────────────────────────

function NodeForm({ node }: { node: StoryFlowNode }) {
  const updateData = useStoryEditor((s) => s.updateData);
  const d = node.data;
  const set = (patch: Partial<StoryNodeData>, key?: string) => updateData(node.id, patch, key);
  const allNodes = useStoryEditor((s) => s.nodes);
  const { docImages, contextName } = useEditorContext();
  const [searchOpen, setSearchOpen] = useState(false);
  // Images already used in this story (uploaded or found), offered again on every step; document images have
  // their own group.
  const docUrls = new Set(docImages.map((i) => i.url));
  const uploaded = [
    ...new Set(allNodes.map((n) => (n.data.kind === "line" ? n.data.background : null)).filter((b): b is string => isUploadedBackground(b))),
  ].filter((url) => !docUrls.has(url));
  // Uploaded or found images, plus an old banner preset when this step still uses one.
  const current = STORY_BACKGROUNDS.find((bg) => bg.hidden && d.kind === "line" && bg.id === d.background);
  const used = [...uploaded.map(findBackground), ...(current ? [current] : [])];

  switch (d.kind) {
    case "start":
      return (
        <Field label="Ghi chú cho người soạn" hint="Không hiển thị với học sinh.">
          <Textarea value={d.note} onChange={(e) => set({ note: e.target.value }, "note")} placeholder="Ví dụ: phát khi học sinh mở sự kiện lịch sử" />
        </Field>
      );

    case "line":
      return (
        <>
          <Field label="Người nói">
            <SpeakerPicker value={d.speakerId} onChange={(speakerId) => set({ speakerId })} />
          </Field>
          <Field label="Lời thoại" count={d.text.length} max={220} hint="Mỗi bước nên là 1–2 câu ngắn để học sinh dễ theo dõi.">
            <Textarea
              value={d.text}
              autoFocus={!d.text}
              rows={5}
              onChange={(e) => set({ text: e.target.value }, "text")}
              placeholder={d.speakerId ? "Nhân vật nói gì?" : "Người dẫn truyện kể gì?"}
              className="min-h-28 text-[14px] leading-relaxed"
            />
          </Field>
          <Field label="Cảnh nền" hint="Để trống thì giữ cảnh của bước trước. Ảnh tải lên: PNG, JPG hoặc WebP, tối đa 10 MB.">
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => set({ background: null })}
                  className={cn(
                    "grid h-12 cursor-pointer place-items-center rounded-sm border-2 border-dashed text-center text-[10.5px] leading-tight text-[var(--text-tertiary)]",
                    d.background === null ? "border-[var(--accent-gold)] text-[var(--text-primary)]" : "border-[var(--border-strong)] hover:border-[var(--text-primary)]",
                  )}
                >
                  Giữ cảnh trước
                </button>
                <BackgroundUpload onUploaded={(url) => set({ background: url })} />
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  title="Tìm ảnh tự do trên Wikimedia Commons"
                  className="grid h-12 cursor-pointer place-items-center rounded-sm border-2 border-dashed text-center text-[10.5px] leading-tight border-[var(--border-strong)] text-[var(--text-tertiary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                >
                  <span className="flex flex-col items-center gap-0.5">
                    <Search className="size-4" aria-hidden="true" />
                    Tìm ảnh
                  </span>
                </button>
              </div>
              {used.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">Ảnh đã dùng trong kịch bản</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {used.map((bg) => (
                      <BackgroundTile key={bg.id} css={bg.css} name={bg.name} active={d.background === bg.id} onClick={() => set({ background: bg.id })} />
                    ))}
                  </div>
                </div>
              )}
              {docImages.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">Ảnh từ tài liệu của sự kiện lịch sử</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {docImages.map((img) => (
                      <BackgroundTile
                        key={img.url}
                        css={findBackground(img.url).css}
                        name={img.caption || img.docTitle}
                        active={d.background === img.url}
                        onClick={() => set({ background: img.url })}
                      />
                    ))}
                  </div>
                </div>
              )}
              <div>
                <p className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">Nền màu</p>
                <div className="grid grid-cols-6 gap-1.5">
                  {COLOR_BACKGROUNDS.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      title={bg.name}
                      aria-label={`Nền màu ${bg.name}`}
                      onClick={() => set({ background: bg.id })}
                      className={cn(
                        "aspect-square cursor-pointer rounded-sm border-2 transition-transform hover:scale-[1.06]",
                        d.background === bg.id ? "border-[var(--accent-gold)]" : "border-[var(--border-default)]",
                      )}
                      style={{ background: bg.css }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <BackgroundSearchDialog
              open={searchOpen}
              onOpenChange={setSearchOpen}
              defaultQuery={contextName.replace(/\s*\(.*?\)\s*/g, " ").trim()}
              onPick={(url) => set({ background: url })}
            />
          </Field>
        </>
      );

    case "choice":
      return (
        <>
          <Field label="Người hỏi">
            <SpeakerPicker value={d.speakerId} onChange={(speakerId) => set({ speakerId })} />
          </Field>
          <Field label="Câu dẫn" hint="Hiện phía trên các lựa chọn.">
            <Textarea value={d.prompt} onChange={(e) => set({ prompt: e.target.value }, "prompt")} placeholder="Ngươi muốn nghe điều gì trước?" />
          </Field>
          <Field label="Các lựa chọn" hint="Mỗi lựa chọn là một nhánh, nối nó tới bước tiếp theo trên khung vẽ. Enter để thêm nhanh.">
            <OptionsEditor items={d.options} onChange={(options) => set({ options }, "options")} placeholder={(i) => `Lựa chọn ${i + 1}`} />
          </Field>
        </>
      );

    case "quiz":
      return (
        <>
          <Field label="Người hỏi">
            <SpeakerPicker value={d.speakerId} onChange={(speakerId) => set({ speakerId })} />
          </Field>
          <Field label="Câu hỏi">
            <Textarea value={d.question} onChange={(e) => set({ question: e.target.value }, "question")} placeholder="Ví dụ: Ngô Quyền dựa vào yếu tố tự nhiên nào?" />
          </Field>
          <Field label="Đáp án" hint="Bấm vòng tròn để chọn đáp án đúng.">
            <OptionsEditor
              items={d.answers}
              correctId={d.correctId}
              onCorrect={(correctId) => set({ correctId })}
              onChange={(answers) =>
                set({ answers, correctId: answers.some((a) => a.id === d.correctId) ? d.correctId : (answers[0]?.id ?? null) }, "answers")
              }
              placeholder={(i) => `Đáp án ${String.fromCharCode(65 + i)}`}
            />
          </Field>
          <Field label="Giải thích" hint="Hiện ngay sau khi học sinh trả lời, đúng hay sai đều thấy.">
            <Textarea value={d.explanation} onChange={(e) => set({ explanation: e.target.value }, "explanation")} placeholder="Vì sao đáp án này đúng?" />
          </Field>
        </>
      );

    case "end":
      return (
        <>
          <Field label="Tiêu đề">
            <Input value={d.title} onChange={(e) => set({ title: e.target.value }, "title")} />
          </Field>
          <Field label="Tổng kết" hint="Ý chính học sinh cần nhớ sau câu chuyện.">
            <Textarea value={d.summary} onChange={(e) => set({ summary: e.target.value }, "summary")} rows={4} />
          </Field>
          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-sm border border-[var(--border-strong)] p-3">
            <span>
              <span className="block text-[13px] font-semibold">Mở trò chuyện với nhân vật</span>
              <span className="block text-[11.5px] text-[var(--text-muted)]">Màn kết thúc có nút trò chuyện với các nhân vật của sự kiện lịch sử.</span>
            </span>
            <Switch checked={d.unlockCharacters} onCheckedChange={(unlockCharacters) => set({ unlockCharacters })} />
          </label>
        </>
      );
  }
}

// ── Panels ────────────────────────────────────────────────

function StorySettings({ issues, onFocus }: { issues: StoryIssue[]; onFocus: (id: string) => void }) {
  const meta = useStoryEditor((s) => s.meta);
  const nodes = useStoryEditor((s) => s.nodes);
  const updateMeta = useStoryEditor((s) => s.updateMeta);
  if (!meta) return null;
  const stats = storyStats(nodes);
  const errors = issues.filter((i) => i.level === "error").length;

  return (
    <div className="space-y-5 p-4">
      <div className="space-y-3">
        <SectionTitle>Kịch bản</SectionTitle>
        <Field label="Tên kịch bản">
          <Input value={meta.title} onChange={(e) => updateMeta({ title: e.target.value })} />
        </Field>
        <Field label="Sự kiện lịch sử">
          <p className="rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2 text-[13px] font-medium">{meta.contextName}</p>
        </Field>
        <Field label="Nhân vật kể chính" hint="Bước mới sẽ mặc định do nhân vật này nói.">
          <NarratorPicker value={meta.narratorId} onChange={(narratorId) => updateMeta({ narratorId })} />
        </Field>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          [String(stats.lines), "lời thoại"],
          [String(stats.interactions), "tương tác"],
          stats.seconds < 60 ? [`${stats.seconds}s`, "ước tính"] : [`${Math.round(stats.seconds / 60)}`, "phút ước tính"],
        ].map(([value, label]) => (
          <div key={label} className="rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 py-2.5 text-center">
            <p className="font-display text-[20px] font-bold leading-none">{value}</p>
            <p className="mt-1 text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
          </div>
        ))}
      </div>

      {/* The pass / fail state lives in the toolbar ("N lỗi" or a green "Sẵn sàng xuất bản"); here only the
          details it points to, when there is something to fix or note. */}
      {issues.length > 0 && (
        <div className="space-y-2">
          <SectionTitle>{errors ? `Cần sửa · ${errors} lỗi` : "Lưu ý"}{errors && issues.length > errors ? ` · ${issues.length - errors} lưu ý` : ""}</SectionTitle>
          <IssueList issues={issues} onFocus={onFocus} />
        </div>
      )}
    </div>
  );
}

export function NodeInspector({
  selected,
  issues,
  issuesByNode,
  onFocus,
  onPreview,
}: {
  selected: StoryFlowNode[];
  issues: StoryIssue[];
  issuesByNode: Map<string, StoryIssue[]>;
  onFocus: (id: string) => void;
  onPreview: (fromId?: string) => void;
}) {
  const duplicate = useStoryEditor((s) => s.duplicate);
  const remove = useStoryEditor((s) => s.remove);

  let body: ReactNode;
  let header: ReactNode;

  if (selected.length === 0) {
    // No "Thiết lập chung" bar: the panel opens straight on the story's settings, leaving room for the narrator.
    header = null;
    body = <StorySettings issues={issues} onFocus={onFocus} />;
  } else if (selected.length > 1) {
    const ids = selected.map((n) => n.id);
    header = <SectionTitle>Đã chọn {selected.length} bước</SectionTitle>;
    body = (
      <div className="space-y-2 p-4">
        <p className="text-[12.5px] text-[var(--text-tertiary)]">Kéo để di chuyển cả nhóm, hoặc:</p>
        <button type="button" onClick={() => duplicate(ids)} className="flex w-full cursor-pointer items-center gap-2 rounded-sm border border-[var(--border-strong)] px-3 py-2 text-[13px] hover:border-[var(--text-primary)]">
          <Copy className="size-4" /> Nhân bản
        </button>
        <button type="button" onClick={() => remove(ids)} className="flex w-full cursor-pointer items-center gap-2 rounded-sm border border-[var(--border-strong)] px-3 py-2 text-[13px] text-[var(--accent-gold)] hover:border-[var(--accent-gold)]">
          <Trash2 className="size-4" /> Xóa các bước đã chọn
        </button>
      </div>
    );
  } else {
    const node = selected[0];
    const meta = KIND_META[node.data.kind];
    const Icon = meta.icon;
    const isStart = node.data.kind === "start";
    header = (
      <>
        <span className="grid size-6 place-items-center rounded-sm text-white" style={{ background: meta.color }}>
          <Icon className="size-3.5" />
        </span>
        <span className="text-[13px] font-bold">{meta.label}</span>
        <div className="ml-auto flex">
          <IconButton label="Xem thử từ bước này" onClick={() => onPreview(isStart ? undefined : node.id)}>
            <Play className="size-4" />
          </IconButton>
          {!isStart && (
            <>
              <IconButton label="Nhân bản (Ctrl D)" onClick={() => duplicate([node.id])}>
                <Copy className="size-4" />
              </IconButton>
              <IconButton label="Xóa (Delete)" danger onClick={() => remove([node.id])}>
                <Trash2 className="size-4" />
              </IconButton>
            </>
          )}
        </div>
      </>
    );
    body = (
      <div key={node.id} className="space-y-4 p-4">
        <IssueList issues={issuesByNode.get(node.id) ?? []} />
        <NodeForm node={node} />
      </div>
    );
  }

  return (
    <aside className="flex w-[340px] shrink-0 flex-col border-l border-[var(--border-strong)] bg-[var(--bg-surface)] max-md:hidden">
      {header && <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--border-default)] px-4">{header}</div>}
      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
    </aside>
  );
}
