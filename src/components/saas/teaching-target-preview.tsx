"use client";

import Link from "next/link";
import * as React from "react";
import { BookOpenText, Check, ExternalLink, FileText, Loader2, Map as MapIcon, Play } from "lucide-react";

import { AccountDrawer } from "@/components/saas/accounts-form";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import { useLocalDocuments, useTeacherLocalContent } from "@/features/saas/hooks-local-content";
import { useCharacter, useCharactersByContext } from "@/features/characters/hooks";
import { BattlePreview } from "@/components/historical-map/BattlePreview";
import { isBattleMap, type BattleMap } from "@/components/historical-map/battle-map.types";
import { ContextStoryIntro } from "@/components/story/player/context-story-intro";
import { storyStats } from "@/features/story/graph-utils";
import { isStoryScript } from "@/features/story/story-script";
import type { StoryScript } from "@/features/story/types";
import { getYouTubeEmbedUrl } from "@/lib/utils/video-url";
import { ROUTES } from "@/constants/routes";
import { useCharacterDocuments, useHistoricalDocuments } from "@/features/documents/hooks";
import { useEventDetail } from "@/features/events/hooks";
import { QUESTION_TYPE_LABELS } from "@/features/quiz/question-data";
import type { LocalItem } from "@/services/local-content.service";
import type { LocalQuiz } from "@/services/local-quiz.service";
import type { QuizSet } from "@/services/quiz.service";

/**
 * Drawer "Xem chi tiet" o buoc chon noi dung khi giao bai: doc mo ta, tu lieu dinh kem,
 * cau hoi (bo de cua truong) truoc khi chon, thay vi chi nhin ten.
 */

/**
 * What the assignment will give the students, so the preview leads with it: the story for a Visual Novel
 * assignment, the battle map for a map one, the intro video for a reading one (not just the event's card).
 */
export type PreviewFocus = "story" | "map" | "context";

export type TargetPreview =
  | { kind: "local"; item: LocalItem; focus?: PreviewFocus }
  | { kind: "event"; id: string; focus?: PreviewFocus }
  | { kind: "character"; id: string }
  /** `editHref`: only on the teacher's own quizzes. */
  | { kind: "localQuiz"; quiz: LocalQuiz; editHref?: string }
  | { kind: "quiz"; quiz: QuizSet };

export interface PreviewTarget {
  id: string;
  title: string;
  meta?: string;
  preview?: TargetPreview;
}

const SCOPE_LABELS = { CLASS_ONLY: "Riêng lớp", SCHOOL_WIDE: "Toàn trường" } as const;

export const yearText = (year?: number | null, bc?: boolean | null) =>
  year ? `${Math.abs(year)}${bc || year < 0 ? " TCN" : ""}` : null;

const lifeText = (born?: string | null, death?: string | null) => (born || death ? `${born ?? "?"} – ${death ?? "?"}` : null);

export function TargetPreviewDrawer({
  target,
  onClose,
  selected,
  onSelect,
}: {
  target: PreviewTarget | null;
  onClose: () => void;
  selected: boolean;
  onSelect?: () => void;
}) {
  return (
    <AccountDrawer
      open={Boolean(target)}
      onOpenChange={(open) => !open && onClose()}
      title={target?.title ?? ""}
      description={target?.meta}
      wide
      footer={
        <>
          <button type="button" className="btn-line" onClick={onClose}>
            Đóng
          </button>
          {onSelect && (
            <button
              type="button"
              className="btn-crimson"
              disabled={selected}
              onClick={() => {
                onSelect();
                onClose();
              }}
            >
              <Check className="h-4 w-4" aria-hidden="true" /> {selected ? "Đang chọn" : "Chọn nội dung này"}
            </button>
          )}
        </>
      }
    >
      {target?.preview && <PreviewBody preview={target.preview} />}
    </AccountDrawer>
  );
}

function PreviewBody({ preview }: { preview: TargetPreview }) {
  switch (preview.kind) {
    case "local":
      return <LocalItemPreview item={preview.item} focus={preview.focus} />;
    case "event":
      return <EventPreview id={preview.id} focus={preview.focus} />;
    case "character":
      return <CharacterPreview id={preview.id} />;
    case "localQuiz":
      return <LocalQuizPreview quiz={preview.quiz} editHref={preview.editHref} />;
    case "quiz":
      return <LibraryQuizPreview quiz={preview.quiz} />;
  }
}

/* ───────────────────────── Building blocks ───────────────────────── */

function Loading() {
  return (
    <p className="flex items-center gap-2 text-sm text-content-muted">
      <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-gold)]" aria-hidden="true" /> Đang tải...
    </p>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-content-subtle">{title}</h3>
      {children}
    </section>
  );
}

function Facts({ items }: { items: [string, string | null | undefined][] }) {
  const shown = items.filter((i): i is [string, string] => Boolean(i[1]));
  if (shown.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
      {shown.map(([label, value]) => (
        <React.Fragment key={label}>
          <dt className="text-content-muted">{label}</dt>
          <dd className="font-semibold text-content-heading">{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function Cover({ src, alt }: { src?: string | null; alt: string }) {
  if (!src) return null;
  // Ảnh chân dung/poster có tỉ lệ bất kỳ: hiển thị trọn ảnh (object-contain) trên nền mờ của chính ảnh,
  // tránh object-cover cắt mất đầu/chữ.
  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-sm border border-[var(--border-default)] bg-[var(--surface-muted,#1f1a17)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img referrerPolicy="no-referrer" src={src} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-50 blur-xl" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img referrerPolicy="no-referrer" src={src} alt={alt} className="relative size-full object-contain" />
    </div>
  );
}

function Prose({ text, empty = "Chưa có mô tả." }: { text?: string | null; empty?: string }) {
  if (!text?.trim()) return <p className="text-sm text-content-muted">{empty}</p>;
  return <p className="whitespace-pre-line text-sm leading-relaxed text-content-text">{text}</p>;
}

interface DocRow {
  id: string;
  title: string;
  content: string;
  type: string;
  url?: string | null;
}

/** Tu lieu dinh kem (nguon AI dung khi tro chuyen). Bam de mo noi dung. */
function Documents({ docs, loading, error }: { docs: DocRow[]; loading: boolean; error: unknown }) {
  return (
    <Section title={`Tư liệu đính kèm${docs.length ? ` (${docs.length})` : ""}`}>
      {loading ? (
        <Loading />
      ) : error ? (
        <p className="text-sm text-content-muted">{apiErrorMessage(error, "Không tải được tư liệu.")}</p>
      ) : docs.length === 0 ? (
        <p className="text-sm text-content-muted">Chưa có tư liệu nào.</p>
      ) : (
        <ul className="divide-y divide-[var(--border-default)] rounded-sm border border-[var(--border-strong)]">
          {docs.map((d) => (
            <li key={d.id}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm hover:bg-[var(--status-neutral-bg)]">
                  <FileText className="h-4 w-4 shrink-0 text-content-subtle" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-semibold text-content-heading">{d.title}</span>
                  <span className="shrink-0 text-[13px] text-content-subtle">{d.type}</span>
                </summary>
                <div className="space-y-2 border-t border-[var(--border-default)] bg-[var(--bg-main)] px-3 py-3">
                  {d.url && /^https?:\/\//.test(d.url) && (
                    <a href={d.url} target="_blank" rel="noreferrer" className="archive-link">
                      Mở nguồn <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                  <p className="max-h-72 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-content-text">
                    {d.content || "Tư liệu không có nội dung văn bản."}
                  </p>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* ───────────────────────── Per kind ───────────────────────── */

/** Boi canh / nhan vat cua truong (Kho tu lieu). */
function LocalItemPreview({ item, focus }: { item: LocalItem; focus?: PreviewFocus }) {
  const docs = useLocalDocuments(item.type, item.id);
  const isContext = item.type === "CONTEXT";
  const local = useTeacherLocalContent(isContext && focus === "story");
  const cast = local.characters
    .filter((c) => c.contextIds?.includes(item.id))
    .map((c) => ({ id: c.id, name: c.name, title: c.title, imageUrl: c.imageUrl }));
  return (
    <>
      {isContext && focus && (
        <FocusBlock focus={focus} title={item.name} script={item.storyScript} battleMap={item.battleMap} videoUrl={item.videoUrl} cast={cast} />
      )}
      {!(isContext && focus && focus !== "context") && <Cover src={item.imageUrl} alt={item.name} />}
      <Facts
        items={
          isContext
            ? [
                ["Năm", yearText(item.year, item.isBC)],
                ["Giai đoạn", item.startYear || item.endYear ? lifeText(yearText(item.startYear, item.isBC), yearText(item.endYear, item.isBC)) : null],
                ["Địa điểm", item.location],
                ["Người soạn", item.createdBy?.fullName || item.createdBy?.userName],
                ["Phạm vi", SCOPE_LABELS[item.contentScope]],
              ]
            : [
                ["Danh hiệu", item.title],
                ["Năm sinh – mất", lifeText(yearText(item.bornYear, item.isBornBc), yearText(item.deathYear, item.isDeathBc))],
                ["Người soạn", item.createdBy?.fullName || item.createdBy?.userName],
                ["Phạm vi", SCOPE_LABELS[item.contentScope]],
              ]
        }
      />
      <Section title={isContext ? "Mô tả sự kiện lịch sử" : "Tiểu sử"}>
        <Prose text={item.description} />
      </Section>
      {!isContext && item.personality && (
        <Section title="Tính cách">
          <Prose text={item.personality} />
        </Section>
      )}
      <Documents
        loading={docs.isLoading}
        error={docs.isError ? docs.error : null}
        docs={(docs.data ?? []).map((d) => ({ id: d.docId, title: d.title, content: d.content, type: d.type, url: d.fileUrl }))}
      />
    </>
  );
}

/** Boi canh HistoryTalk (GET /historical-contexts/{id}). */
function EventPreview({ id, focus }: { id: string; focus?: PreviewFocus }) {
  const q = useEventDetail(id);
  const docs = useHistoricalDocuments(id);
  const chars = useCharactersByContext(focus === "story" ? id : undefined);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <p className="text-sm text-[var(--accent-danger)]">{apiErrorMessage(q.error, "Không tải được sự kiện lịch sử.")}</p>;
  const e = q.data;
  const cast = (chars.data ?? []).map((c) => ({ id: c.id, name: c.name, title: c.title, imageUrl: c.imageUrl ?? c.avatarUrl }));
  return (
    <>
      {focus && <FocusBlock focus={focus} title={e.title} script={e.storyScript} battleMap={e.battleMap} videoUrl={e.videoUrl} cast={cast} />}
      {!(focus && focus !== "context") && <Cover src={e.imageUrl} alt={e.title} />}
      <Facts
        items={[
          ["Năm", e.yearLabel ?? yearText(e.year, e.beforeTCN)],
          ["Giai đoạn", e.startYear || e.endYear ? lifeText(yearText(e.startYear, e.beforeTCN), yearText(e.endYear, e.beforeTCN)) : null],
          ["Thời kỳ", e.period],
          ["Địa điểm", e.location],
        ]}
      />
      <Section title="Mô tả sự kiện lịch sử">
        <Prose text={e.summary} />
      </Section>
      <Documents
        loading={docs.isLoading}
        error={docs.isError ? docs.error : null}
        docs={(docs.data ?? []).map((d, i) => ({ id: d.documentId ?? d.id ?? String(i), title: d.title, content: d.content, type: d.type }))}
      />
    </>
  );
}

type Cast = { id: string; name: string; title?: string | null; imageUrl?: string | null };

/** The part of the event the assignment is about, shown first and playable from the drawer. */
function FocusBlock({
  focus,
  title,
  script: rawScript,
  battleMap: rawMap,
  videoUrl,
  cast,
}: {
  focus: PreviewFocus;
  title: string;
  script: unknown;
  battleMap: unknown;
  videoUrl?: string | null;
  cast: Cast[];
}) {
  const [playing, setPlaying] = React.useState(false);
  const script: StoryScript | null = isStoryScript(rawScript) ? rawScript : null;
  const map: BattleMap | null = isBattleMap(rawMap) ? rawMap : null;

  if (focus === "story") {
    if (!script) return <p className="text-sm text-content-muted">Sự kiện này chưa có kịch bản kể chuyện.</p>;
    const stats = storyStats(script.nodes);
    const choices = script.nodes.filter((n) => n.data.kind === "choice").length;
    const quizzes = script.nodes.filter((n) => n.data.kind === "quiz").length;
    return (
      <Section title="Kịch bản kể chuyện học sinh sẽ đọc">
        <div className="space-y-3 rounded-sm border border-[var(--border-strong)] p-3">
          <p className="flex items-center gap-2 font-semibold text-content-heading">
            <BookOpenText className="h-4 w-4 shrink-0 text-content-subtle" aria-hidden="true" /> {script.title || "Kịch bản chưa đặt tên"}
          </p>
          <p className="text-sm text-content-muted">
            {stats.lines} lời thoại · {choices} lựa chọn · {quizzes} câu hỏi · khoảng {Math.max(1, Math.round(stats.seconds / 60))} phút
          </p>
          <button type="button" className="btn-crimson" onClick={() => setPlaying(true)}>
            <Play className="h-4 w-4" aria-hidden="true" /> Xem thử kịch bản
          </button>
        </div>
        {playing && (
          // Inside the drawer: a modal drawer makes everything outside it inert.
          <div className="fixed inset-0 z-[90] bg-black text-[#F5F2EA]" role="dialog" aria-modal="true" aria-label={script.title}>
            <ContextStoryIntro script={script} contextTitle={title} characters={cast} onFinish={() => setPlaying(false)} onOpenChat={(id) => window.open(ROUTES.CHAT(id), "_blank", "noopener")} autoStart />
            <button type="button" className="btn-line absolute right-4 top-4 z-[95] bg-white/90" onClick={() => setPlaying(false)}>
              Đóng xem thử
            </button>
          </div>
        )}
      </Section>
    );
  }

  if (focus === "map") {
    if (!map) return <p className="text-sm text-content-muted">Sự kiện này chưa có lược đồ trận đánh.</p>;
    const phases = map.phases ?? [];
    return (
      <Section title="Lược đồ trận đánh học sinh sẽ vẽ lại">
        <div className="space-y-3 rounded-sm border border-[var(--border-strong)] p-3">
          {map.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img referrerPolicy="no-referrer" src={map.imageUrl} alt={`Ảnh nền lược đồ ${title}`} className="max-h-56 w-full rounded-sm object-contain" />
          )}
          <p className="flex items-center gap-2 text-sm text-content-muted">
            <MapIcon className="h-4 w-4 shrink-0" aria-hidden="true" /> {map.factions.length} phe · {map.symbols.length} ký hiệu · {phases.length} giai đoạn
          </p>
          {phases.length > 0 && (
            <ol className="list-decimal space-y-0.5 pl-5 text-sm text-content-text">
              {phases.map((ph) => (
                <li key={ph.id}>{ph.title || "Chưa đặt tên"}</li>
              ))}
            </ol>
          )}
          <button type="button" className="btn-crimson" onClick={() => setPlaying(true)}>
            <Play className="h-4 w-4" aria-hidden="true" /> Xem thử lược đồ
          </button>
        </div>
        {playing && <BattlePreview value={map} title={title} legacyNarration="" onClose={() => setPlaying(false)} />}
      </Section>
    );
  }

  // Reading an event: its intro video, when there is one, plays right here.
  if (!videoUrl) return null;
  const embed = getYouTubeEmbedUrl(videoUrl);
  return (
    <Section title="Video giới thiệu">
      {embed ? (
        <iframe
          className="aspect-video w-full rounded-sm border border-[var(--border-default)]"
          src={embed}
          title={`${title} video`}
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        />
      ) : (
        <video src={videoUrl} controls className="aspect-video w-full rounded-sm border border-[var(--border-default)] bg-black" />
      )}
    </Section>
  );
}

/** Nhan vat HistoryTalk (GET /characters/{id}). */
function CharacterPreview({ id }: { id: string }) {
  const q = useCharacter(id);
  const docs = useCharacterDocuments(id);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <p className="text-sm text-[var(--accent-danger)]">{apiErrorMessage(q.error, "Không tải được nhân vật.")}</p>;
  const c = q.data;
  return (
    <>
      <Cover src={c.imageUrl ?? c.avatarUrl} alt={c.name} />
      <Facts
        items={[
          ["Danh hiệu", c.title],
          ["Năm sinh – mất", lifeText(yearText(c.bornYear, c.isBornBc), yearText(c.deathYear, c.isDeathBc))],
          ["Sự kiện lịch sử", c.contexts?.map((x) => x.name).join(", ")],
        ]}
      />
      <Section title="Tiểu sử">
        <Prose text={c.background || c.description} />
      </Section>
      {c.personality && (
        <Section title="Tính cách">
          <Prose text={c.personality} />
        </Section>
      )}
      <Documents
        loading={docs.isLoading}
        error={docs.isError ? docs.error : null}
        docs={(docs.data ?? []).map((d, i) => ({ id: d.documentId ?? d.id ?? String(i), title: d.title, content: d.content, type: d.type }))}
      />
    </>
  );
}

/** Bo de cua truong: giao vien xem duoc tung cau hoi. */
function LocalQuizPreview({ quiz, editHref }: { quiz: LocalQuiz; editHref?: string }) {
  return (
    <>
      {editHref && (
        <Link href={editHref} className="archive-link text-sm">
          Sửa hoặc xóa bộ đề này
        </Link>
      )}
      <Facts
        items={[
          ["Số câu", `${quiz.questions.length} câu`],
          ["Sự kiện lịch sử", quiz.contextTitle],
          ["Người soạn", typeof quiz.createdBy === "string" ? quiz.createdBy : quiz.createdBy?.userName],
        ]}
      />
      <Section title="Câu hỏi">
        {quiz.questions.length === 0 ? (
          <p className="text-sm text-content-muted">Bộ đề chưa có câu hỏi.</p>
        ) : (
          <ol className="space-y-2">
            {quiz.questions.map((qn, i) => (
              <li key={qn.questionId} className="rounded-sm border border-[var(--border-default)] px-3 py-2.5 text-sm">
                <p className="text-[13px] text-content-subtle">
                  Câu {i + 1} · {QUESTION_TYPE_LABELS[qn.questionType]}
                </p>
                <p className="mt-1 whitespace-pre-line text-content-heading">{qn.content}</p>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  );
}

/** Bo de HistoryTalk: BE khong tra cau hoi o danh sach, chi co thong tin chung. */
function LibraryQuizPreview({ quiz }: { quiz: QuizSet }) {
  return (
    <>
      <Facts
        items={[
          ["Sự kiện lịch sử", quiz.contextTitle],
          ["Lớp", quiz.grade ? `Lớp ${quiz.grade}` : null],
          ["Bài", quiz.chapterTitle ? `${quiz.chapterNumber ? `Bài ${quiz.chapterNumber}: ` : ""}${quiz.chapterTitle}` : null],
          ["Thời gian", quiz.durationSeconds ? `${Math.round(quiz.durationSeconds / 60)} phút` : null],
          ["Lượt làm", quiz.playCount ? quiz.playCount.toLocaleString("vi-VN") : null],
        ]}
      />
      <p className="text-sm text-content-muted">Bộ đề do HistoryTalk biên soạn. Câu hỏi hiển thị khi học sinh bắt đầu làm bài.</p>
    </>
  );
}
