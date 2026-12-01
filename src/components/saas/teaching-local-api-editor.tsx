"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import { ArrowLeft, Box, Check, CircleAlert, FileText, Globe, ImageIcon, Loader2, Lock, MessagesSquare, Pencil, Plus, Save, Send, Trash2, Upload, UserRound } from "lucide-react";
import { LocalTestChat } from "@/components/saas/local-test-chat";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { StoryCascadeNotice, useStoryCascadeGuard, useStoryUsages } from "@/components/saas/story-cascade-warning";
import { StaffFormInput, StaffFormSelect, StaffFormTextarea } from "@/components/staff/staff-form";
import { CharacterVoiceFields } from "@/components/staff/character-voice-fields";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StaffFormSection } from "@/components/staff/staff-form-section";
import { NewDocumentPanel } from "@/components/staff/new-document-panel";
import { documentService } from "@/services/document.service";
import { StaffPublishToggle } from "@/components/staff/staff-publish-toggle";
import { PortraitSettingsEditor } from "@/components/staff/portrait-settings-editor";
import { useInitialSection, useScrollSections } from "@/components/staff/use-scroll-sections";
import { Field, IconAction, Panel, SectionHeading, formatDate } from "@/components/saas/saas-ui";
import { LocalItemPreview, LocalReviewBadge, ReviewNote, reviewState } from "@/components/saas/local-content-ui";
import { LinkedContextsPanel, LocalStoryPanel } from "@/components/saas/local-content-extras";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage, useMyApiClassrooms } from "@/features/saas/hooks-api";
import {
  useLocalContentMutations,
  useLocalDocumentMutations,
  useLocalDocuments,
  useTeacherLocalContent,
} from "@/features/saas/hooks-local-content";
import { LOCAL_ERA_OPTIONS, LOCAL_KIND_LABELS } from "@/features/saas/hooks-teaching";
import { validateCharacterDraft, validateContextDraft } from "@/lib/utils/content-validation";
import { isValidUrl } from "@/lib/utils/url";
import { getYouTubeEmbedUrl } from "@/lib/utils/video-url";
import {
  localContentService,
  type LocalCharacterPayload,
  type LocalContextPayload,
  type LocalDocumentType,
  type LocalEra,
  type LocalItem,
  type LocalKind,
  type LocalScope,
} from "@/services/local-content.service";
import { useAuthStore } from "@/store/auth.store";

// The uploaded model itself in the "Mô hình 3D" card (three.js, so loaded only when there is one).
const ModelViewer = dynamic(() => import("@/components/chat/FBXCharacterViewer").then((m) => m.FBXCharacterViewer), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-xs text-content-muted">
      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải mô hình 3D...
    </div>
  ),
});
import { LocalContextStory } from "@/components/saas/local-context-story";

/*
 * Teacher-authored contexts / characters (Sprint 6 API). Same content as the Content Admin's contexts and
 * characters — only the author differs — so the form follows the staff form: same tabs, fields and validation.
 * Media: image and video upload to the school storage (or a pasted URL); 3D models once the character is saved.
 */

/* ───────────────────────── Form state ───────────────────────── */

const NONE = "__none__";

interface CtxForm {
  name: string;
  era: LocalEra | "";
  year: string;
  isBC: boolean;
  location: string;
  description: string;
  imageUrl: string;
  videoUrl: string;
  latitude: string;
  longitude: string;
}
interface ChrForm {
  name: string;
  title: string;
  bornDay: string;
  bornMonth: string;
  bornYear: string;
  isBornBc: boolean;
  deathDay: string;
  deathMonth: string;
  deathYear: string;
  isDeathBc: boolean;
  background: string;
  personality: string;
  /** "" = default voice. */
  voiceId: string;
  /** "" = default "ta". */
  selfPronoun: string;
  /** "" = default "ngươi". */
  addressPronoun: string;
  imageUrl: string;
  modelUrl: string;
  contextId: string;
}
interface FormState {
  scope: LocalScope;
  /** Classrooms the item is assigned to. */
  classIds: string[];
  ctx: CtxForm;
  chr: ChrForm;
}

const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const optStr = (v: string) => v.trim() || undefined;
const optInt = (v: string) => (v.trim() === "" ? undefined : Number(v));
const optFloat = (v: string) => (v.trim() === "" ? undefined : Number(v));
const isCoord = (v: string, max: number) => v.trim() === "" || (Number.isFinite(Number(v)) && Math.abs(Number(v)) <= max);

function initialForm(item: LocalItem | undefined): FormState {
  const ctx: CtxForm = {
    name: "", era: "", year: "", isBC: false, location: "", description: "", imageUrl: "", videoUrl: "", latitude: "", longitude: "",
  };
  const chr: ChrForm = {
    name: "", title: "", bornDay: "", bornMonth: "", bornYear: "", isBornBc: false, deathDay: "", deathMonth: "", deathYear: "",
    isDeathBc: false, background: "", personality: "", voiceId: "", selfPronoun: "", addressPronoun: "",
    imageUrl: "", modelUrl: "", contextId: NONE,
  };
  if (item?.type === "CONTEXT")
    Object.assign(ctx, {
      name: item.name, era: item.era ?? "", year: str(item.year ?? item.startYear ?? item.endYear), isBC: !!item.isBC,
      location: item.location ?? "", description: item.description ?? "", imageUrl: item.imageUrl ?? "", videoUrl: item.videoUrl ?? "",
      latitude: str(item.latitude), longitude: str(item.longitude),
    });
  if (item?.type === "CHARACTER")
    Object.assign(chr, {
      name: item.name, title: item.title ?? "",
      bornDay: str(item.bornDay), bornMonth: str(item.bornMonth), bornYear: str(item.bornYear), isBornBc: !!item.isBornBc,
      deathDay: str(item.deathDay), deathMonth: str(item.deathMonth), deathYear: str(item.deathYear), isDeathBc: !!item.isDeathBc,
      background: item.description ?? "", personality: item.personality ?? "",
      voiceId: item.voiceId ?? "", selfPronoun: item.selfPronoun ?? "", addressPronoun: item.addressPronoun ?? "",
      imageUrl: item.imageUrl ?? "", modelUrl: item.modelUrl ?? "", contextId: item.contextIds?.[0] ?? NONE,
    });
  return { scope: item?.contentScope ?? "CLASS_ONLY", classIds: item?.classIds ?? [], ctx, chr };
}

type Errors = Record<string, string | undefined>;

/** Content Admin's validation, plus the length limits of the teacher API. */
function validate(kind: LocalKind, f: FormState): Errors {
  const audience: Errors = f.scope === "CLASS_ONLY" && f.classIds.length === 0 ? { classes: "Chọn ít nhất một lớp được xem nội dung này." } : {};
  return { ...audience, ...validateContent(kind, f) };
}

function validateContent(kind: LocalKind, f: FormState): Errors {
  if (kind === "CONTEXT") {
    const c = f.ctx;
    const e: Errors = { ...validateContextDraft(c) };
    const n = c.name.trim().length;
    if (!e.name && (n < 3 || n > 100)) e.name = "Tên sự kiện lịch sử từ 3 đến 100 ký tự.";
    const d = c.description.trim().length;
    if (!e.description && (d < 10 || d > 5000)) e.description = "Mô tả từ 10 đến 5000 ký tự.";
    if (!isCoord(c.latitude, 90) || !isCoord(c.longitude, 180)) e.coords = "Vĩ độ từ -90 đến 90, kinh độ từ -180 đến 180.";
    else if (!c.latitude.trim() !== !c.longitude.trim()) e.coords = "Nhập cả vĩ độ và kinh độ.";
    return e;
  }
  const c = f.chr;
  const e: Errors = { ...validateCharacterDraft({ ...c, image: c.imageUrl }) };
  const n = c.name.trim().length;
  if (!e.name && (n < 2 || n > 100)) e.name = "Tên nhân vật từ 2 đến 100 ký tự.";
  if (!e.title && c.title.trim().length > 150) e.title = "Chức vị tối đa 150 ký tự.";
  return e;
}

/** Which tab holds each field, so the tab with an error gets a dot. */
const FIELD_TAB: Record<string, Tab> = {
  name: "basic", era: "basic", year: "basic", location: "basic", description: "basic", coords: "basic",
  title: "basic", bornDay: "basic", bornMonth: "basic", bornYear: "basic", deathDay: "basic", deathMonth: "basic", deathYear: "basic",
  imageUrl: "media", videoUrl: "media", image: "media", modelUrl: "media",
  background: "content", personality: "content", selfPronoun: "content", addressPronoun: "content",
  classes: "classes",
};

function contextPayload(f: FormState, isPublished?: boolean): LocalContextPayload {
  const c = f.ctx;
  const year = optInt(c.year);
  return {
    name: c.name.trim(),
    description: c.description.trim(),
    era: c.era || undefined,
    year,
    startYear: year,
    endYear: year,
    isBC: c.isBC,
    location: optStr(c.location),
    imageUrl: optStr(c.imageUrl),
    videoUrl: optStr(c.videoUrl),
    latitude: optFloat(c.latitude),
    longitude: optFloat(c.longitude),
    contentScope: f.scope,
    classIds: f.classIds,
    isPublished,
  };
}

function characterPayload(f: FormState, item?: LocalItem, isPublished?: boolean): LocalCharacterPayload {
  const c = f.chr;
  const linked = c.contextId === NONE ? [] : [c.contextId];
  // Only send links when the choice changed, so extra links stored by the API are kept.
  const linksChanged = !item || (item.contextIds?.[0] ?? NONE) !== c.contextId;
  const born = optInt(c.bornYear);
  const death = optInt(c.deathYear);
  return {
    name: c.name.trim(),
    title: optStr(c.title),
    background: c.background.trim(),
    personality: optStr(c.personality),
    // On edit "" puts the voice and pronouns back to the defaults; on create blanks are left out.
    ...(item
      ? { voiceId: c.voiceId, selfPronoun: c.selfPronoun.trim(), addressPronoun: c.addressPronoun.trim() }
      : { voiceId: optStr(c.voiceId), selfPronoun: optStr(c.selfPronoun), addressPronoun: optStr(c.addressPronoun) }),
    imageUrl: optStr(c.imageUrl),
    modelUrl: optStr(c.modelUrl),
    // The API skips null fields, so a blank date on edit keeps what is stored.
    ...(born != null ? { bornYear: born, bornMonth: optInt(c.bornMonth), bornDay: optInt(c.bornDay), isBornBc: c.isBornBc } : {}),
    ...(death != null ? { deathYear: death, deathMonth: optInt(c.deathMonth), deathDay: optInt(c.deathDay), isDeathBc: c.isDeathBc } : {}),
    ...(linksChanged && (item || linked.length) ? { contextIds: linked } : {}),
    contentScope: f.scope,
    classIds: f.classIds,
    isPublished,
  };
}


type Tab = "basic" | "media" | "classes" | "content" | "rag" | "context" | "battle" | "map" | "story";

const TAB_LABEL: Record<Tab, string> = {
  basic: "Cơ bản",
  media: "Media",
  classes: "Người xem",
  content: "Nội dung",
  rag: "Tài liệu",
  context: "Sự kiện lịch sử",
  battle: "Lược đồ trận đánh",
  story: "Kịch bản kể chuyện",
  map: "Bản đồ",
};

/* ───────────────────────── Editor ───────────────────────── */

/** Create / edit a context or character. The teacher publishes it themself; the School Admin only oversees (may hide it). */
export function LocalApiEditor({ kind, item }: { kind: LocalKind; item?: LocalItem }) {
  const router = useRouter();
  const myUid = useAuthStore((s) => s.user?.uid);
  const mutations = useLocalContentMutations();
  const { contexts } = useTeacherLocalContent(kind === "CHARACTER");
  const { classes } = useMyApiClassrooms("TEACHER");

  const [form, setForm] = React.useState<FormState>(() => initialForm(item));
  /** Create mode: starts hidden (draft) like the Content Admin; the toggle publishes on create. */
  const [publishOnCreate, setPublishOnCreate] = React.useState(false);
  /** Create mode: a 3D model picked before the character exists, uploaded right after "Tạo". */
  const [pendingModel, setPendingModel] = React.useState<File | null>(null);
  /**
   * The test chat docked on the right (open by default on wide screens), like the Content Admin's create / edit
   * screen. Before the character exists it shows a placeholder, so creating and editing share one layout.
   */
  const canTestChat = kind === "CHARACTER";
  const [chatOpen, setChatOpen] = React.useState<boolean | null>(null);
  const [wide, setWide] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const showChat = canTestChat && (chatOpen ?? wide);
  /** Wide screen with the chat open: the Content Admin's split layout (form column + chat). */
  const docked = showChat && wide;
  /** Create mode: documents to upload right after the item is created. */
  const [pendingDoc, setPendingDoc] = React.useState<PendingDoc | null>(null);
  const [showErrors, setShowErrors] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  // A character used in a published story: hiding / deleting / narrowing it moves the story back to draft.
  const cascade = useStoryCascadeGuard();
  const deleteUsages = useStoryUsages(item && kind === "CHARACTER" ? [item.id] : [], "teacher", deleteOpen);
  const [tab, setTab] = React.useState<Tab>("basic");
  const topRef = React.useRef<HTMLDivElement>(null);
  const stickyRef = React.useRef<HTMLDivElement>(null);

  const isMine = !item || item.createdBy?.uid === myUid;
  const readOnly = !isMine;
  const errors = showErrors ? validate(kind, form) : {};
  const err = (k: string) => errors[k] ?? null;
  const tabHasError = (t: Tab) => Object.entries(errors).some(([k, v]) => v && FIELD_TAB[k] === t);
  const saving = mutations.createContext.isPending || mutations.updateContext.isPending
    || mutations.createCharacter.isPending || mutations.updateCharacter.isPending;
  const state = item ? reviewState(item) : null;
  const published = state === "PUBLISHED";
  const busy = saving || mutations.setStatus.isPending;

  // Required parts first (documents are what the AI answers from), optional extras (map pin, battle map, story) last.
  const tabs: Tab[] = kind === "CONTEXT"
    ? ["basic", "media", "rag", "classes", ...(item ? (["story"] as Tab[]) : [])]
    : ["basic", "media", "content", "rag", "context", "classes"];

  // One long form: the tab bar scrolls to a section and follows the section in view (shared with the Content Admin).
  const { goTo } = useScrollSections(tabs, topRef, tab, setTab, stickyRef);
  useInitialSection(tabs, goTo);
  const documents = useLocalDocuments(kind, item?.id);

  const patchCtx = (p: Partial<CtxForm>) => setForm((f) => ({ ...f, ctx: { ...f.ctx, ...p } }));
  const patchChr = (p: Partial<ChrForm>) => setForm((f) => ({ ...f, chr: { ...f.chr, ...p } }));

  /** `publish`: create → published or draft; edit → true publishes, undefined keeps the current status. */
  const save = async (publish?: boolean) => {
    setShowErrors(true);
    const found = Object.entries(validate(kind, form)).find(([, v]) => v);
    if (found) {
      setTab(FIELD_TAB[found[0]] ?? "basic");
      toast.error(found[1]);
      return;
    }
    try {
      let saved: LocalItem;
      if (kind === "CONTEXT") {
        saved = item
          ? await mutations.updateContext.mutateAsync({ id: item.id, payload: contextPayload(form, publish) })
          : await mutations.createContext.mutateAsync(contextPayload(form, !!publish));
      } else {
        saved = item
          ? await mutations.updateCharacter.mutateAsync({ id: item.id, payload: characterPayload(form, item, publish) })
          : await mutations.createCharacter.mutateAsync(characterPayload(form, undefined, !!publish));
      }
      if (!item)
        toast.success(`Đã tạo “${saved.name}”`, {
          description: publish
            ? "Học sinh các lớp bạn chọn đã thấy nội dung này. Có thể bổ sung bản đồ, lược đồ, kịch bản ngay bên dưới."
            : "Đang là bản nháp, học sinh chưa thấy. Bật Xuất bản ở đầu trang khi đã sẵn sàng.",
        });
      else if (publish) toast.success(`Đã xuất bản “${saved.name}”`, { description: "Học sinh các lớp bạn chọn đã thấy nội dung này." });
      else toast.success("Đã lưu thay đổi");
      if (!item && kind === "CHARACTER" && pendingModel) {
        try {
          const modelUrl = await localContentService.uploadCharacterModel(saved.id, pendingModel);
          await localContentService.updateCharacter(saved.id, { modelUrl });
        } catch {
          toast.warning("Đã tạo nhân vật, nhưng mô hình 3D chưa tải lên được", { description: "Tải lại ở mục Media." });
        }
      }
      if (!item && pendingDoc) {
        try {
          await localContentService.addDocument(kind, saved.id, pendingDoc);
        } catch {
          toast.warning(`Đã tạo ${label}, nhưng tài liệu chưa lưu được`, { description: "Thêm lại ở mục Tài liệu." });
        }
      }
      if (!item) router.replace(ROUTES.TEACHING.LOCAL_EDIT(saved.id, kind));
      else setShowErrors(false);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không lưu được nội dung. Vui lòng thử lại."));
    }
  };

  const hide = async () => {
    if (!item) return;
    try {
      await mutations.setStatus.mutateAsync({ kind, id: item.id, payload: { status: "INACTIVE" } });
      toast.success(`Đã ẩn “${item.name}” với học sinh`);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không ẩn được nội dung. Vui lòng thử lại."));
    }
  };

  const remove = async () => {
    if (!item) return;
    try {
      await mutations.remove.mutateAsync({ kind, id: item.id });
      toast.success(`Đã chuyển “${item.name}” vào thùng rác`);
      router.push(ROUTES.TEACHING.LOCAL);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không xóa được nội dung. Vui lòng thử lại."));
    }
  };

  if (item && readOnly) return <LocalReadOnlyView kind={kind} item={item} myUid={myUid} />;

  const contextOptions = [{ value: NONE, label: "Không liên kết" }, ...contexts.map((c) => ({ value: c.id, label: c.name }))];
  const sharingDirty = !!item && (form.scope !== item.contentScope || form.classIds.join() !== (item.classIds ?? []).join());

  const label = LOCAL_KIND_LABELS[kind].toLowerCase();
  const name = kind === "CONTEXT" ? form.ctx.name : form.chr.name;
  const imageUrl = (kind === "CONTEXT" ? form.ctx.imageUrl : form.chr.imageUrl).trim();
  const classNames = classes.filter((c) => form.classIds.includes(c.id)).map((c) => c.className);
  const audience = form.scope === "SCHOOL_WIDE" ? "Toàn trường" : classNames.length ? `Lớp ${classNames.join(", ")}` : "Chưa chọn lớp";
  const storyChecked = kind === "CHARACTER" && !!item;
  const hideChecked = () => (storyChecked ? void cascade.guard([item!.id], "ẩn", () => void hide()) : void hide());
  // Only a scope / class change can hide the character from a story's students.
  const saveChecked = (publish?: boolean) =>
    storyChecked && sharingDirty ? void cascade.guard([item!.id], "lưu", () => void save(publish)) : void save(publish);

  const actions = published ? (
    <>
      <button type="button" className="btn-crimson disabled:opacity-60" onClick={() => saveChecked()} disabled={busy}>
        <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Đang lưu..." : "Lưu thay đổi"}
      </button>
    </>
  ) : !item ? (
    // Creating publishes to the classes picked in "Người xem", unless the header switch was turned off (draft).
    <button type="button" className="btn-crimson disabled:opacity-60" onClick={() => saveChecked(publishOnCreate)} disabled={busy}>
      {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
      {saving ? "Đang tạo..." : `Tạo ${label}`}
    </button>
  ) : (
    <>
      {/* Hidden items may be edited without showing them again; old drafts just get published. */}
      {state === "HIDDEN" && (
        <button type="button" className="btn-line disabled:opacity-60" onClick={() => saveChecked()} disabled={busy}>
          <Save className="h-4 w-4" aria-hidden="true" /> Lưu thay đổi
        </button>
      )}
      <button type="button" className="btn-crimson disabled:opacity-60" onClick={() => saveChecked(true)} disabled={busy}>
        <Send className="h-4 w-4" aria-hidden="true" /> {saving ? "Đang lưu..." : state === "HIDDEN" ? "Lưu & hiện lại" : "Lưu & xuất bản"}
      </button>
    </>
  );

  const sectionNo = (t: Tab) => tabs.indexOf(t) + 1;
  /** Unsaved form changes: links to the full-screen story editor ask before leaving them behind. */
  const formDirty = JSON.stringify(form) !== JSON.stringify(initialForm(item));
  const docCount = documents.data?.length ?? 0;
  const ctxForm = form.ctx;
  // "Tình trạng nội dung", like the Content Admin's: what is still missing, each line jumps to its section.
  const checklist: { label: string; done: boolean; tab: Tab }[] = [
    ...(kind === "CONTEXT"
      ? [
          { label: "Mô tả", done: ctxForm.description.trim().length > 0, tab: "basic" as Tab },
          { label: "Ảnh bìa", done: isValidUrl(ctxForm.imageUrl.trim()), tab: "media" as Tab },
          { label: "Video", done: !!ctxForm.videoUrl.trim(), tab: "media" as Tab },
        ]
      : [
          { label: "Tiểu sử", done: form.chr.background.trim().length > 0, tab: "content" as Tab },
          { label: "Ảnh nhân vật", done: isValidUrl(form.chr.imageUrl.trim()), tab: "media" as Tab },
        ]),
    { label: audience === "Chưa chọn lớp" ? "Chưa chọn lớp xem" : `Người xem: ${audience}`, done: audience !== "Chưa chọn lớp", tab: "classes" },
    ...(item ? [{ label: docCount ? `${docCount} tài liệu` : "Chưa có tài liệu", done: docCount > 0, tab: "rag" as Tab }] : []),
  ];
  const statusText = !item
    ? `Điền thông tin rồi bấm “Tạo ${label}”`
    : state === "PUBLISHED"
      ? `Đang hiển thị cho học sinh · cập nhật ${formatDate(item.updatedAt)}`
      : state === "HIDDEN"
        ? "Đang ẩn với học sinh"
        : "Chưa xuất bản";

  // Pieces shared by the two layouts below.
  const headerRow = (
    <>
          <Link
            href={ROUTES.TEACHING.LOCAL}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-content-muted transition-colors hover:bg-[var(--status-neutral-bg)] hover:text-content-heading"
            aria-label="Về Soạn tư liệu"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <div className={cn("relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden bg-[var(--status-neutral-bg)] text-content-muted", kind === "CONTEXT" ? "rounded-lg" : "rounded-full")}>
            {isValidUrl(imageUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element -- uploaded to the school storage
              <img src={imageUrl} alt="" className="h-full w-full object-cover" />
            ) : kind === "CONTEXT" ? (
              <ImageIcon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <UserRound className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="archive-title is-plain truncate text-2xl">{item ? name || item.name : `Soạn ${label} mới`}</h1>
              {!item && (
                // Before creation the switch only decides what "Tạo" does: publish now, or save a draft.
                <StaffPublishToggle
                  compact
                  isPublished={publishOnCreate}
                  disabled={busy}
                  canPublish
                  entityLabel={label}
                  onPublish={() => setPublishOnCreate(true)}
                  onUnpublish={() => setPublishOnCreate(false)}
                />
              )}
              {item &&
                (isMine ? (
                  // Same switch as the Content Admin's header, confirmed before it changes what students see.
                  <StaffPublishToggle
                    compact
                    isPublished={published}
                    disabled={busy}
                    canPublish={form.scope === "SCHOOL_WIDE" || form.classIds.length > 0}
                    entityLabel={label}
                    onPublish={() => saveChecked(true)}
                    onUnpublish={hideChecked}
                    onBlockedAttempt={() => {
                      goTo("classes");
                      toast.error("Chọn lớp được xem (hoặc toàn trường) trước khi xuất bản.");
                    }}
                  />
                ) : (
                  <LocalReviewBadge item={item} />
                ))}
            </div>
            <p className="flex items-center gap-1.5 truncate text-xs text-content-muted">
              {form.scope === "SCHOOL_WIDE" ? <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              Học sinh thấy: {audience}
            </p>
          </div>
          {canTestChat && !showChat && (
            <button type="button" onClick={() => setChatOpen(true)} className="btn-line ml-auto shrink-0" title="Thử hỏi nhân vật như học sinh">
              <MessagesSquare className="h-4 w-4" aria-hidden="true" /> Thử trò chuyện
            </button>
          )}
            </>
  );
  const tabItems = (
    <>
          {tabs.map((t, i) => (
            <TabsTrigger key={t} value={t} onClick={() => t === tab && goTo(t)} className="relative shrink-0 px-0.5 text-sm">
              {i + 1}. {TAB_LABEL[t]}
              {t === "rag" && documents.data && <span className="ml-1 text-xs font-normal text-content-muted">({docCount})</span>}
              {tabHasError(t) && <span className="absolute -right-1.5 top-1 h-1.5 w-1.5 rounded-full bg-[var(--accent-danger)]" aria-label="Có lỗi" />}
            </TabsTrigger>
          ))}
    </>
  );
  const reviewNote = item?.reviewNote ? <ReviewNote item={item} /> : null;
  const formSections = (
    <>
          <StaffFormSection id="basic" index={sectionNo("basic")} title={TAB_LABEL.basic} hasError={tabHasError("basic")}>
            {kind === "CONTEXT" ? <ContextBasic f={form.ctx} patch={patchCtx} err={err} /> : <CharacterBasic f={form.chr} patch={patchChr} err={err} />}
            {docked && (
              <div className="mt-6 border-t border-[var(--border-default)] pt-5">
                <ContentChecklist items={checklist} onGo={goTo} columns />
              </div>
            )}
          </StaffFormSection>

          {/* Same order as the Content Admin's form (Cơ bản · Media · Nội dung · Tài liệu · Sự kiện lịch sử), then
              who sees it; the tab bar follows `tabs`, so keep the two in step. */}
          <StaffFormSection id="media" index={sectionNo("media")} title={TAB_LABEL.media} hasError={tabHasError("media")}>
            <EditorPreview
              kind={kind}
              form={form}
              err={err}
              image={
                kind === "CONTEXT"
                  ? { value: form.ctx.imageUrl, onChange: (imageUrl) => patchCtx({ imageUrl }), errKey: "imageUrl", label: "Ảnh sự kiện lịch sử" }
                  : { value: form.chr.imageUrl, onChange: (imageUrl) => patchChr({ imageUrl }), errKey: "image", label: "Ảnh nhân vật" }
              }
              video={kind === "CONTEXT" ? { value: form.ctx.videoUrl, onChange: (videoUrl) => patchCtx({ videoUrl }), errKey: "videoUrl", label: "Video sự kiện lịch sử" } : undefined}
              model={kind === "CHARACTER" ? { value: form.chr.modelUrl, onChange: (modelUrl) => patchChr({ modelUrl }), errKey: "modelUrl", label: "Mô hình 3D" } : undefined}
              itemId={item?.id}
              pendingModel={pendingModel}
              onPickModel={setPendingModel}
            />
          </StaffFormSection>

          {kind === "CHARACTER" && (
            <StaffFormSection id="content" index={sectionNo("content")} title={TAB_LABEL.content} hasError={tabHasError("content")}>
              <CharacterContent f={form.chr} patch={patchChr} err={err} />
            </StaffFormSection>
          )}

          {(
            <StaffFormSection id="rag" index={sectionNo("rag")} title={TAB_LABEL.rag}>
              {item ? (
                <DocumentsPanel kind={kind} itemId={item.id} canEdit={isMine} myUid={myUid} />
              ) : (
                <PendingDocumentsPanel kind={kind} onChange={setPendingDoc} />
              )}
            </StaffFormSection>
          )}

          {kind === "CHARACTER" && (
            <StaffFormSection id="context" index={sectionNo("context")} title={TAB_LABEL.context}>
              {item ? (
                // Saved character: links are managed one by one through the link API.
                <LinkedContextsPanel characterId={item.id} canEdit={isMine} />
              ) : (
                <Field label="Sự kiện lịch sử liên kết" hint="Sự kiện lịch sử bạn soạn hoặc sự kiện lịch sử toàn trường của đồng nghiệp. Lưu nhân vật xong có thể liên kết thêm.">
                  <StaffFormSelect value={form.chr.contextId} onValueChange={(contextId) => patchChr({ contextId })} options={contextOptions} className="w-full" />
                </Field>
              )}
            </StaffFormSection>
          )}

          <StaffFormSection id="classes" index={sectionNo("classes")} title={TAB_LABEL.classes} hasError={tabHasError("classes")}>
            <SharingPanel
              scope={form.scope}
              classIds={form.classIds}
              classes={classes}
              lockedClasses={!!item?.classIds?.length}
              dirty={sharingDirty}
              error={err("classes")}
              onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
            />
          </StaffFormSection>

          {/* Optional extras, last. */}
          {item && kind === "CONTEXT" && (
            <>
              <StaffFormSection id="story" index={sectionNo("story")} title={TAB_LABEL.story}>
                <LocalStoryPanel item={item} canEdit={isMine} dirty={formDirty} />
              </StaffFormSection>
            </>
          )}
    </>
  );
  const saveBar = (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <p className="truncate text-xs text-content-muted">{statusText}</p>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {item && (
              <button type="button" className="btn-line text-[var(--accent-danger)]" onClick={() => setDeleteOpen(true)} aria-label={`Xóa ${label}`} title={`Xóa ${label}`}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            {actions}
          </div>
        </div>
  );
  const dialogs = (
    <>
      {item && (
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          variant="danger"
          title={`Xóa ${LOCAL_KIND_LABELS[kind].toLowerCase()}?`}
          description={`“${item.name}” được chuyển vào thùng rác, học sinh không còn thấy. Có thể khôi phục trong Thùng rác của Kho tư liệu.`}
          confirmLabel="Xóa"
          onConfirm={remove}
        >
          <StoryCascadeNotice usages={deleteUsages} />
        </ConfirmDialog>
      )}
      {cascade.dialog}
    </>
  );

  // Wide screens, character: the Content Admin's split screen — header on top, a 600px form column (tabs, the form
  // scrolling on its own, save bar at its foot) on the left, and the test chat filling the rest.
  if (docked) {
    return (
      <Tabs value={tab} onValueChange={(v) => goTo(v as Tab)} className="chat-page flex h-[calc(100dvh-3.5rem)] flex-col gap-0 overflow-hidden bg-[var(--bg-main)]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--border-default)] px-6 py-4">{headerRow}</div>
        <div className="flex min-h-0 flex-1">
          <div className="flex w-[600px] shrink-0 flex-col overflow-hidden border-r border-[var(--card-light-border)]">
            <div className="shrink-0 border-b border-[var(--card-light-border)] px-6">
              <TabsList className="flex h-11 w-full justify-start gap-4 overflow-x-auto overflow-y-hidden px-0 py-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>button]:text-[13px]">
                {tabItems}
              </TabsList>
            </div>
            {/* The section tabs follow this box's scroll (its own scroll container, like the Content Admin's). */}
            <div ref={topRef} className="min-h-0 flex-1 space-y-8 overflow-y-auto px-6 pb-[40vh] pt-6">
              {reviewNote}
              {formSections}
            </div>
            <div className="shrink-0 border-t border-[var(--border-default)] bg-[var(--bg-surface)]">{saveBar}</div>
          </div>
          <LocalTestChat item={item ?? null} docked onClose={() => setChatOpen(false)} />
        </div>
        {dialogs}
      </Tabs>
    );
  }

  return (
    // Narrow screens, or the chat closed: one page-scrolling column with a sticky header and numbered section tabs,
    // cover + content checklist on the right, and the save bar pinned at the bottom. The test chat (when opened)
    // slides over the right edge.
    <Tabs value={tab} onValueChange={(v) => goTo(v as Tab)} className="flex min-h-full flex-col gap-0">
      {showChat && <LocalTestChat item={item ?? null} onClose={() => setChatOpen(false)} />}
      <div ref={topRef} aria-hidden="true" />
      <div ref={stickyRef} className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-main)]">
        <div className="flex items-center gap-3 px-1 pb-2 pt-1 md:px-2">{headerRow}</div>
        <TabsList className="flex h-11 w-full justify-start gap-6 overflow-x-auto overflow-y-hidden px-1 py-0 md:px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabItems}
        </TabsList>
      </div>

      {reviewNote && <div className="pt-4">{reviewNote}</div>}

      <div className="grid w-full flex-1 items-start gap-6 py-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-8 rounded-sm border border-border-card bg-[var(--bg-surface)] p-5 md:p-6">{formSections}</div>
        {/* ── Right: cover + content checklist, pinned under the sticky header ── */}
        <aside className="space-y-4 lg:sticky lg:top-[124px]">
          <div className={cn("overflow-hidden rounded-sm bg-[var(--bg-deep)]", kind === "CONTEXT" ? "aspect-video" : "mx-auto aspect-[3/4] w-2/3")}>
            {isValidUrl(imageUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element -- uploaded to the school storage
              <img src={imageUrl} alt={name || LOCAL_KIND_LABELS[kind]} className="h-full w-full object-cover" />
            ) : (
              <button
                type="button"
                onClick={() => goTo("media")}
                className="flex h-full w-full items-center justify-center gap-1.5 text-xs text-content-muted"
              >
                <ImageIcon className="h-4 w-4" aria-hidden="true" /> {kind === "CONTEXT" ? "Chưa có ảnh bìa" : "Chưa có ảnh"}
              </button>
            )}
          </div>
          <div className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-4">
            <ContentChecklist items={checklist} onGo={goTo} />
          </div>
        </aside>
      </div>

      {/* ── Save bar, pinned at the bottom like the Content Admin's ── */}
      <div className="sticky bottom-0 z-20 mt-4 rounded-t-lg border border-b-0 border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[0_-6px_18px_-12px_rgba(17,17,17,0.35)]">
        {saveBar}
      </div>
      {dialogs}
    </Tabs>
  );
}

/** "Tình trạng nội dung": what is still missing, each line jumps to its section. */
function ContentChecklist({
  items,
  onGo,
  columns = false,
}: {
  items: { label: string; done: boolean; tab: Tab }[];
  onGo: (tab: Tab) => void;
  /** Two columns, inside the form (beside the docked chat), like the Content Admin's. */
  columns?: boolean;
}) {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-content-muted">Tình trạng nội dung</p>
      <ul className={cn("mt-3", columns ? "grid gap-x-6 gap-y-1 sm:grid-cols-2" : "space-y-1")}>
        {items.map((c) => (
          <li key={c.label}>
            <button
              type="button"
              onClick={() => onGo(c.tab)}
              className="flex w-full items-center gap-2 rounded-sm px-1.5 py-1 text-left text-sm transition-colors hover:bg-[var(--status-neutral-bg)]"
            >
              {c.done ? (
                <Check className="h-4 w-4 shrink-0 text-[var(--status-success)]" aria-label="Đã có" />
              ) : (
                <CircleAlert className="h-4 w-4 shrink-0 text-[var(--status-warning)]" aria-label="Còn thiếu" />
              )}
              <span className={c.done ? "text-content-heading" : "text-content-text"}>{c.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ───────────────────────── Read-only (colleague's content) ───────────────────────── */

type ReadTab = "overview" | "context" | "rag";
const READ_TAB_LABEL: Record<ReadTab, string> = { overview: "Nội dung", context: "Sự kiện lịch sử liên kết", rag: "Tài liệu" };

/**
 * A colleague's school-wide item: shown like the published page (article + the parts worth browsing), with no form
 * fields, so it does not look editable. Only the author edits it.
 */
function LocalReadOnlyView({ kind, item, myUid }: { kind: LocalKind; item: LocalItem; myUid?: string }) {
  const [tab, setTab] = React.useState<ReadTab>("overview");
  const tabs: ReadTab[] = kind === "CONTEXT" ? ["overview", "rag"] : ["overview", "context", "rag"];
  const author = item.createdBy?.fullName ?? "đồng nghiệp";

  return (
    <div className="space-y-5">
      <Link href={ROUTES.TEACHING.LOCAL} className="archive-link text-sm">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Soạn tư liệu
      </Link>

      <header className="space-y-2 border-b border-[var(--border-strong)] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <LocalReviewBadge item={item} />
          <span className="text-xs text-content-muted">
            {LOCAL_KIND_LABELS[kind]} · Cập nhật {formatDate(item.updatedAt)}
          </span>
        </div>
        <h2 className="archive-title is-plain text-2xl sm:text-3xl">{item.name}</h2>
        <p className="flex items-start gap-1.5 text-sm text-content-text">
          <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[var(--men-lam)]" aria-hidden="true" />
          <span>
            Tư liệu của <b>{author}</b>, chia sẻ cho toàn trường. Bạn xem và dùng được; chỉ người soạn mới chỉnh sửa.
          </span>
        </p>
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(v as ReadTab)} className="gap-4">
        <TabsList className="h-auto w-full flex-wrap justify-start sm:w-fit">
          {tabs.map((t) => (
            <TabsTrigger key={t} value={t} className="px-3">
              {READ_TAB_LABEL[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview" className="mt-0 space-y-5">
          {/* A colleague's published story: listen like a student (read only, no editing). */}
          {kind === "CONTEXT" && <LocalContextStory item={item} viewer="teacher" />}
          <Panel>
            <LocalItemPreview item={item} />
          </Panel>
        </TabsContent>
        {kind === "CHARACTER" && (
          <TabsContent value="context" className="mt-0">
            <LinkedContextsPanel characterId={item.id} canEdit={false} />
          </TabsContent>
        )}
        <TabsContent value="rag" className="mt-0">
          <DocumentsPanel kind={kind} itemId={item.id} canEdit={false} myUid={myUid} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ───────────────────────── Sharing settings ───────────────────────── */

/**
 * Scope (private ↔ school-wide) and class assignment, always visible above the tabs.
 * Edits go into the form and are saved with "Lưu" / "Xuất bản".
 * The API keeps the current classes when an empty list is sent, so assigned classes cannot all be removed.
 */
function SharingPanel({
  scope,
  classIds,
  classes,
  lockedClasses,
  dirty,
  error,
  onChange,
}: {
  scope: LocalScope;
  classIds: string[];
  classes: { id: string; className: string; classCode: string }[];
  lockedClasses: boolean;
  dirty: boolean;
  error: string | null;
  onChange: (patch: Partial<Pick<FormState, "scope" | "classIds">>) => void;
}) {
  const wide = scope === "SCHOOL_WIDE";
  const toggleClass = (id: string, on: boolean) => onChange({ classIds: on ? [...classIds, id] : classIds.filter((c) => c !== id) });
  const option = (active: boolean) =>
    cn(
      "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]",
      active ? "border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)]" : "border-[var(--border-default)] hover:border-[var(--border-strong)]",
    );
  return (
    <section aria-label="Ai thấy nội dung này" className="space-y-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13.5px] font-semibold text-content-heading">Học sinh thấy</p>
          {dirty && <span className="text-xs font-semibold text-[var(--accent-gold)]">Chưa lưu</span>}
        </div>
        <div role="radiogroup" aria-label="Học sinh thấy" className="mt-2 grid gap-2 sm:grid-cols-2">
          <button type="button" role="radio" aria-checked={!wide} className={option(!wide)} onClick={() => onChange({ scope: "CLASS_ONLY" })}>
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
            <span>
              <span className="block text-sm font-semibold text-content-heading">Lớp được chọn</span>
              <span className="block text-xs text-content-muted">Chỉ học sinh các lớp bạn chọn bên dưới</span>
            </span>
          </button>
          <button type="button" role="radio" aria-checked={wide} className={option(wide)} onClick={() => onChange({ scope: "SCHOOL_WIDE" })}>
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[var(--men-lam)]" aria-hidden="true" />
            <span>
              <span className="block text-sm font-semibold text-content-heading">Toàn trường</span>
              <span className="block text-xs text-content-muted">Học sinh và giáo viên cả trường đều thấy</span>
            </span>
          </button>
        </div>
      </div>

      {!wide && (
        <div>
          <p className="text-[13.5px] font-semibold text-content-heading">
            Lớp được xem <span className="text-[var(--accent-danger)]">*</span>
          </p>
          {classes.length === 0 ? (
            <p className="mt-2 text-sm text-content-muted">Bạn chưa phụ trách lớp nào.</p>
          ) : (
            <div role="group" aria-label="Lớp được xem" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {classes.map((c) => {
                const on = classIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    htmlFor={`cls-${c.id}`}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors",
                      on ? "border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)]" : "border-[var(--border-default)] hover:border-[var(--border-strong)]",
                    )}
                  >
                    <Checkbox
                      id={`cls-${c.id}`}
                      checked={on}
                      disabled={lockedClasses && classIds.length === 1 && on}
                      onCheckedChange={(v) => toggleClass(c.id, !!v)}
                    />
                    <span className="font-medium text-content-heading">Lớp {c.className}</span>
                  </label>
                );
              })}
            </div>
          )}
          {error && <p className="mt-2 text-xs font-medium text-[var(--accent-danger)]" role="alert">{error}</p>}
          {lockedClasses && <p className="mt-2 text-xs text-content-muted">Nội dung đã gán lớp phải còn ít nhất một lớp.</p>}
        </div>
      )}
    </section>
  );
}

/** The "Media" section: each file is uploaded right under its own preview (cover, video / portrait, 3D model). */
function EditorPreview({
  kind,
  form,
  err,
  image,
  video,
  model,
  itemId,
  pendingModel,
  onPickModel,
}: {
  kind: LocalKind;
  form: FormState;
  err: ErrFn;
  image: UrlSlot;
  video?: UrlSlot;
  model?: UrlSlot;
  /** Saved item: a context's video goes straight to it (old file replaced); a character needs it for a 3D model. */
  itemId?: string;
  /** Create mode: the .glb picked before the character exists (uploaded right after "Tạo"). */
  pendingModel?: File | null;
  onPickModel?: (file: File | null) => void;
}) {
  const img = image.value.trim();
  const hasImg = isValidUrl(img);
  const videoUrl = video?.value.trim() ?? "";
  const youtube = videoUrl ? getYouTubeEmbedUrl(videoUrl) : null;
  const card = "overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]";
  const head = "border-b border-[var(--border-default)] px-3 py-2 text-xs font-semibold text-content-heading";
  const empty = "flex h-full flex-col items-center justify-center gap-1 px-4 text-center text-xs text-content-muted";
  const foot = "space-y-2 border-t border-[var(--border-default)] px-3 py-2.5";
  const [removingVideo, setRemovingVideo] = React.useState(false);

  const removeVideo = async () => {
    if (!video) return;
    if (kind !== "CONTEXT" || !itemId) return video.onChange("");
    setRemovingVideo(true);
    try {
      // Only the video: the cover image stays (mediaType=VIDEO).
      await localContentService.deleteContextMedia(itemId, "VIDEO");
      video.onChange("");
      toast.success("Đã xóa video");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không xóa được video. Vui lòng thử lại."));
    } finally {
      setRemovingVideo(false);
    }
  };

  const imageControls = (
    <div className={foot}>
      {/* Chi tai anh len (khong dan link ngoai): anh nam tren kho cua he thong. */}
      <div className="flex flex-wrap gap-2">
        <UploadButton
          label={img ? "Đổi ảnh" : "Tải ảnh lên"}
          accept="image/png,image/jpeg,image/webp"
          maxMb={IMAGE_MAX_MB}
          upload={(file, onProgress) => localContentService.uploadImage(file, onProgress)}
          onUploaded={image.onChange}
        />
        {img && (
          <button type="button" className="btn-line shrink-0 text-[var(--accent-danger)]" onClick={() => image.onChange("")}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Bỏ
          </button>
        )}
      </div>
      <p className="text-[11px] text-content-muted">PNG, JPG, WEBP · tối đa {IMAGE_MAX_MB} MB</p>
      {err(image.errKey) && (
        <p className="text-xs font-medium text-[var(--accent-danger)]" role="alert">
          {err(image.errKey)}
        </p>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {kind === "CONTEXT" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className={card}>
            <p className={head}>{image.label}</p>
            <div className="relative aspect-video bg-[var(--bg-deep)]">
              {hasImg ? (
                // eslint-disable-next-line @next/next/no-img-element -- uploaded to the system's storage
                <img src={img} alt={form.ctx.name || "Ảnh sự kiện lịch sử"} className="h-full w-full object-contain" />
              ) : (
                <div className={empty}>
                  <ImageIcon className="h-5 w-5" aria-hidden="true" />
                  Chưa có ảnh
                </div>
              )}
            </div>
            {imageControls}
          </div>
          {video && (
            <div className={card}>
              <p className={head}>{video.label}</p>
              <div className="relative aspect-video bg-[var(--bg-deep)]">
                {youtube ? (
                  <iframe
                    src={youtube}
                    title="Video sự kiện lịch sử"
                    className="h-full w-full bg-black"
                    allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : isValidUrl(videoUrl) ? (
                  <video src={videoUrl} controls className="h-full w-full bg-black object-contain" />
                ) : (
                  <div className={empty}>
                    <Upload className="h-5 w-5" aria-hidden="true" />
                    Chưa có video
                  </div>
                )}
              </div>
              <div className={foot}>
                <div className="flex flex-wrap gap-2">
                  <UploadButton
                    label={videoUrl ? "Đổi video" : "Tải video lên"}
                    accept="video/mp4,video/webm,video/ogg,video/quicktime,.mp4,.webm,.ogg,.mov"
                    maxMb={VIDEO_MAX_MB}
                    upload={(file, onProgress) =>
                      itemId ? localContentService.uploadContextVideo(itemId, file, onProgress) : localContentService.uploadVideo(file, onProgress)
                    }
                    onUploaded={video.onChange}
                  />
                  {videoUrl && (
                    <button
                      type="button"
                      className="btn-line shrink-0 text-[var(--accent-danger)] disabled:opacity-60"
                      onClick={removeVideo}
                      disabled={removingVideo}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> {removingVideo ? "Đang xóa..." : "Xóa"}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-content-muted">MP4, WEBM, OGG, MOV · tối đa {VIDEO_MAX_MB} MB</p>
                {err(video.errKey) && (
                  <p className="text-xs font-medium text-[var(--accent-danger)]" role="alert">
                    {err(video.errKey)}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
        <div className="grid gap-4 sm:grid-cols-[220px_220px]">
          <div className={card}>
            <p className={head}>Thẻ nhân vật</p>
            <div className="relative aspect-[3/4] bg-[var(--bg-deep)]">
              {hasImg ? (
                // eslint-disable-next-line @next/next/no-img-element -- uploaded to the system's storage
                <img src={img} alt={form.chr.name || "Ảnh nhân vật"} className="h-full w-full object-cover" />
              ) : (
                <div className={empty}>
                  <ImageIcon className="h-5 w-5" aria-hidden="true" />
                  Chưa có ảnh
                </div>
              )}
            </div>
            <div className="px-3 py-2.5">
              <p className="truncate font-semibold text-content-heading">{form.chr.name.trim() || "Tên nhân vật"}</p>
              <p className="truncate text-sm text-[var(--text-secondary)]">{form.chr.title.trim() || "Chức vị"}</p>
            </div>
            {imageControls}
          </div>
          {model && (
            // Same frame as the character card: preview area on top, actions and the file rule under it.
            <div className={card}>
              <p className={head}>
                {model.label} <span className="font-normal text-content-muted">(tùy chọn)</span>
              </p>
              <div className="relative aspect-[3/4] overflow-hidden bg-[var(--bg-deep)]">
                {isValidUrl(model.value.trim()) ? (
                  <ModelViewer key={model.value.trim()} modelUrl={model.value.trim()} showStatus={false} />
                ) : (
                <div className={empty}>
                  <Box className="h-6 w-6" aria-hidden="true" />
                  {pendingModel ? (
                    <>
                      <span className="font-semibold text-content-heading">Sẽ tải lên khi tạo</span>
                      <span className="max-w-full truncate px-2">{pendingModel.name}</span>
                    </>
                  ) : (
                    "Chưa có mô hình"
                  )}
                </div>
                )}
              </div>
              <div className="px-3 py-2.5">
                <p className="text-sm text-[var(--text-secondary)]">Dùng khi gọi video ở chế độ 3D.</p>
              </div>
              <div className={foot}>
                <div className="flex flex-wrap gap-2">
                  {itemId ? (
                    <UploadButton
                      label={model.value.trim() ? "Đổi mô hình" : "Tải mô hình lên"}
                      accept=".glb,model/gltf-binary"
                      maxMb={MODEL_MAX_MB}
                      upload={(file, onProgress) => localContentService.uploadCharacterModel(itemId, file, onProgress)}
                      onUploaded={model.onChange}
                    />
                  ) : (
                    <label className="btn-line cursor-pointer">
                      <Upload className="h-4 w-4" aria-hidden="true" /> {pendingModel ? "Đổi tệp" : "Chọn tệp .glb"}
                      <input
                        type="file"
                        accept=".glb,model/gltf-binary"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (!file) return;
                          if (!/\.glb$/i.test(file.name)) return void toast.error("Chỉ nhận tệp .glb.");
                          if (file.size > MODEL_MAX_MB * 1024 * 1024) return void toast.error(`Tệp quá lớn: tối đa ${MODEL_MAX_MB} MB.`);
                          onPickModel?.(file);
                        }}
                      />
                    </label>
                  )}
                  {(model.value.trim() || pendingModel) && (
                    <button
                      type="button"
                      className="btn-line shrink-0 text-[var(--accent-danger)]"
                      onClick={() => (itemId ? model.onChange("") : onPickModel?.(null))}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> Bỏ
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-content-muted">Tệp .glb (GLB) · tối đa {MODEL_MAX_MB} MB</p>
                {err(model.errKey) && (
                  <p className="text-xs font-medium text-[var(--accent-danger)]" role="alert">
                    {err(model.errKey)}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
        {/* Same animated call portrait as the Content Admin's: school characters are characters too, so the same
            settings API applies. It needs the saved character and its uploaded image. */}
        {itemId ? (
          <PortraitSettingsEditor characterId={itemId} imageUrl={hasImg ? img : undefined} />
        ) : (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-4">
            <p className="text-sm font-semibold text-content-heading">Chân dung động khi gọi</p>
            <p className="mt-1 text-xs leading-5 text-content-muted">
              Ảnh nhân vật sẽ cử động miệng, mắt và đầu theo giọng nói trong cuộc gọi. Sau khi bấm <b>Tạo nhân vật</b>, hệ thống tự
              nhận diện khuôn mặt từ ảnh và dùng thiết lập mặc định (hiển thị tự động, độ mở miệng và khung hình 100%). Bạn tinh chỉnh
              và bấm <b>Thử nói</b> ngay tại đây sau khi tạo.
            </p>
          </div>
        )}
        </>
      )}

    </div>
  );
}

/* ───────────────────────── Field groups (mirroring the Content Admin form) ───────────────────────── */

type ErrFn = (k: string) => string | null;

// Thoi dai bat buoc: "Chọn thời đại" chi la placeholder, khong phai mot lua chon chon duoc.
const ERA_OPTIONS = LOCAL_ERA_OPTIONS as { value: LocalEra; label: string }[];

function BcCheckbox({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label htmlFor={id} className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-sm text-content-text">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(!!v)} />
      TCN
    </label>
  );
}

function ContextBasic({ f, patch, err }: { f: CtxForm; patch: (p: Partial<CtxForm>) => void; err: ErrFn }) {
  return (
    <div className="space-y-4">
      <Field label="Tên sự kiện lịch sử" required error={err("name")} count={{ value: f.name.length, max: 100 }}>
        <StaffFormInput value={f.name} onChange={(e) => patch({ name: e.target.value })} maxLength={100} placeholder="VD: Trận Bạch Đằng" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Thời đại" required error={err("era")}>
          <StaffFormSelect
            value={f.era}
            onValueChange={(v) => patch({ era: v })}
            placeholder="Chọn thời đại"
            options={ERA_OPTIONS}
            className="w-full"
          />
        </Field>
        <Field label="Năm" required error={err("year")}>
          <div className="flex items-center gap-3">
            <StaffFormInput type="number" min={0} value={f.year} onChange={(e) => patch({ year: e.target.value })} placeholder="VD: 938" />
            <BcCheckbox id="ctx-bc" checked={f.isBC} onChange={(isBC) => patch({ isBC })} />
          </div>
        </Field>
      </div>
      <Field label="Mô tả" required error={err("description")} count={{ value: f.description.length, max: 5000 }}>
        <StaffFormTextarea
          value={f.description}
          onChange={(e) => patch({ description: e.target.value })}
          maxLength={5000}
          className="min-h-[200px] resize-y"
          placeholder="Sự kiện lịch sử..."
        />
      </Field>
      <Field label="Địa điểm" required error={err("location")} count={{ value: f.location.length, max: 255 }}>
        <StaffFormInput value={f.location} onChange={(e) => patch({ location: e.target.value })} maxLength={255} placeholder="VD: Sông Bạch Đằng, Quảng Ninh" />
      </Field>
    </div>
  );
}

function DateParts({
  label,
  prefix,
  day,
  month,
  year,
  bc,
  onChange,
  err,
}: {
  label: string;
  prefix: "born" | "death";
  day: string;
  month: string;
  year: string;
  bc: boolean;
  onChange: (p: Partial<ChrForm>) => void;
  err: ErrFn;
}) {
  const k = (part: "Day" | "Month" | "Year" | "Bc") => (part === "Bc" ? (prefix === "born" ? "isBornBc" : "isDeathBc") : `${prefix}${part}`);
  const error = err(`${prefix}Day`) ?? err(`${prefix}Month`) ?? err(`${prefix}Year`);
  return (
    <Field label={label} error={error}>
      <div className="grid grid-cols-[1fr_1fr_1.4fr_auto] items-center gap-2">
        <StaffFormInput type="number" min={1} max={31} aria-label={`${label} - ngày`} value={day} onChange={(e) => onChange({ [k("Day")]: e.target.value })} placeholder="Ngày" />
        <StaffFormInput type="number" min={1} max={12} aria-label={`${label} - tháng`} value={month} onChange={(e) => onChange({ [k("Month")]: e.target.value })} placeholder="Tháng" />
        <StaffFormInput type="number" min={0} aria-label={`${label} - năm`} value={year} onChange={(e) => onChange({ [k("Year")]: e.target.value })} placeholder="Năm" />
        <BcCheckbox id={`chr-${prefix}-bc`} checked={bc} onChange={(v) => onChange({ [k("Bc")]: v })} />
      </div>
    </Field>
  );
}

function CharacterBasic({ f, patch, err }: { f: ChrForm; patch: (p: Partial<ChrForm>) => void; err: ErrFn }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tên nhân vật" required error={err("name")} count={{ value: f.name.length, max: 100 }}>
          <StaffFormInput value={f.name} onChange={(e) => patch({ name: e.target.value })} maxLength={100} placeholder="VD: Ngô Quyền" />
        </Field>
        <Field label="Chức vị" required error={err("title")} count={{ value: f.title.length, max: 150 }}>
          <StaffFormInput value={f.title} onChange={(e) => patch({ title: e.target.value })} maxLength={150} placeholder="VD: Tiết độ sứ" />
        </Field>
      </div>
      <DateParts label="Ngày sinh" prefix="born" day={f.bornDay} month={f.bornMonth} year={f.bornYear} bc={f.isBornBc} onChange={patch} err={err} />
      <DateParts label="Ngày mất" prefix="death" day={f.deathDay} month={f.deathMonth} year={f.deathYear} bc={f.isDeathBc} onChange={patch} err={err} />
    </div>
  );
}

function CharacterContent({ f, patch, err }: { f: ChrForm; patch: (p: Partial<ChrForm>) => void; err: ErrFn }) {
  return (
    <div className="space-y-4">
      <Field label="Tiểu sử / Bối cảnh" required error={err("background")}>
        <StaffFormTextarea
          value={f.background}
          onChange={(e) => patch({ background: e.target.value })}
          className="min-h-[180px] resize-y"
          placeholder="Mô tả cuộc đời, vai trò lịch sử..."
        />
      </Field>
      <Field label="Tính cách" required error={err("personality")} hint="AI dùng mô tả này để nhập vai nhân vật khi học sinh trò chuyện.">
        <StaffFormTextarea
          value={f.personality}
          onChange={(e) => patch({ personality: e.target.value })}
          className="min-h-[120px] resize-y"
          placeholder="Đặc điểm tính cách, phong cách nói chuyện..."
        />
      </Field>
      <CharacterVoiceFields
        value={{ voiceId: f.voiceId, selfPronoun: f.selfPronoun, addressPronoun: f.addressPronoun }}
        onChange={patch}
        errors={{ selfPronoun: err("selfPronoun") ?? undefined, addressPronoun: err("addressPronoun") ?? undefined }}
      />
    </div>
  );
}

type UrlSlot = { value: string; onChange: (v: string) => void; errKey: string; label: string };

const IMAGE_MAX_MB = 2;
/** The contract says 100 MB, but the backend multipart limit is 50 MB. */
const MODEL_MAX_MB = 50;
const VIDEO_MAX_MB = 50;

/**
 * Upload button next to a URL input. The returned URL fills the field; it is saved with the rest of the form.
 * Images: POST /teacher/local-contents/media/upload (works before the item exists). 3D models: the character's
 * media/upload-direct, so only once the character is saved.
 */
function UploadButton({
  label,
  accept,
  maxMb,
  upload,
  onUploaded,
  disabled,
}: {
  label: string;
  accept: string;
  maxMb: number;
  upload: (file: File, onProgress: (p: number) => void) => Promise<string>;
  onUploaded: (url: string) => void;
  disabled?: boolean;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [progress, setProgress] = React.useState<number | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > maxMb * 1024 * 1024) {
      toast.error(`Tệp quá lớn: tối đa ${maxMb} MB.`);
      return;
    }
    setProgress(0);
    try {
      onUploaded(await upload(file, setProgress));
      toast.success("Đã tải lên", { description: "Bấm Lưu để cập nhật nội dung." });
    } catch (error) {
      toast.error(apiErrorMessage(error, error instanceof Error ? error.message : "Tải lên thất bại. Vui lòng thử lại."));
    } finally {
      setProgress(null);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        className="btn-line shrink-0 disabled:opacity-60"
        disabled={disabled || progress !== null}
        onClick={() => inputRef.current?.click()}
      >
        {progress !== null ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
        {progress !== null ? `${progress}%` : label}
      </button>
    </>
  );
}

/** Upload or paste a URL, with a live preview. */
/* ───────────────────────── Documents (RAG) ───────────────────────── */


const DOC_TYPE_OPTIONS: { value: LocalDocumentType; label: string }[] = [
  { value: "TEXT", label: "Văn bản" },
  { value: "URL", label: "Liên kết" },
];

/* ───────────────────────── Documents picked before the item exists ───────────────────────── */

/** The document written or read from a PDF while creating: saved right after "Tạo" (documents hang off the item). */
export type PendingDoc = { title: string; content: string; type: "TEXT" | "PDF" };

/**
 * Create mode, same as the Content Admin's create page: the panel has no button of its own. Whatever is written, or
 * read from a PDF, is saved with the page's "Tạo" button (a PDF without a title takes the file name).
 */
function PendingDocumentsPanel({ kind, onChange }: { kind: LocalKind; onChange: (doc: PendingDoc | null) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-content-muted">AI trả lời dựa trên tài liệu này.</p>
      <NewDocumentPanel
        deferred
        onDraftChange={(d) =>
          onChange(
            d
              ? {
                  title: d.title || d.file?.name.replace(/\.pdf$/i, "") || "Tài liệu",
                  content: d.content,
                  type: d.file ? "PDF" : "TEXT",
                }
              : null,
          )
        }
        onCreateText={async () => {}}
        onExtractPdf={extractLocalPdf(kind, undefined)}
        onCreatePdf={async () => {}}
      />
    </div>
  );
}

/**
 * PDF → text through the same streamed extraction as the Content Admin (page progress, "Hủy", AI vision and image
 * options). It returns the text only: the original file is not stored for a school's document, so no link is kept.
 */
function extractLocalPdf(kind: LocalKind, itemId: string | undefined) {
  return async (
    file: File,
    onProgress?: (page: number, total: number) => void,
    signal?: AbortSignal,
    enableAiVision?: boolean,
    extractImages?: boolean,
  ) => {
    try {
      return await documentService.uploadAndExtractPdfStream(
        file,
        kind === "CONTEXT" ? "context" : "character",
        itemId,
        onProgress,
        signal,
        enableAiVision,
        extractImages,
      );
    } catch (error) {
      if ((error as Error)?.name !== "AbortError") toast.error(apiErrorMessage(error, "Không đọc được PDF. Vui lòng thử lại."));
      throw error;
    }
  };
}

function DocumentsPanel({ kind, itemId, canEdit, myUid }: { kind: LocalKind; itemId: string; canEdit: boolean; myUid?: string }) {
  const docs = useLocalDocuments(kind, itemId);
  const { add, update, remove } = useLocalDocumentMutations(kind, itemId);
  /** Document being edited in the form; null = the form adds a new one. */
  const [editingId, setEditingId] = React.useState<string | null>(null);

  /** PDF → the backend extracts the text and sends it to the AI (title defaults to the file name). */
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");
  const [fileUrl, setFileUrl] = React.useState("");
  const [type, setType] = React.useState<LocalDocumentType>("TEXT");
  const [showErrors, setShowErrors] = React.useState(false);
  const [deleting, setDeleting] = React.useState<{ id: string; title: string } | null>(null);

  const titleErr = showErrors && (title.trim().length < 3 || title.trim().length > 255) ? "Tiêu đề từ 3 đến 255 ký tự" : null;
  const contentErr = showErrors && content.trim().length < 10 ? "Nội dung ít nhất 10 ký tự" : null;

  const submit = async () => {
    setShowErrors(true);
    if (title.trim().length < 3 || title.trim().length > 255 || content.trim().length < 10) return;
    try {
      const payload = { title: title.trim(), content: content.trim(), fileUrl: fileUrl.trim() || undefined, type };
      if (editingId) {
        await update.mutateAsync({ docId: editingId, payload });
        toast.success("Đã cập nhật tài liệu", { description: "AI đọc lại tài liệu ở chế độ nền." });
      } else {
        await add.mutateAsync(payload);
        toast.success("Đã thêm tài liệu", { description: "AI sẽ dùng tài liệu này khi trả lời về nội dung." });
      }
      setEditingId(null);
      setTitle("");
      setContent("");
      setFileUrl("");
      setType("TEXT");
      setShowErrors(false);
      setOpen(false);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không thêm được tài liệu. Vui lòng thử lại."));
    }
  };

  const list = docs.data ?? [];

  return (
    <section className="space-y-4">
      <SectionHeading
        title={`Tài liệu cho AI (${list.length})`}
        description="Tư liệu tham khảo giúp AI trả lời chính xác hơn khi học sinh hỏi về nội dung này."
      />

      {canEdit && !open && (
        <NewDocumentPanel
          key={`doc-panel-${list.length}`}
          onCreateText={async (d) => {
            try {
              await add.mutateAsync({ title: d.title, content: d.content, type: "TEXT" });
              toast.success("Đã thêm tài liệu", { description: "AI sẽ dùng tài liệu này khi trả lời về nội dung." });
            } catch (error) {
              toast.error(apiErrorMessage(error, "Không thêm được tài liệu. Vui lòng thử lại."));
              throw error;
            }
          }}
          isCreateTextPending={add.isPending}
          onExtractPdf={extractLocalPdf(kind, itemId)}
          onCreatePdf={async (d) => {
            try {
              await add.mutateAsync({ title: d.title, content: d.content, type: "PDF" });
              toast.success("Đã thêm tài liệu PDF", { description: "AI sẽ dùng nội dung đã đọc từ PDF khi trả lời." });
            } catch (error) {
              toast.error(apiErrorMessage(error, "Không thêm được tài liệu. Vui lòng thử lại."));
              throw error;
            }
          }}
          isCreatePdfPending={add.isPending}
        />
      )}

      {open && (
        <Panel className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <Field label="Tiêu đề" required error={titleErr} count={{ value: title.length, max: 255 }}>
              <StaffFormInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} />
            </Field>
            <Field label="Loại">
              <StaffFormSelect value={type} onValueChange={setType} options={DOC_TYPE_OPTIONS} className="w-full" />
            </Field>
          </div>
          <Field label="Nội dung" required error={contentErr} hint="Dán toàn văn tài liệu; AI đọc phần nội dung này.">
            <StaffFormTextarea value={content} onChange={(e) => setContent(e.target.value)} className="min-h-[160px] resize-y" />
          </Field>
          <Field label="Đường dẫn nguồn (URL)">
            <StaffFormInput type="url" value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} maxLength={500} placeholder="https://..." />
          </Field>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn-line"
              onClick={() => {
                setOpen(false);
                setEditingId(null);
              }}
            >
              Hủy
            </button>
            <button type="button" className="btn-crimson disabled:opacity-60" onClick={submit} disabled={add.isPending}>
              {add.isPending || update.isPending ? "Đang lưu..." : editingId ? "Lưu tài liệu" : "Thêm tài liệu"}
            </button>
          </div>
        </Panel>
      )}

      {docs.isLoading ? (
        <p className="text-sm text-content-muted">Đang tải tài liệu...</p>
      ) : docs.isError ? (
        <p className="text-sm text-[var(--accent-danger)]">{apiErrorMessage(docs.error, "Không tải được tài liệu.")}</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-content-muted">Chưa có tài liệu nào.</p>
      ) : (
        <ul className="divide-y divide-[var(--border-default)] border-y border-border-card">
          {list.map((d) => (
            <li key={d.docId} className="flex items-start gap-3 py-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-content-heading">{d.title}</p>
                <p className="line-clamp-2 text-xs text-content-muted">{d.content}</p>
                <p className="mt-1 text-[11px] text-content-muted">
                  {d.userName ?? "—"} · {formatDate(d.uploadDate)}
                  {d.fileUrl && (
                    <>
                      {" · "}
                      <a href={d.fileUrl} target="_blank" rel="noreferrer" className="archive-link">
                        Nguồn
                      </a>
                    </>
                  )}
                </p>
              </div>
              {d.uid === myUid && (
                <div className="flex shrink-0">
                  <IconAction
                    label={`Sửa tài liệu ${d.title}`}
                    onClick={() => {
                      setEditingId(d.docId);
                      setTitle(d.title);
                      setContent(d.content ?? "");
                      setFileUrl(d.fileUrl ?? "");
                      setType(d.type === "URL" ? "URL" : "TEXT");
                      setShowErrors(false);
                      setOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </IconAction>
                  <IconAction label={`Xóa tài liệu ${d.title}`} tone="danger" onClick={() => setDeleting({ id: d.docId, title: d.title })}>
                    <Trash2 className="h-4 w-4" />
                  </IconAction>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        variant="danger"
        title="Xóa tài liệu?"
        description={`“${deleting?.title ?? ""}” sẽ không còn được AI sử dụng.`}
        confirmLabel="Xóa"
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove.mutateAsync(deleting.id);
            toast.success("Đã xóa tài liệu");
          } catch (error) {
            toast.error(apiErrorMessage(error, "Không xóa được tài liệu."));
          }
          setDeleting(null);
        }}
      />
    </section>
  );
}
