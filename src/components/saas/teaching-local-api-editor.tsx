"use client";

import { UnsavedChangesGuard } from "@/components/commons/unsaved-changes-guard";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import { ArrowLeft, Check, CircleAlert, Eye, FileText, Globe, ImageIcon, Loader2, Lock, MessagesSquare, Pencil, Plus, Save, Trash2, Upload, UserRound } from "lucide-react";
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
import { StaffDocumentDetailDialog } from "@/components/staff/staff-document-detail-dialog";
import { useInitialSection, useScrollSections } from "@/components/staff/use-scroll-sections";
import { Field, IconAction, Panel, formatDate } from "@/components/saas/saas-ui";
import { LocalItemPreview, LocalReviewBadge, ReviewNote, reviewState } from "@/components/saas/local-content-ui";
import { LinkedContextsPanel, LocalStoryPanel } from "@/components/saas/local-content-extras";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage, apiErrorStatus, useMyApiClassrooms } from "@/features/saas/hooks-api";
import {
  audienceGaps,
  audienceOfContexts,
  sameAudience,
  useCharacterContexts,
  useLocalContentMutations,
  useLocalDocumentMutations,
  useLocalDocuments,
  useTeacherLocalContent,
} from "@/features/saas/hooks-local-content";
import { LOCAL_ERA_OPTIONS, LOCAL_KIND_LABELS } from "@/features/saas/hooks-teaching";
import { eraOptionLabel } from "@/constants/eras";
import { validateCharacterDraft, validateContextDraft } from "@/lib/utils/content-validation";
import { isValidUrl } from "@/lib/utils/url";
import { getYouTubeEmbedUrl } from "@/lib/utils/video-url";
import {
  localContentService,
  type LocalCharacterPayload,
  type LocalContextPayload,
  type LocalDocument,
  type LocalDocumentType,
  type LocalEra,
  type LocalItem,
  type LocalKind,
  type LocalScope,
} from "@/services/local-content.service";
import { useAuthStore } from "@/store/auth.store";

import { LocalContextStory } from "@/components/saas/local-context-story";
import { useResizableWidth } from "@/hooks/use-resizable-width";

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
  // Form column width, dragged like the sidebar; the test chat takes the rest.
  const formResize = useResizableWidth({ storageKey: "ht-character-form-width", defaultWidth: 600, min: 440, max: 1000, edge: "right" });
  const router = useRouter();
  const myUid = useAuthStore((s) => s.user?.uid);
  const mutations = useLocalContentMutations();
  const { contexts } = useTeacherLocalContent(kind === "CHARACTER");
  const { classes } = useMyApiClassrooms("TEACHER");

  const [form, setForm] = React.useState<FormState>(() => initialForm(item));
  /** The form as last saved (or loaded): "Lưu thay đổi" is only lit when the form differs from it. */
  const [savedForm, setSavedForm] = React.useState(() => JSON.stringify(initialForm(item)));
  /** Create mode: starts hidden (draft) like the Content Admin; the toggle publishes on create. */
  const [publishOnCreate, setPublishOnCreate] = React.useState(false);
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
  /** The document being added in "Tài liệu": saved by the page's own Tạo / Lưu thay đổi button, right after the item. */
  const [pendingDoc, setPendingDoc] = React.useState<PendingDoc | null>(null);
  /** Why that document cannot be saved yet (PDF still being read, text too short), or null. */
  const [documentBlock, setDocumentBlock] = React.useState<string | null>(null);
  /** Empties the document panel once its document is saved. */
  const [docPanelNonce, setDocPanelNonce] = React.useState(0);
  const { add: addDocument } = useLocalDocumentMutations(kind, item?.id ?? "");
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
    || mutations.createCharacter.isPending || mutations.updateCharacter.isPending || addDocument.isPending;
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

  /** Who sees this audience, for messages: "toàn trường" or "lớp 10A1, 10A2". */
  const describeAudience = (a: { scope: LocalScope; classIds: string[] }) => {
    if (a.scope === "SCHOOL_WIDE") return "toàn trường";
    const names = classes.filter((c) => a.classIds.includes(c.id)).map((c) => c.className);
    return names.length ? `lớp ${names.join(", ")}` : `${a.classIds.length} lớp`;
  };

  // Events the character is linked to (saved links, or the one picked for a new character), to compare audiences.
  const linkedQuery = useCharacterContexts(kind === "CHARACTER" ? item?.id : undefined);
  const linkedEvents: LocalItem[] =
    kind !== "CHARACTER" ? [] : item ? (linkedQuery.data ?? []) : contexts.filter((c) => c.id === form.chr.contextId);
  const linkedReady = kind === "CHARACTER" && (!item || linkedQuery.isSuccess);
  /**
   * A character linked to events is seen by exactly their students (one event: the same audience; several: all of
   * them together). It is not picked by hand: it changes with the events, so the two never drift apart.
   */
  const lockedAudience = linkedReady && linkedEvents.length ? audienceOfContexts(linkedEvents) : null;
  /** The form as it is saved: a linked character's audience is the one of its events. */
  // Same audience in another class order is left as it is, so the form does not look unsaved.
  const effectiveForm: FormState =
    lockedAudience && !sameAudience(lockedAudience, { scope: form.scope, classIds: form.classIds })
      ? { ...form, scope: lockedAudience.scope, classIds: lockedAudience.classIds }
      : form;
  const gaps = linkedReady && linkedEvents.length ? audienceGaps({ scope: effectiveForm.scope, classIds: effectiveForm.classIds }, linkedEvents) : null;

  /**
   * New character: picking its event also sets who sees it, the same students as the event (the teacher can still
   * change it below).
   */
  const pickContext = (contextId: string) => {
    const target = audienceOfContexts(contexts.filter((c) => c.id === contextId));
    setForm((f) => ({ ...f, chr: { ...f.chr, contextId }, ...(target ? { scope: target.scope, classIds: target.classIds } : {}) }));
    if (target && !sameAudience(target, { scope: form.scope, classIds: form.classIds })) {
      toast.info(`Học sinh thấy nhân vật: ${describeAudience(target)}`, { description: "Đã chỉnh theo sự kiện lịch sử vừa chọn." });
    }
  };

  /**
   * Saved character, after a new link: its audience follows its events right away and is saved, so it is never
   * seen by students who see none of them (e.g. a school-wide character whose only event is for 10A1).
   */
  const followLinkedEvents = async (linkedContexts: LocalItem[]) => {
    if (!item) return;
    const target = audienceOfContexts(linkedContexts);
    const current = { scope: item.contentScope, classIds: item.classIds ?? [] };
    if (!target || sameAudience(target, current)) {
      toast.success("Đã liên kết sự kiện lịch sử");
      return;
    }
    try {
      await mutations.updateCharacter.mutateAsync({
        id: item.id,
        payload: { contentScope: target.scope, classIds: target.classIds },
      });
      // Only the sharing part changes: other unsaved edits in the form stay unsaved.
      const withTarget = <T extends { scope: LocalScope; classIds: string[] }>(f: T): T => ({ ...f, scope: target.scope, classIds: target.classIds });
      setForm(withTarget);
      setSavedForm((saved) => JSON.stringify(withTarget(JSON.parse(saved) as FormState)));
      toast.success(`Đã liên kết. Học sinh thấy nhân vật: ${describeAudience(target)}`, {
        description: "Phạm vi nhân vật đã chỉnh theo các sự kiện lịch sử nó tham gia.",
      });
    } catch (error) {
      toast.error(apiErrorMessage(error, "Đã liên kết, nhưng chưa chỉnh được phạm vi nhân vật. Hãy chỉnh ở mục Lớp được xem."));
    }
  };

  /**
   * Saving an event whose audience changed: the teacher's characters linked to it follow (each one: the students of
   * all its events together). Done around the event's own save so a published story never loses a speaker on the way:
   * first each character reaches both the old and the new students, then the event changes, then the character
   * narrows to its final audience.
   */
  const saveContextWithCharacters = async (ctx: LocalItem, saveContext: () => Promise<LocalItem>) => {
    const before = { scope: ctx.contentScope, classIds: ctx.classIds ?? [] };
    const after = { scope: effectiveForm.scope, classIds: effectiveForm.classIds };
    if (sameAudience(before, after)) return saveContext();

    const pool = await localContentService.list("CHARACTER", { page: 1, size: 200 }).catch(() => null);
    const linked = (pool?.items ?? []).filter((c) => c.contextIds?.includes(ctx.id));
    const mine = linked.filter((c) => !myUid || c.createdBy?.uid === myUid);
    const others = linked.filter((c) => !mine.includes(c));
    const plans = await Promise.all(
      mine.map(async (c) => {
        const events = await localContentService.listCharacterContexts(c.id).catch(() => [] as LocalItem[]);
        const withEvent = (a: typeof after) => events.map((e) => (e.id === ctx.id ? { ...e, contentScope: a.scope, classIds: a.classIds } : e));
        return {
          character: c,
          current: { scope: c.contentScope, classIds: c.classIds ?? [] },
          bridge: audienceOfContexts([...withEvent(before), ...withEvent(after)]),
          final: audienceOfContexts(withEvent(after)),
        };
      }),
    );
    const failed: string[] = [];
    const setAudience = async (c: LocalItem, a: typeof after) => {
      try {
        await mutations.updateCharacter.mutateAsync({ id: c.id, payload: { contentScope: a.scope, classIds: a.classIds } });
      } catch {
        if (!failed.includes(c.name)) failed.push(c.name);
      }
    };
    for (const p of plans) if (p.bridge && !sameAudience(p.bridge, p.current)) await setAudience(p.character, p.bridge);
    const saved = await saveContext();
    for (const p of plans) {
      const from = p.bridge && !sameAudience(p.bridge, p.current) ? p.bridge : p.current;
      if (p.final && !sameAudience(p.final, from)) await setAudience(p.character, p.final);
    }
    const followed = plans.filter((p) => p.final && !sameAudience(p.final, p.current) && !failed.includes(p.character.name));
    if (followed.length) toast.success(`Nhân vật cũng đổi theo: ${followed.map((p) => p.character.name).join(", ")}`);
    if (failed.length) toast.error(`Chưa đổi được phạm vi của ${failed.join(", ")}`, { description: "Mở nhân vật đó và bấm Lưu để đồng bộ với sự kiện." });
    if (others.length)
      toast.warning(`Nhân vật của thầy cô khác chưa đổi theo: ${others.map((c) => c.name).join(", ")}`, {
        description: "Chỉ người soạn mới đổi được phạm vi nhân vật đó.",
      });
    return saved;
  };

  /** `publish`: create → published or draft; edit → true publishes, undefined keeps the current status. */
  /** True when it saved. */
  const save = async (publish?: boolean): Promise<boolean> => {
    setShowErrors(true);
    const found = Object.entries(validate(kind, effectiveForm)).find(([, v]) => v);
    if (found) {
      setTab(FIELD_TAB[found[0]] ?? "basic");
      toast.error(found[1]);
      return false;
    }
    if (documentBlock) {
      goTo("rag");
      toast.error("Tài liệu chưa sẵn sàng", { description: documentBlock });
      return false;
    }
    const submitted = JSON.stringify(effectiveForm);
    try {
      let saved: LocalItem;
      if (kind === "CONTEXT") {
        saved = item
          ? await saveContextWithCharacters(item, () =>
              mutations.updateContext.mutateAsync({ id: item.id, payload: contextPayload(effectiveForm, publish) }),
            )
          : await mutations.createContext.mutateAsync(contextPayload(effectiveForm, !!publish));
      } else {
        saved = item
          ? await mutations.updateCharacter.mutateAsync({ id: item.id, payload: characterPayload(effectiveForm, item, publish) })
          : await mutations.createCharacter.mutateAsync(characterPayload(effectiveForm, undefined, !!publish));
      }
      if (!item)
        toast.success(`Đã tạo “${saved.name}”`, {
          description: publish
            ? "Học sinh các lớp bạn chọn đã thấy nội dung này. Có thể bổ sung bản đồ, lược đồ, kịch bản ngay bên dưới."
            : "Đang là bản nháp, học sinh chưa thấy. Bật Xuất bản ở đầu trang khi đã sẵn sàng.",
        });
      else if (publish) toast.success(`Đã xuất bản “${saved.name}”`, { description: "Học sinh các lớp bạn chọn đã thấy nội dung này." });
      else toast.success("Đã lưu thay đổi");
      if (!item && pendingDoc) {
        try {
          await localContentService.addDocument(kind, saved.id, pendingDoc);
        } catch {
          toast.warning(`Đã tạo ${label}, nhưng tài liệu chưa lưu được`, { description: "Thêm lại ở mục Tài liệu." });
        }
      }
      if (!item) router.replace(ROUTES.TEACHING.LOCAL_EDIT(saved.id, kind));
      else {
        setShowErrors(false);
        setForm(effectiveForm);
        setSavedForm(submitted);
        if (pendingDoc) {
          try {
            await addDocument.mutateAsync(pendingDoc);
            setPendingDoc(null);
            setDocPanelNonce((n) => n + 1);
          } catch (error) {
            // The panel keeps the document, so "Lưu thay đổi" can be pressed again.
            toast.error(apiErrorMessage(error, "Không thêm được tài liệu. Vui lòng thử lại."));
            return false;
          }
        }
      }
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không lưu được nội dung. Vui lòng thử lại."));
      return false;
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
      setDeleteOpen(false);
      toast.success(`Đã chuyển “${item.name}” vào thùng rác`);
      router.push(`${ROUTES.TEACHING.LOCAL}?kind=${kind}`);
    } catch (error) {
      setDeleteOpen(false);
      // Already in the trash (a second click, another tab): nothing left to do but leave.
      if (apiErrorStatus(error) === 404) {
        toast.info(`“${item.name}” đã được xóa trước đó`);
        router.push(`${ROUTES.TEACHING.LOCAL}?kind=${kind}`);
        return;
      }
      toast.error(apiErrorMessage(error, "Không xóa được nội dung. Vui lòng thử lại."));
    }
  };

  if (item && readOnly) return <LocalReadOnlyView kind={kind} item={item} myUid={myUid} />;

  const contextOptions = [{ value: NONE, label: "Không liên kết" }, ...contexts.map((c) => ({ value: c.id, label: c.name }))];
  const sharingDirty = !!item && (effectiveForm.scope !== item.contentScope || effectiveForm.classIds.join() !== (item.classIds ?? []).join());

  const label = LOCAL_KIND_LABELS[kind].toLowerCase();
  const name = kind === "CONTEXT" ? form.ctx.name : form.chr.name;
  const imageUrl = (kind === "CONTEXT" ? form.ctx.imageUrl : form.chr.imageUrl).trim();
  const classNames = classes.filter((c) => form.classIds.includes(c.id)).map((c) => c.className);
  const audience = form.scope === "SCHOOL_WIDE" ? "Toàn trường" : classNames.length ? `Lớp ${classNames.join(", ")}` : "Chưa chọn lớp";
  const storyChecked = kind === "CHARACTER" && !!item;
  const hideChecked = () => (storyChecked ? void cascade.guard([item!.id], "ẩn", () => void hide()) : void hide());
  // Only a scope / class change can hide the character from a story's students.
  // A published story goes back to draft only when the character stops reaching its event's students: widening the
  // audience never does. Until the links have loaded, every story of the character is assumed to be at risk.
  const missedIds = gaps ? new Set(gaps.missed.map((e) => e.id)) : null;
  const saveChecked = (publish?: boolean) =>
    storyChecked && sharingDirty && (!missedIds || missedIds.size > 0)
      ? void cascade.guard([item!.id], "lưu", () => void save(publish), missedIds ? (u) => missedIds.has(u.contextId) : undefined)
      : void save(publish);

  // Uploads only fill the form: say which button at the bottom keeps them (it differs between create and edit).
  const saveHint = !item ? `Ảnh sẽ được lưu khi bấm «Tạo ${label}» ở cuối trang.` : "Bấm «Lưu thay đổi» ở cuối trang để cập nhật.";
  /** Unsaved form changes: lights "Lưu thay đổi"; links to the full-screen story editor ask before leaving them. */
  // A linked character still out of line with its events counts as unsaved: saving puts it in line.
  const formDirty = JSON.stringify(effectiveForm) !== savedForm || (!!item && (!!pendingDoc || !!documentBlock));
  // Editing only saves: the status stays as it is (publishing / hiding is the header switch, which also saves).
  const saveButton = (
    <button type="button" className="btn-crimson disabled:opacity-50" onClick={() => saveChecked()} disabled={busy || !formDirty}>
      {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : formDirty ? <Save className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
      {saving ? "Đang lưu..." : formDirty ? "Lưu thay đổi" : "Đã lưu"}
    </button>
  );

  const actions = !item ? (
    // Creating publishes to the classes picked in "Người xem", unless the header switch was turned off (draft).
    <button type="button" className="btn-crimson disabled:opacity-60" onClick={() => saveChecked(publishOnCreate)} disabled={busy}>
      {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
      {saving ? "Đang tạo..." : `Tạo ${label}`}
    </button>
  ) : (
    saveButton
  );

  const sectionNo = (t: Tab) => tabs.indexOf(t) + 1;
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
    ? ""
    : state === "PUBLISHED"
      ? `Đang hiển thị cho học sinh · cập nhật ${formatDate(item.updatedAt)}`
      : state === "HIDDEN"
        ? "Đang ẩn với học sinh · bật Xuất bản ở đầu trang để hiện lại"
        : "Bản nháp · bật Xuất bản ở đầu trang khi sẵn sàng";

  // Pieces shared by the two layouts below.
  const headerRow = (
    <>
          <Link
            href={`${ROUTES.TEACHING.LOCAL}?kind=${kind}`}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-content-muted transition-colors hover:bg-[var(--status-neutral-bg)] hover:text-content-heading"
            aria-label="Về Soạn tư liệu"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <div className={cn("relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden bg-[var(--status-neutral-bg)] text-content-muted", kind === "CONTEXT" ? "rounded-lg" : "rounded-full")}>
            {isValidUrl(imageUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element -- uploaded to the school storage
              <img referrerPolicy="no-referrer" src={imageUrl} alt="" className="h-full w-full object-cover" />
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
                  audience={form.scope === "SCHOOL_WIDE" ? "cả trường" : "học sinh các lớp được chọn"}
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
                    audience={form.scope === "SCHOOL_WIDE" ? "cả trường" : "học sinh các lớp được chọn"}
                    onPublish={() => saveChecked(true)}
                    unsavedChanges={formDirty}
                    // Hiding only changes the status; with "Lưu luôn" ticked the edits are saved first.
                    onUnpublish={(opts) => (opts?.saveChanges ? void save().then((ok) => ok && hideChecked()) : hideChecked())}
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
              <span aria-hidden="true">·</span>
              <ContentStatus items={checklist} onGo={goTo} />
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
              itemId={item?.id}
              saveHint={saveHint}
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
                <DocumentsPanel
                  kind={kind}
                  itemId={item.id}
                  canEdit={isMine}
                  myUid={myUid}
                  newDocument={
                    <PendingDocumentsPanel key={docPanelNonce} kind={kind} itemId={item.id} saveLabel="Lưu thay đổi" onChange={setPendingDoc} onBlockChange={setDocumentBlock} />
                  }
                />
              ) : (
                <PendingDocumentsPanel kind={kind} saveLabel={`Tạo ${label}`} onChange={setPendingDoc} onBlockChange={setDocumentBlock} />
              )}
            </StaffFormSection>
          )}

          {kind === "CHARACTER" && (
            <StaffFormSection id="context" index={sectionNo("context")} title={TAB_LABEL.context}>
              {item ? (
                // Saved character: links are managed one by one through the link API.
                <LinkedContextsPanel characterId={item.id} canEdit={isMine} onLinked={(linked) => void followLinkedEvents(linked)} />
              ) : (
                <Field label="Sự kiện lịch sử liên kết" hint="Sự kiện lịch sử bạn soạn hoặc sự kiện lịch sử toàn trường của đồng nghiệp. Học sinh thấy nhân vật sẽ theo sự kiện này. Lưu nhân vật xong có thể liên kết thêm.">
                  <StaffFormSelect value={form.chr.contextId} onValueChange={pickContext} options={contextOptions} className="w-full" />
                </Field>
              )}
            </StaffFormSection>
          )}

          <StaffFormSection id="classes" index={sectionNo("classes")} title={TAB_LABEL.classes} hasError={tabHasError("classes")}>
            <SharingPanel
              locked={
                lockedAudience
                  ? {
                      who: describeAudience(lockedAudience),
                      events: linkedEvents.map((e) => e.name),
                      outOfLine: !!item && sharingDirty,
                    }
                  : undefined
              }
              scope={effectiveForm.scope}
              classIds={effectiveForm.classIds}
              // A new event can only go to classes that are not archived.
              classes={kind === "CONTEXT" && !item ? classes.filter((c) => c.status !== "ARCHIVED") : classes}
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
          description={`“${item.name}” cùng các dữ liệu con (tài liệu, bộ đề, phiên chat, bài tập đang giao) sẽ được chuyển vào thùng rác, học sinh không còn thấy. Có thể khôi phục trong Thùng rác của Kho tư liệu.`}
          confirmLabel="Xóa"
          // Busy while the delete runs, so a second click cannot send a second DELETE.
          isPending={mutations.remove.isPending}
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
          {/* Drag its right edge to share the width with the test chat, like the sidebar (remembered per browser). */}
          <div className="relative flex w-[600px] shrink-0 flex-col border-r border-[var(--card-light-border)]" style={{ width: formResize.width }}>
            {formResize.handle}
            <div className="shrink-0 border-b border-[var(--card-light-border)] px-6">
              {/* Wraps instead of scrolling: with a hidden scrollbar the last tab was cut ("6. Người xe") with no hint. */}
              <TabsList className="flex h-auto min-h-11 w-full flex-wrap justify-start gap-x-6 gap-y-0 px-1 py-0 [&>button]:h-11 [&>button]:px-1 [&>button]:text-[13px]">
                {tabItems}
              </TabsList>
            </div>
            {/* The section tabs follow this box's scroll (its own scroll container, like the Content Admin's). */}
            <div ref={topRef} className="min-h-0 flex-1 space-y-8 overflow-y-auto px-6 pb-10 pt-6">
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
      <UnsavedChangesGuard dirty={isMine && formDirty && !busy} />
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
        {/* ── Right: cover, pinned under the sticky header (the content status is in the header) ── */}
        <aside className="space-y-4 lg:sticky lg:top-[124px]">
          <div className={cn("overflow-hidden rounded-sm bg-[var(--bg-deep)]", kind === "CONTEXT" ? "aspect-video" : "mx-auto aspect-[3/4] w-2/3")}>
            {isValidUrl(imageUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element -- uploaded to the school storage
              <img referrerPolicy="no-referrer" src={imageUrl} alt={name || LOCAL_KIND_LABELS[kind]} className="h-full w-full object-cover" />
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
/**
 * The content status in the page header, beside "Học sinh thấy": "Đủ nội dung 4/4", or what is still missing.
 * A click opens the first missing part; the tooltip lists every part.
 */
function ContentStatus({ items, onGo }: { items: { label: string; done: boolean; tab: Tab }[]; onGo: (tab: Tab) => void }) {
  const missing = items.filter((c) => !c.done);
  const done = items.length - missing.length;
  const title = items.map((c) => `${c.done ? "✓" : "!"} ${c.label}`).join("\n");
  return (
    <button
      type="button"
      onClick={() => onGo((missing[0] ?? items[0]).tab)}
      title={title}
      className={cn(
        "inline-flex min-w-0 items-center gap-1 truncate rounded-full px-1.5 font-semibold hover:underline",
        missing.length ? "text-[var(--status-warning)]" : "text-[var(--status-success)]",
      )}
    >
      {missing.length ? <CircleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span className="truncate">
        {missing.length ? `Còn thiếu: ${missing.map((c) => c.label).join(", ")} (${done}/${items.length})` : `Đủ nội dung ${done}/${items.length}`}
      </span>
    </button>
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
      <Link href={`${ROUTES.TEACHING.LOCAL}?kind=${kind}`} className="archive-link text-sm">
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
  locked,
  scope,
  classIds,
  classes,
  lockedClasses,
  dirty,
  error,
  onChange,
}: {
  /** A character linked to events: its audience is theirs and is not picked here. */
  locked?: { who: string; events: string[]; outOfLine: boolean };
  scope: LocalScope;
  classIds: string[];
  classes: { id: string; className: string; classCode: string }[];
  lockedClasses: boolean;
  dirty: boolean;
  error: string | null;
  onChange: (patch: Partial<Pick<FormState, "scope" | "classIds">>) => void;
}) {
  const wide = scope === "SCHOOL_WIDE";
  if (locked) {
    return (
      <section aria-label="Ai thấy nội dung này" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13.5px] font-semibold text-content-heading">Học sinh thấy</p>
          {dirty && <span className="text-xs font-semibold text-[var(--accent-gold)]">Chưa lưu</span>}
        </div>
        <div className="flex items-start gap-3 rounded-lg border border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)] p-3">
          {wide ? (
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[var(--men-lam)]" aria-hidden="true" />
          ) : (
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
          )}
          <span>
            <span className="block text-sm font-semibold text-content-heading first-letter:uppercase">{locked.who}</span>
            <span className="block text-xs text-content-muted">
              Theo sự kiện lịch sử {locked.events.map((e) => `“${e}”`).join(", ")}. Muốn đổi, hãy đổi phạm vi ở sự kiện lịch sử: nhân vật
              sẽ đổi theo.
            </span>
          </span>
        </div>
        {locked.outOfLine && (
          <p role="status" className="rounded-sm border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-xs text-[var(--status-warning)]">
            Phạm vi đang lưu của nhân vật khác với sự kiện lịch sử. Bấm «Lưu thay đổi» để đồng bộ.
          </p>
        )}
      </section>
    );
  }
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

/** The "Media" section: each file is uploaded right under its own preview (cover and video / portrait card). */
function EditorPreview({
  kind,
  form,
  err,
  image,
  video,
  itemId,
  saveHint,
}: {
  kind: LocalKind;
  form: FormState;
  err: ErrFn;
  image: UrlSlot;
  video?: UrlSlot;
  /** What to press so an upload is kept. */
  saveHint: string;
  /** Saved item: a context's video goes straight to it (old file replaced); a character's call portrait needs it. */
  itemId?: string;
}) {
  const img = image.value.trim();
  const hasImg = isValidUrl(img);
  const videoUrl = video?.value.trim() ?? "";
  const youtube = videoUrl ? getYouTubeEmbedUrl(videoUrl) : null;
  // The form is already a card: each medium is a label, its picture and its buttons, not a box inside the box.
  const frame = "relative aspect-video overflow-hidden rounded-sm bg-[var(--bg-deep)]";
  const head = "text-sm font-semibold text-content-heading";
  const empty = "flex h-full flex-col items-center justify-center gap-1 px-4 text-center text-xs text-content-muted";
  const foot = "space-y-2";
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

  const imageActions = (
    <>
      {/* Chi tai anh len (khong dan link ngoai): anh nam tren kho cua he thong. */}
      <div className="flex flex-wrap gap-2">
        <UploadButton
          label={img ? "Đổi ảnh" : "Tải ảnh lên"}
          accept="image/png,image/jpeg,image/webp"
          maxMb={IMAGE_MAX_MB}
          upload={(file, onProgress) => localContentService.uploadImage(file, onProgress)}
          onUploaded={image.onChange}
          savedHint={saveHint}
        />
        {img && (
          <button type="button" className="btn-line shrink-0 text-[var(--accent-danger)]" onClick={() => image.onChange("")}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Bỏ
          </button>
        )}
      </div>
      <p className="text-xs text-content-muted">PNG, JPG, WEBP · <span className="whitespace-nowrap">tối đa {IMAGE_MAX_MB} MB</span></p>
      {err(image.errKey) && (
        <p className="text-xs font-medium text-[var(--accent-danger)]" role="alert">
          {err(image.errKey)}
        </p>
      )}
    </>
  );
  const imageControls = <div className={foot}>{imageActions}</div>;

  return (
    <div className="space-y-4">
      {kind === "CONTEXT" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-2.5">
            <p className={head}>{image.label}</p>
            <div className={frame}>
              {hasImg ? (
                // eslint-disable-next-line @next/next/no-img-element -- uploaded to the system's storage
                <img referrerPolicy="no-referrer" src={img} alt={form.ctx.name || "Ảnh sự kiện lịch sử"} className="h-full w-full object-contain" />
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
            <div className="min-w-0 space-y-2.5">
              <p className={head}>{video.label}</p>
              <div className={frame}>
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
                    // A saved context gets its video straight away; a new one keeps it once created.
                    savedHint={itemId ? "Video đã được lưu vào sự kiện lịch sử." : saveHint.replace("Ảnh", "Video")}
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
                <p className="text-xs text-content-muted">MP4, WEBM, OGG, MOV · <span className="whitespace-nowrap">tối đa {VIDEO_MAX_MB} MB</span></p>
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
        {/* Picture on the left, what it is for and its buttons on the right (a lone 220px column left the rest empty). */}
        <div className="flex flex-col gap-4 sm:flex-row sm:gap-5">
            <div className="relative aspect-[3/4] w-full shrink-0 overflow-hidden rounded-sm bg-[var(--bg-deep)] sm:w-48">
              {hasImg ? (
                // eslint-disable-next-line @next/next/no-img-element -- uploaded to the system's storage
                <img referrerPolicy="no-referrer" src={img} alt={form.chr.name || "Ảnh nhân vật"} className="h-full w-full object-cover" />
              ) : (
                <div className={empty}>
                  <ImageIcon className="h-5 w-5" aria-hidden="true" />
                  Chưa có ảnh
                </div>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div>
                <p className="text-sm font-semibold text-content-heading">Ảnh nhân vật</p>
                <p className="mt-1 text-xs leading-5 text-content-muted">
                  Ảnh dọc (tỉ lệ 3:4) hiện trên thẻ nhân vật, trong trò chuyện và khi gọi video. Nên chọn ảnh rõ mặt, nhân vật ở
                  giữa khung.
                </p>
              </div>
              <div className="mt-auto space-y-2">{imageActions}</div>
            </div>
        </div>
        {/* Same animated call portrait as the Content Admin's: school characters are characters too, so the same
            settings API applies. It needs the saved character and its uploaded image. */}
        {itemId ? (
          <PortraitSettingsEditor characterId={itemId} imageUrl={hasImg ? img : undefined} />
        ) : (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-4">
            <p className="text-sm font-semibold text-content-heading">Chân dung động khi gọi video</p>
            <p className="mt-1 text-xs leading-5 text-content-muted">
              Khi gọi video, ảnh nhân vật sẽ nhép miệng, chớp mắt và cử động đầu theo giọng nói. Sau khi bấm <b>Tạo nhân vật</b>, hệ
              thống tự nhận diện khuôn mặt từ ảnh và dùng thiết lập mặc định (độ mở miệng và khung hình 100%). Bạn tinh chỉnh và bấm
              <b> Thử nói</b> ngay tại đây sau khi tạo.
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
const ERA_OPTIONS = (LOCAL_ERA_OPTIONS as { value: LocalEra; label: string }[]).map((o) => ({ ...o, label: eraOptionLabel(o.value, o.label) }));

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

const IMAGE_MAX_MB = 10;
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
  savedHint,
}: {
  label: string;
  accept: string;
  maxMb: number;
  upload: (file: File, onProgress: (p: number) => void) => Promise<string>;
  onUploaded: (url: string) => void;
  disabled?: boolean;
  /** Shown under "Đã tải lên": what keeps the file. */
  savedHint?: string;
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
      toast.success("Đã tải lên", { description: savedHint });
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

/** The document written or read from a PDF: saved right after the item itself (documents hang off the item). */
export type PendingDoc = { title: string; content: string; type: "TEXT" | "PDF" };

/**
 * Create and edit, same as the Content Admin's pages: the panel has no button of its own. Whatever is written, or
 * read from a PDF, is saved with the page's "Tạo" / "Lưu thay đổi" button.
 */
function PendingDocumentsPanel({
  kind,
  itemId,
  saveLabel,
  onChange,
  onBlockChange,
}: {
  kind: LocalKind;
  itemId?: string;
  saveLabel: string;
  onChange: (doc: PendingDoc | null) => void;
  onBlockChange: (reason: string | null) => void;
}) {
  return (
    <div className="space-y-3">
      {!itemId && <p className="text-sm text-content-muted">AI trả lời dựa trên tài liệu này.</p>}
      <NewDocumentPanel
        deferred
        saveLabel={saveLabel}
        onBlockChange={onBlockChange}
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
        onExtractPdf={extractLocalPdf(kind, itemId)}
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

function DocumentsPanel({
  kind,
  itemId,
  canEdit,
  myUid,
  newDocument,
}: {
  kind: LocalKind;
  itemId: string;
  canEdit: boolean;
  myUid?: string;
  /** "Tài liệu mới" panel; its document is saved by the page. */
  newDocument?: React.ReactNode;
}) {
  const docs = useLocalDocuments(kind, itemId);
  const { update, remove } = useLocalDocumentMutations(kind, itemId);
  /** Document being edited in the form. */
  const [editingId, setEditingId] = React.useState<string | null>(null);

  /** PDF → the backend extracts the text and sends it to the AI (title defaults to the file name). */
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");
  const [fileUrl, setFileUrl] = React.useState("");
  const [type, setType] = React.useState<LocalDocumentType>("TEXT");
  const [showErrors, setShowErrors] = React.useState(false);
  const [deleting, setDeleting] = React.useState<{ id: string; title: string } | null>(null);
  /** Document opened in full (title, whole text the AI reads, source). */
  const [viewing, setViewing] = React.useState<LocalDocument | null>(null);

  const titleErr = showErrors && (title.trim().length < 3 || title.trim().length > 255) ? "Tiêu đề từ 3 đến 255 ký tự" : null;
  const contentErr = showErrors && content.trim().length < 10 ? "Nội dung ít nhất 10 ký tự" : null;

  const submit = async () => {
    setShowErrors(true);
    if (!editingId || title.trim().length < 3 || title.trim().length > 255 || content.trim().length < 10) return;
    try {
      const payload = { title: title.trim(), content: content.trim(), fileUrl: fileUrl.trim() || undefined, type };
      await update.mutateAsync({ docId: editingId, payload });
      toast.success("Đã cập nhật tài liệu", { description: "AI đọc lại tài liệu ở chế độ nền." });
      setEditingId(null);
      setTitle("");
      setContent("");
      setFileUrl("");
      setType("TEXT");
      setShowErrors(false);
      setOpen(false);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không cập nhật được tài liệu. Vui lòng thử lại."));
    }
  };

  const list = docs.data ?? [];

  return (
    <section className="space-y-4">
      {/* Inside the "Tài liệu" form section: a small lead line, not a second page-size heading. */}
      <p className="text-sm text-content-muted">
        <span className="font-semibold text-content-heading">{list.length} tài liệu cho AI</span> · Tư liệu tham khảo giúp AI trả lời
        chính xác hơn khi học sinh hỏi về nội dung này.
      </p>

      {canEdit && newDocument}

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
            <button type="button" className="btn-crimson disabled:opacity-60" onClick={submit} disabled={update.isPending}>
              {update.isPending ? "Đang lưu..." : "Cập nhật tài liệu này"}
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
        <ul className="divide-y divide-[var(--border-default)] border-t border-border-card">
          {list.map((d) => (
            <li key={d.docId} className="flex items-start gap-3 py-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setViewing(d)}
                  className="text-left text-sm [overflow-wrap:anywhere] font-semibold text-content-heading underline-offset-2 hover:underline"
                >
                  {d.title}
                </button>
                <p className="line-clamp-2 text-xs text-content-muted">{d.content}</p>
                <p className="mt-1 text-xs text-content-muted">
                  {d.userName ?? "—"} · {formatDate(d.uploadDate)}
                  {/* An uploaded PDF keeps only its file name here, not a link. */}
                  {d.fileUrl && /^https?:\/\//i.test(d.fileUrl) && (
                    <>
                      {" · "}
                      <a href={d.fileUrl} target="_blank" rel="noreferrer" className="archive-link">
                        Nguồn
                      </a>
                    </>
                  )}
                </p>
              </div>
              <div className="flex shrink-0">
                <IconAction label={`Xem tài liệu ${d.title}`} onClick={() => setViewing(d)}>
                  <Eye className="h-4 w-4" aria-hidden="true" />
                </IconAction>
              {d.uid === myUid && (
                <>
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
                </>
              )}
              </div>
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

      <StaffDocumentDetailDialog
        open={!!viewing}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing?.title ?? ""}
        content={viewing?.content ?? ""}
        meta={
          viewing ? (
            <p className="text-xs text-content-muted">
              {viewing.userName ?? "—"} · {formatDate(viewing.uploadDate)} · Nội dung AI đọc khi học sinh hỏi
            </p>
          ) : null
        }
        emptyContentMessage="Tài liệu chưa có nội dung."
      />
    </section>
  );
}
