"use client";

// Lam mot bai duoc giao: GET /student/assignments/{id}, POST .../start, POST .../submit (API that).
// - QUIZ_TEST: chay ngay trong trang + xem lai dap an chi tiet ngay sau khi nop.
// - CONTEXT_READING: mo truc tiep EventDetailModal (ca Global lan Local Context) kem AssignmentWorkBar tien do & nop bai.
// - AI_CHAT_ROLEPLAY: mo trang chat kem ?assignmentId= de co thanh tien do, tao phien moi sach va nop ngay tai cho.
import * as React from "react";
import { QuizSessionSkeleton } from "@/components/quiz/QuizSessionSkeleton";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Info,
  ListChecks,
  Loader2,
  Map as MapIcon,
  Play,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { Mascot } from "@/components/mascot/Mascot";
import { toast } from "sonner";
import { EmptyState } from "@/components/ui/empty-state";
import { EventDetailModal } from "@/components/event/event-detail-drawer";
import { BattleMapEditor } from "@/components/historical-map/BattleMapEditor";
import { BattleMapCompareView } from "@/components/historical-map/BattleMapCompareView";
import { practiceStepTargets, toPracticeMap } from "@/components/historical-map/battle-map-practice";
import { isGradableMap, isScoredSymbol, type BattleMapScore } from "@/components/historical-map/battle-map-scoring";
import { isBattleMap, type BattleMap } from "@/components/historical-map/battle-map.types";
import { StoryPlayer, type StoryProgressSnapshot } from "@/components/story/player/story-player";
import { registerCharacters } from "@/features/story/story-assets";
import { toStoryCharacter } from "@/features/story/story-repo";
import { isPlayableScript, isStoryScript } from "@/features/story/story-script";
import { localContextAsEvent } from "@/components/saas/local-context-story";
import { Panel, SaasShell } from "@/components/saas/saas-ui";
import {
  AssignmentWorkBar,
  countCompletedChatTurns,
} from "@/components/saas/assignment-work-bar";
import {
  useAssignmentAntiCheat,
  useCourseraReadingTimer,
} from "@/features/saas/use-assignment-anti-cheat";
import { QuizResultPage } from "@/components/quiz/QuizResultPage";
import { QuizSessionPage } from "@/components/quiz/QuizSessionPage";
import {
  AssignmentListSkeleton,
  AssignmentLoadError,
  AssignmentTypeBadge,
  DueLine,
  ScoreChip,
  SubmissionStatusBadge,
  formatDateTime,
  formatScore,
  formatSeconds,
  isDone,
  parseLocal,
  requirementText,
  targetHref,
} from "@/components/saas/student-assignment-card";
import { ROUTES } from "@/constants/routes";
import { AssignmentScenarioPicker } from "@/components/saas/assignment-scenario-picker";
import { useChatScenarios } from "@/features/chat/hooks";
import { useEventDetail } from "@/features/events/hooks";
import { useRole } from "@/features/auth/usePermission";
import {
  useQuizDetail,
  useStartQuiz,
  useSubmitQuiz,
} from "@/features/quiz/hooks";
import { clearQuizProgress, loadQuizProgress } from "@/features/quiz/progress-storage";
import {
  isAnswerComplete,
  toAnswerPayload,
  type AnswerData,
} from "@/features/quiz/question-data";
import {
  useMyAssignment,
  useStartAssignment,
  useSubmitAssignment,
} from "@/features/saas/hooks-assignment-api";
import { apiErrorMessage, apiErrorStatus } from "@/features/saas/hooks-api";
import { useStudentLocalContent, useStudentLocalItem } from "@/features/saas/hooks-local-content";
import {
  assignmentService,
  type StudentAssignment,
  type SubmitAssignmentPayload,
} from "@/services/assignment.service";
import { characterService, type Character } from "@/services/character.service";
import { chatService, type ChatScenario, type ChatSession, type ExamProgress } from "@/services/chat.service";
import {
  quizService,
  type QuizQuestion,
  type QuizResult,
  type SubmitQuizResponse,
} from "@/services/quiz.service";

/** Học sinh làm một bài được giao (Role Matrix row 17). */
export default function MyAssignmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const role = useRole();
  // Dang lam bai kiem tra: an tieu de trang de cau hoi len sat dau trang.
  const [takingQuiz, setTakingQuiz] = React.useState(false);

  return (
    <SaasShell
      variant="app"
      title="Làm bài tập"
      description="Điểm được tự chấm khi bạn nộp bài."
      hideHeading={takingQuiz}
    >
      {role === "SCHOOL_STUDENT" ? (
        <AssignmentDetail
          id={id}
          takingQuiz={takingQuiz}
          setTakingQuiz={setTakingQuiz}
        />
      ) : (
        <EmptyState
          title="Trang dành cho học sinh"
          description="Chỉ tài khoản học sinh của trường mới làm được bài tập được giao."
        />
      )}
    </SaasShell>
  );
}

const back = (
  <Link href={ROUTES.MY_ASSIGNMENTS} className="archive-link">
    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Bài tập được giao
  </Link>
);

function AssignmentDetail({
  id,
  takingQuiz,
  setTakingQuiz,
}: {
  id: string;
  takingQuiz: boolean;
  setTakingQuiz: (v: boolean) => void;
}) {
  const router = useRouter();
  const { data: a, isLoading, isError, error, refetch } = useMyAssignment(id);
  const submit = useSubmitAssignment();
  const [readingModalOpen, setReadingModalOpen] = React.useState(false);
  const [mapChallengeOpen, setMapChallengeOpen] = React.useState(false);
  const [mapCompareResult, setMapCompareResult] = React.useState<{
    attempt: BattleMap;
    score: BattleMapScore;
  } | null>(null);
  const [storyModalOpen, setStoryModalOpen] = React.useState(false);
  const [storyProgress, setStoryProgress] = React.useState<StoryProgressSnapshot>({
    visitedNodeIds: [],
    quizAnswers: {},
    reachedEnd: false,
    nodeId: null,
  });

  const isReading = a?.assignmentType === "CONTEXT_READING";
  const isMapMemory = a?.assignmentType === "BATTLE_MAP_MEMORY";
  const isVisualNovel = a?.assignmentType === "VISUAL_NOVEL_READING";
  const needsContext = isReading || isMapMemory || isVisualNovel;

  const done = a ? isDone(a.submissionStatus) : false;
  const open = !!a && !done && a.submissionStatus !== "EXEMPTED";
  const inProgressReading = isReading && open && a.submissionStatus !== "NOT_STARTED";
  const inProgressVisualNovel = isVisualNovel && open && a.submissionStatus !== "NOT_STARTED";
  const inProgressMap = isMapMemory && open && a.submissionStatus !== "NOT_STARTED";

  // Check school local context first; fall back to global event catalogue if not a local item.
  const localContext = useStudentLocalItem(
    needsContext ? "CONTEXT" : null,
    a?.targetId ?? "",
  );
  const isLocalContext = localContext.isSuccess && !!localContext.data;
  const studentLocalPool = useStudentLocalContent((isReading || isVisualNovel) && isLocalContext);
  const shouldFetchGlobal =
    needsContext && !!a?.targetId && !localContext.isLoading && !isLocalContext;
  const globalEvent = useEventDetail(shouldFetchGlobal ? a?.targetId : undefined);
  const globalCharactersQuery = useQuery({
    queryKey: ["assignments", "story-characters", a?.targetId],
    queryFn: () => characterService.getByContext(a!.targetId),
    enabled: isVisualNovel && shouldFetchGlobal && !!a?.targetId,
    staleTime: 5 * 60 * 1000,
  });

  const localCharacters: Character[] = React.useMemo(() => {
    if (!isLocalContext || !localContext.data) return [];
    return studentLocalPool.items
      .filter((i) => i.type === "CHARACTER" && i.contextIds?.includes(localContext.data!.id))
      .map((c) => ({
        id: c.id,
        name: c.name,
        title: c.title ?? "",
        imageUrl: c.imageUrl ?? null,
        description: c.description,
      }));
  }, [isLocalContext, localContext.data, studentLocalPool.items]);

  const modalEvent = React.useMemo(() => {
    if (isLocalContext && localContext.data) return localContextAsEvent(localContext.data);
    if (globalEvent.data) return globalEvent.data;
    return null;
  }, [isLocalContext, localContext.data, globalEvent.data]);

  const storyCast = React.useMemo(() => {
    const raw = isLocalContext ? localCharacters : (globalCharactersQuery.data ?? []);
    return raw.map((c, idx) => toStoryCharacter(c, idx));
  }, [isLocalContext, localCharacters, globalCharactersQuery.data]);
  if (isVisualNovel && storyCast.length > 0) {
    registerCharacters(storyCast);
  }

  const gradableBattleMap = React.useMemo(() => {
    const bm = modalEvent?.battleMap;
    return isBattleMap(bm) && isGradableMap(bm) ? bm : null;
  }, [modalEvent]);

  const playableStoryScript = React.useMemo(() => {
    const ss = modalEvent?.storyScript;
    return isStoryScript(ss) && isPlayableScript(ss) ? ss : null;
  }, [modalEvent]);

  const requiredSeconds = a?.minRequirement ?? (isVisualNovel ? 30 : 60);
  const {
    elapsedSeconds,
    isPaused: readingPaused,
    consumePendingDelta,
  } = useCourseraReadingTimer({
    assignmentId: a?.assignmentId,
    initialSeconds: a?.readingDurationSeconds,
    active: inProgressReading || inProgressVisualNovel,
  });

  const readingAntiCheat = useAssignmentAntiCheat({
    assignmentId: a?.assignmentId,
    enabled: inProgressReading || inProgressVisualNovel || (inProgressMap && mapChallengeOpen),
    initialViolationCount: a?.tabSwitchCount ?? 0,
    initialTotalAwaySeconds: a?.totalAwaySeconds ?? 0,
  });

  React.useEffect(() => {
    if (done) {
      setReadingModalOpen(false);
      setStoryModalOpen(false);
      setMapChallengeOpen(false);
    }
  }, [done]);

  if (isLoading) return <AssignmentListSkeleton count={1} />;
  if (isError) {
    const status = apiErrorStatus(error);
    if (status === 404 || status === 403) {
      return (
        <EmptyState
          title="Không tìm thấy bài tập"
          description="Bài không tồn tại, đã bị hủy hoặc không thuộc lớp của bạn."
          action={back}
        />
      );
    }
    return (
      <AssignmentLoadError
        message={apiErrorMessage(
          error,
          "Vui lòng kiểm tra kết nối rồi thử lại.",
        )}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!a) return null;

  if (takingQuiz) {
    return (
      <AssignmentQuizRunner
        assignment={a}
        onExit={() => setTakingQuiz(false)}
      />
    );
  }

  const late = a.expired || a.submissionStatus === "MISSED";
  const submitReading = () =>
    submit.mutate(
      { id: a.assignmentId, payload: { finalActiveDeltaSeconds: consumePendingDelta() } },
      {
        onSuccess: (s) => {
          setReadingModalOpen(false);
          toast.success(
            `${s.status === "LATE_SUBMITTED" ? "Đã nộp muộn" : "Đã nộp bài"}${s.score !== null ? `: ${formatScore(s.score)} / 10 điểm` : ""}`,
          );
        },
        onError: (e) => toast.error(apiErrorMessage(e, "Không nộp được bài")),
      },
    );

  const submitVisualNovel = () =>
    submit.mutate(
      {
        id: a.assignmentId,
        payload: {
          visitedNodeIds: storyProgress.visitedNodeIds,
          storyQuizAnswers: storyProgress.quizAnswers,
          finalActiveDeltaSeconds: consumePendingDelta(),
        },
      },
      {
        onSuccess: (s) => {
          setStoryModalOpen(false);
          toast.success(
            `${s.status === "LATE_SUBMITTED" ? "Đã nộp muộn" : "Đã nộp bài"}${s.score !== null ? `: ${formatScore(s.score)} / 10 điểm` : ""}`,
          );
        },
        onError: (e) => toast.error(apiErrorMessage(e, "Không nộp được bài Visual Novel")),
      },
    );

  const submitBattleMapAttempt = async (attempt: BattleMap) => {
    const aspect = await new Promise<number>((resolve) => {
      const url = gradableBattleMap?.imageUrl;
      if (!url) {
        resolve(1);
        return;
      }
      const img = new window.Image();
      img.onload = () =>
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1);
      img.onerror = () => resolve(1);
      img.src = url;
    });
    submit.mutate(
      {
        id: a.assignmentId,
        payload: {
          battleMapAttempt: attempt,
          battleMapAspect: aspect,
        },
      },
      {
        onSuccess: (s) => {
          setMapChallengeOpen(false);
          if (s.mapResult) {
            setMapCompareResult({ attempt, score: s.mapResult });
          }
          toast.success(
            `${s.status === "LATE_SUBMITTED" ? "Đã nộp muộn" : "Đã nộp bài"}${s.score !== null ? `: ${formatScore(s.score)} / 10 điểm` : ""}${s.mapAccuracyPercent != null ? ` (${formatScore(s.mapAccuracyPercent)}% chính xác)` : ""}`,
          );
        },
        onError: (e) => toast.error(apiErrorMessage(e, "Không nộp được bài bản đồ")),
      },
    );
  };

  const openReading = () => {
    if (modalEvent) {
      setReadingModalOpen(true);
    } else {
      window.open(
        isLocalContext ? ROUTES.CLASS_MATERIAL_DETAIL("CONTEXT", a.targetId) : targetHref(a),
        "_blank",
        "noopener",
      );
    }
  };

  const openMapChallenge = () => {
    if (!gradableBattleMap) {
      toast.error("Không tải được lược đồ trận đánh cho bài tập này");
      return;
    }
    setMapChallengeOpen(true);
  };

  const openStoryReader = () => {
    if (!playableStoryScript) {
      toast.error("Không tải được kịch bản Visual Novel cho bài tập này");
      return;
    }
    setStoryModalOpen(true);
  };

  const req = requirementText(a);
  return (
    <div className="space-y-5">
      {back}

      {/* Live progress bar shown right on the assignment detail whenever a reading or visual novel assignment is IN_PROGRESS */}
      {(inProgressReading || inProgressVisualNovel) && (
        <AssignmentWorkBar
          title={a.title}
          className={a.className}
          mode={isVisualNovel ? "VISUAL_NOVEL_READING" : "CONTEXT_READING"}
          current={elapsedSeconds}
          required={requiredSeconds}
          reachedEnd={storyProgress.reachedEnd}
          isLate={late}
          paused={readingPaused}
          violationCount={readingAntiCheat.violationCount}
          submitting={submit.isPending}
          onSubmit={isVisualNovel ? submitVisualNovel : submitReading}
          wrapperClassName="rounded-sm border border-[var(--border-strong)]"
          extraActions={
            <button
              type="button"
              className="btn-line !py-2 !text-xs"
              disabled={localContext.isLoading || (shouldFetchGlobal && globalEvent.isLoading)}
              onClick={isVisualNovel ? openStoryReader : openReading}
            >
              {isVisualNovel ? (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isVisualNovel ? "Mở lại Visual Novel" : "Đọc tiếp sự kiện lịch sử"}
            </button>
          }
        />
      )}

      <Panel>
        {/* Two columns: what the assignment is on the left, how to do it (and the button) on the right. */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <AssignmentTypeBadge type={a.assignmentType} />
              <SubmissionStatusBadge assignment={a} />
            </div>
            <h2 className="archive-title is-plain text-2xl sm:text-3xl">
              {a.title}
            </h2>
          </div>
          {a.score !== null && <ScoreChip score={a.score} size="lg" />}
        </div>

        <dl className="grid gap-x-6 gap-y-3 border-t border-[var(--border-default)] pt-4 text-[14px] sm:grid-cols-2">
          <div>
            <dt className="text-xs text-content-muted">Lớp</dt>
            <dd className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-content-heading">
              <UsersRound className="h-3.5 w-3.5 text-content-muted" aria-hidden="true" /> {a.className}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-content-muted">Hạn nộp</dt>
            <dd className="mt-0.5 text-[13px]"><DueLine assignment={a} /></dd>
          </div>
          {req && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-content-muted">Yêu cầu</dt>
              <dd className="mt-0.5 font-medium text-content-heading">{req}</dd>
            </div>
          )}
        </dl>

        {a.assignmentType === "QUIZ_TEST" && (
          <div>
            <p className="text-[13.5px] font-semibold text-content-heading">Cách làm bài</p>
            <ol className="mt-2 space-y-1.5">
              {[
                { icon: ListChecks, text: "Đọc câu hỏi và chọn đáp án; đổi đáp án thoải mái trước khi nộp." },
                { icon: Send, text: "Bấm nộp khi xong. Bài được nộp cho thầy cô ngay." },
                { icon: CheckCircle2, text: "Điểm = số câu đúng / tổng số câu × 10, kèm đáp án đúng của từng câu." },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-2.5 text-sm leading-6 text-[var(--text-secondary)]">
                  <Icon className="mt-1 h-4 w-4 shrink-0 text-[var(--gold-on-light)]" aria-hidden="true" />
                  {text}
                </li>
              ))}
            </ol>
          </div>
        )}

        {a.description && (
          <div className="rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-content-muted">
              Lời dặn của thầy cô
            </p>
            <p className="mt-0.5 whitespace-pre-wrap text-[14px] leading-relaxed text-content-text">
              {a.description}
            </p>
          </div>
        )}

        </div>

        <aside className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] p-5">
          <div className="mb-4 flex items-center gap-3">
            <Mascot mood={a.submissionStatus === "SUBMITTED" || a.submissionStatus === "LATE_SUBMITTED" ? "happy" : "idle"} size={40} />
            <p className="text-lg font-semibold text-content-heading">
              {a.submissionStatus === "SUBMITTED" || a.submissionStatus === "LATE_SUBMITTED" ? "Bài đã nộp" : "Sẵn sàng làm bài?"}
            </p>
          </div>
          <AssignmentActions
            assignment={a}
            localContextLoading={localContext.isLoading}
            globalEventLoading={shouldFetchGlobal && globalEvent.isLoading}
            onTakeQuiz={() => setTakingQuiz(true)}
            onOpenReading={openReading}
            onOpenMapChallenge={openMapChallenge}
            onOpenStoryReader={openStoryReader}
          />
        </aside>
        </div>
      </Panel>

      {/* Full-screen Context modal (unified for both Global & Local contexts) with embedded AssignmentWorkBar */}
      {readingModalOpen && modalEvent && (
        <EventDetailModal
          event={modalEvent}
          characters={isLocalContext ? localCharacters : undefined}
          documents={isLocalContext ? [] : undefined}
          onSelectCharacter={isLocalContext ? (charId) => router.push(ROUTES.CHAT(charId)) : undefined}
          showQuiz={!isLocalContext}
          onClose={() => setReadingModalOpen(false)}
          topBar={
            <AssignmentWorkBar
              title={a.title}
              className={a.className}
              mode="CONTEXT_READING"
              current={elapsedSeconds}
              required={requiredSeconds}
              isLate={late}
              paused={readingPaused}
              violationCount={readingAntiCheat.violationCount}
              submitting={submit.isPending}
              onSubmit={submitReading}
              onBack={() => setReadingModalOpen(false)}
              backLabel="Đóng để xem bài tập"
            />
          }
        />
      )}

      {/* Full-screen Battle Map Memory Challenge modal (Server-side graded via BattleMapScorer) */}
      {mapChallengeOpen &&
        gradableBattleMap &&
        typeof document !== "undefined" &&
        createPortal(
          <BattleMapEditor
            mode="practice"
            initialValue={toPracticeMap(gradableBattleMap, { story: true })}
            title={modalEvent?.title ?? a.title}
            draftId={`assignment-map:${a.assignmentId}`}
            onClose={() => setMapChallengeOpen(false)}
            onSave={submitBattleMapAttempt}
            practiceTarget={gradableBattleMap.symbols.filter(isScoredSymbol).length}
            practiceSteps={practiceStepTargets(gradableBattleMap)}
          />,
          document.body,
        )}

      {mapCompareResult &&
        gradableBattleMap &&
        typeof document !== "undefined" &&
        createPortal(
          <BattleMapCompareView
            title={modalEvent?.title ?? a.title}
            answer={gradableBattleMap}
            attempt={mapCompareResult.attempt}
            score={mapCompareResult.score}
            onContinue={() => setMapCompareResult(null)}
            onRestart={() => setMapCompareResult(null)}
            onClose={() => setMapCompareResult(null)}
          />,
          document.body,
        )}

      {/* Full-screen Visual Novel Player modal with Coursera Heartbeat + Server Graph Verification */}
      {storyModalOpen &&
        playableStoryScript &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex flex-col bg-black text-[#F5F2EA]" role="dialog" aria-modal="true" aria-label={a.title}>
            <AssignmentWorkBar
              title={a.title}
              className={a.className}
              mode="VISUAL_NOVEL_READING"
              current={elapsedSeconds}
              required={requiredSeconds}
              reachedEnd={storyProgress.reachedEnd}
              isLate={late}
              paused={readingPaused}
              violationCount={readingAntiCheat.violationCount}
              submitting={submit.isPending}
              onSubmit={submitVisualNovel}
              onBack={() => setStoryModalOpen(false)}
              backLabel="Đóng để xem bài tập"
              wrapperClassName="static shrink-0"
            />
            <div className="relative min-h-0 flex-1">
              <StoryPlayer
                nodes={playableStoryScript.nodes}
                edges={playableStoryScript.edges}
                title={playableStoryScript.title || a.title}
                allowSkip={false}
                onProgressChange={setStoryProgress}
                onComplete={submitVisualNovel}
                completeLabel={submit.isPending ? "Đang nộp bài..." : "Nộp bài tập"}
                onClose={() => setStoryModalOpen(false)}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

// ─── Hanh dong chinh ───────────────────────────────────────────────────────

/** Lan lam quiz da hoan thanh gan nhat cho quiz cua bai (BE khong loc theo quizId). */
async function latestQuizResult(quizId: string): Promise<QuizResult | null> {
  const res = await quizService.getMyResults({ page: 0, size: 50 });
  const mine = res.content.filter((r) => r.quizId === quizId && r.completedAt);
  mine.sort(
    (x, y) =>
      (parseLocal(y.completedAt)?.getTime() ?? 0) -
      (parseLocal(x.completedAt)?.getTime() ?? 0),
  );
  return mine[0] ?? null;
}

/**
 * The chat to submit: the latest one with the character since the student started this assignment.
 * Older chats may already have been submitted for another assignment, which the server refuses to count twice,
 * so they are not offered. `replies` = the character's answers in it, which is what the server grades.
 */
async function latestChatSession(
  characterId: string,
  startedAt: string | null,
): Promise<{
  chat: (ChatSession & { replies: number }) | null;
  exam: (ChatSession & { progress: ExamProgress | null }) | null;
}> {
  const sessions = await chatService.getSessions(characterId, "");
  const since = parseLocal(startedAt)?.getTime() ?? 0;
  const recent = (sessions ?? []).filter(
    (s) =>
      (s.characterId === characterId || !s.characterId) &&
      (parseLocal(s.lastMessageAt)?.getTime() ?? 0) >= since,
  );
  recent.sort(
    (x, y) =>
      (parseLocal(y.lastMessageAt)?.getTime() ?? 0) -
      (parseLocal(x.lastMessageAt)?.getTime() ?? 0),
  );

  const latestExam = recent.find((s) => s.mode === "EXAM" && Boolean(s.sourceSessionId)) ?? null;
  const linkedChat = latestExam?.sourceSessionId
    ? (sessions ?? []).find((s) => s.id === latestExam.sourceSessionId) ?? null
    : null;
  const latestChat = linkedChat ?? recent.find((s) => s.mode !== "EXAM") ?? null;

  let chatResult: (ChatSession & { replies: number }) | null = null;
  if (latestChat) {
    const { messages } = await chatService.getMessages(latestChat.id);
    chatResult = { ...latestChat, replies: countCompletedChatTurns(messages) };
  }

  let examResult: (ChatSession & { progress: ExamProgress | null }) | null = null;
  if (latestExam) {
    const { exam } = await chatService.getMessages(latestExam.id);
    examResult = { ...latestExam, progress: exam ?? null };
  }

  return { chat: chatResult, exam: examResult };
}

function AssignmentActions({
  assignment: a,
  localContextLoading,
  globalEventLoading,
  onTakeQuiz,
  onOpenReading,
  onOpenMapChallenge,
  onOpenStoryReader,
}: {
  assignment: StudentAssignment;
  localContextLoading: boolean;
  globalEventLoading: boolean;
  onTakeQuiz: () => void;
  onOpenReading: () => void;
  onOpenMapChallenge: () => void;
  onOpenStoryReader: () => void;
}) {
  const router = useRouter();
  const start = useStartAssignment();
  const submit = useSubmitAssignment();
  const type = a.assignmentType;
  const done = isDone(a.submissionStatus);
  const open = !done && a.submissionStatus !== "EXEMPTED";
  const notStarted = a.submissionStatus === "NOT_STARTED";

  // Lan lam / phien chat se dung de nop (bai kiem tra lam o trang luyen tap truoc day van nop duoc).
  const evidence = useQuery({
    queryKey: [
      "assignments",
      "student",
      "evidence",
      a.assignmentId,
      type,
      a.targetId,
      a.startedAt,
    ],
    queryFn: async () =>
      type === "QUIZ_TEST"
        ? { quiz: await latestQuizResult(a.targetId), chat: null, exam: null }
        : { quiz: null, ...(await latestChatSession(a.targetId, a.startedAt)) },
    enabled: open && (type === "QUIZ_TEST" || type === "AI_CHAT_ROLEPLAY"),
    staleTime: 0,
  });

  // Roleplay: the assignment names the character; the learner picks one of its contexts (GET /chat/scenarios).
  const scenarios = useChatScenarios(open && type === "AI_CHAT_ROLEPLAY");
  const characterScenarios = (scenarios.data ?? []).filter((s) => s.characterId === a.targetId);
  const [pickingScenario, setPickingScenario] = React.useState(false);

  const chatHref = (contextId?: string | null, sessionId?: string | null) => {
    // Pass assignmentId so ChatClient displays the sticky progress/submit bar & creates a clean session if needed.
    const query = new URLSearchParams({
      mode: "chat",
      assignmentId: a.assignmentId,
    });
    if (contextId) query.set("contextId", contextId);
    if (sessionId) query.set("sessionId", sessionId);
    return `${ROUTES.CHAT(a.targetId)}?${query.toString()}`;
  };

  const openChat = async (scenario?: ChatScenario) => {
    if (!(await ensureStarted())) return;
    setPickingScenario(false);
    router.push(chatHref(scenario?.contextId));
  };

  /** One context: go straight in. None found: let the chat page pick the context, as before. */
  const beginChat = () => {
    if (characterScenarios.length === 1) void openChat(characterScenarios[0]);
    else if (characterScenarios.length === 0 && !scenarios.isLoading) void openChat();
    else setPickingScenario(true);
  };

  if (a.submissionStatus === "EXEMPTED") {
    return (
      <Notice icon={ShieldCheck} title="Bạn được miễn bài này">
        Thầy cô đã miễn bài tập này cho bạn, không cần nộp.
      </Notice>
    );
  }
  if (a.submissionStatus === "INVALIDATED") {
    return (
      <Notice icon={ShieldAlert} title="Bài làm đã bị giáo viên hủy (0.00 điểm)" tone="danger">
        {a.invalidationReason || "Giáo viên đã hủy kết quả bài tập này do phát hiện dấu hiệu gian lận."}
        {a.invalidatedAt ? ` · Thời điểm hủy: ${formatDateTime(a.invalidatedAt)}.` : ""}
      </Notice>
    );
  }
  if (done) {
    return (
      <Notice
        icon={CheckCircle2}
        title={
          a.submissionStatus === "LATE_SUBMITTED" ? "Đã nộp muộn" : "Đã nộp bài"
        }
        tone="success"
      >
        Nộp lúc {formatDateTime(a.submittedAt)}
        {a.score !== null ? ` · Điểm ${formatScore(a.score)} / 10.` : "."} Bài
        đã nộp không thể nộp lại.
      </Notice>
    );
  }

  const ensureStarted = async () => {
    if (!notStarted) return true;
    try {
      await start.mutateAsync(a.assignmentId);
      return true;
    } catch (e) {
      toast.error(apiErrorMessage(e, "Không bắt đầu được bài tập"));
      return false;
    }
  };

  const submitWith = (payload: SubmitAssignmentPayload) =>
    submit.mutate(
      { id: a.assignmentId, payload },
      {
        onSuccess: (s) =>
          toast.success(
            `${s.status === "LATE_SUBMITTED" ? "Đã nộp muộn" : "Đã nộp bài"}${s.score !== null ? `: ${formatScore(s.score)} / 10 điểm` : ""}`,
          ),
        onError: (e) => toast.error(apiErrorMessage(e, "Không nộp được bài")),
      },
    );

  const busy = start.isPending || submit.isPending || submit.isSuccess;
  const readingLoading = localContextLoading || globalEventLoading;
  const spinner = (
    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
  );
  const late = a.expired || a.submissionStatus === "MISSED";

  let primary: React.ReactNode;
  let secondary: React.ReactNode = null;
  let hint: React.ReactNode;

  if (type === "QUIZ_TEST") {
    const prev = evidence.data?.quiz;
    primary = (
      <button
        type="button"
        className="btn-crimson"
        disabled={busy}
        onClick={async () => {
          if (await ensureStarted()) onTakeQuiz();
        }}
      >
        {busy ? spinner : <Play className="h-4 w-4" aria-hidden="true" />}
        {notStarted ? "Bắt đầu làm bài" : "Làm bài"}
      </button>
    );
    if (prev) {
      secondary = (
        <button
          type="button"
          className="btn-line"
          disabled={busy}
          onClick={async () => {
            if (await ensureStarted()) submitWith({ quizSessionId: prev.sessionId });
          }}
        >
          <Send className="h-4 w-4" aria-hidden="true" /> Nộp lần trước · {prev.score}/{prev.totalQuestions} câu đúng
        </button>
      );
    }
    hint = prev
      ? "Làm lại để cải thiện điểm, hoặc nộp luôn kết quả lần trước."
      : "Bấm nộp là bài được nộp luôn.";
  } else if (type === "AI_CHAT_ROLEPLAY") {
    const chat = evidence.data?.chat;
    const exam = evidence.data?.exam;
    const reqTurns = a.minRequirement ?? 5;
    const reqExamQ = a.examQuestionCount ?? 5;
    if (notStarted || (!chat && !exam)) {
      primary = (
        <>
          <button
            type="button"
            className="btn-crimson"
            disabled={busy}
            onClick={beginChat}
          >
            {busy ? spinner : <Play className="h-4 w-4" aria-hidden="true" />}
            {notStarted ? "Bắt đầu Bước 1: Trò chuyện" : "Tiếp tục Bước 1: Trò chuyện"}
          </button>
          <AssignmentScenarioPicker
            open={pickingScenario}
            onOpenChange={setPickingScenario}
            characterName={a.targetTitle ?? "nhân vật"}
            scenarios={characterScenarios}
            loading={scenarios.isLoading}
            busy={busy}
            onPick={(scenario) => void openChat(scenario)}
          />
        </>
      );
    } else if (exam) {
      const answered = exam.progress?.answeredQuestions ?? 0;
      const total = exam.progress?.totalQuestions ?? reqExamQ;
      const examFinished = Boolean(exam.progress?.finished);
      primary = (
        <Link href={chatHref(exam.contextId, exam.id)} className="btn-crimson">
          <Play className="h-4 w-4" aria-hidden="true" />
          {examFinished
            ? `Xem lại Bước 2: Vấn đáp (${answered}/${total} câu)`
            : `Tiếp tục Bước 2: Vấn đáp (${answered}/${total} câu)`}
        </Link>
      );
      secondary = examFinished ? (
        <button
          type="button"
          className="btn-line"
          disabled={busy || evidence.isFetching}
          onClick={() =>
            submitWith({
              examSessionId: exam.id,
              ...(exam.sourceSessionId ? { chatSessionId: exam.sourceSessionId } : {}),
            })
          }
        >
          {busy ? spinner : <Send className="h-4 w-4" aria-hidden="true" />} Nộp bài ngay
        </button>
      ) : null;
    } else if (chat) {
      primary = (
        <Link href={chatHref(chat.contextId, chat.id)} className="btn-crimson">
          <Play className="h-4 w-4" aria-hidden="true" />
          {chat.replies >= reqTurns
            ? `Đã đủ Bước 1 (${chat.replies}/${reqTurns}) · Mở để sang Bước 2`
            : `Tiếp tục Bước 1: Trò chuyện (${chat.replies}/${reqTurns} lượt)`}
        </Link>
      );
    }
    hint = `Bài gồm 2 bước bắt buộc: Bước 1 trò chuyện tối thiểu ${reqTurns} lượt với ${a.targetTitle ?? "nhân vật"} (30% điểm), sau đó bấm chuyển sang Bước 2 vấn đáp ${reqExamQ} câu từ chính cuộc trò chuyện (70% điểm) rồi nộp bài ngay trên thanh tiến độ.`;
  } else if (type === "BATTLE_MAP_MEMORY") {
    primary = (
      <button
        type="button"
        className="btn-crimson"
        disabled={busy || readingLoading}
        onClick={async () => {
          if (await ensureStarted()) onOpenMapChallenge();
        }}
      >
        {busy || readingLoading ? spinner : <MapIcon className="h-4 w-4" aria-hidden="true" />}
        {readingLoading
          ? "Đang tải lược đồ..."
          : notStarted
            ? "Bắt đầu thử thách bản đồ"
            : "Tiếp tục vẽ lại lược đồ"}
      </button>
    );
    hint = `Vẽ lại lược đồ trận đánh theo trí nhớ và bấm Chấm điểm / Nộp bài. Hệ thống tự đối chiếu hình học trên Server (đạt ${a.minRequirement ?? 100}% độ chính xác để đạt 10/10 điểm).`;
  } else if (type === "VISUAL_NOVEL_READING") {
    primary = (
      <button
        type="button"
        className="btn-crimson"
        disabled={busy || readingLoading}
        onClick={async () => {
          if (await ensureStarted()) onOpenStoryReader();
        }}
      >
        {busy || readingLoading ? spinner : <Sparkles className="h-4 w-4" aria-hidden="true" />}
        {readingLoading
          ? "Đang tải kịch bản..."
          : notStarted
            ? "Bắt đầu đọc Visual Novel"
            : "Đọc tiếp Visual Novel"}
      </button>
    );
    hint = `Đọc kịch bản Visual Novel tới màn hình kết thúc và trả lời các câu hỏi tương tác (nếu có). Cần đọc tối thiểu ${formatSeconds(a.minRequirement ?? 30)}; nếu có câu hỏi trong truyện, điểm = 50% đọc + 50% câu hỏi.`;
  } else {
    if (notStarted) {
      primary = (
        <button
          type="button"
          className="btn-crimson"
          disabled={busy || readingLoading}
          onClick={async () => {
            if (await ensureStarted()) onOpenReading();
          }}
        >
          {busy || readingLoading ? spinner : <Play className="h-4 w-4" aria-hidden="true" />}
          {readingLoading ? "Đang tải nội dung..." : "Bắt đầu đọc"}
        </button>
      );
    } else {
      primary = (
        <button
          type="button"
          className="btn-crimson"
          disabled={busy || readingLoading}
          onClick={onOpenReading}
        >
          {readingLoading ? spinner : <BookOpen className="h-4 w-4" aria-hidden="true" />}
          Đọc tiếp sự kiện lịch sử
        </button>
      );
    }
    hint = notStarted
      ? `Sự kiện lịch sử mở trực tiếp tại đây kèm đồng hồ đếm thời gian và nút “Nộp bài”. Cần ${requirementText(a)?.toLowerCase() ?? "đủ thời gian"} để đạt 10 điểm. Đồng hồ tự tạm dừng nếu bạn chuyển sang tab khác.`
      : `Bạn bắt đầu đọc lúc ${formatDateTime(a.startedAt)}. Giữ màn hình đọc luôn mở để đồng hồ tiếp tục tính giờ (rời tab quá 2 giây sẽ được ghi nhận báo cáo giáo viên).`;
  }

  return (
    <div className="space-y-3">
      {/* Stacked, full width: a long label ("Nộp lần trước · 2/10 câu đúng") no longer sits ragged beside the first. */}
      <div className="flex flex-col gap-2 [&>a]:w-full [&>a]:justify-center [&>button]:w-full [&>button]:justify-center">
        {primary}
        {secondary}
      </div>
      <p className="text-[13px] leading-5 text-content-muted">{hint}</p>
      {late && (
        <p className="rounded-sm bg-[var(--bg-surface)] px-3 py-2 text-[13px] leading-5 text-[var(--accent-danger)]">
          Đã quá hạn: bài nộp bây giờ sẽ tính là nộp muộn.
        </p>
      )}
    </div>
  );
}

// ─── Lam bai kiem tra ngay trong trang ─────────────────────────────────────

/** Mo mot phien quiz cho bai (POST /quizzes/{id}/start), nop quiz roi nop bai bang sessionId do va hien ket qua xem lai. */
function AssignmentQuizRunner({
  assignment: a,
  onExit,
}: {
  assignment: StudentAssignment;
  onExit: () => void;
}) {
  const quiz = useQuizDetail(a.targetId);
  const startQuiz = useStartQuiz();
  const submitQuiz = useSubmitQuiz();
  const submitAssignment = useSubmitAssignment();
  const [session, setSession] = React.useState<{
    id: string;
    questions: QuizQuestion[];
    startedAt: number;
    /** From the session itself when the server gives it (it is what the server enforces). */
    limitedTime?: number;
    /** Answers / flags saved on this device for this same session (coming back to it). */
    answers?: Record<string, AnswerData>;
    flagged?: string[];
  } | null>(null);
  const [completed, setCompleted] = React.useState<{
    sessionId: string;
    questions: QuizQuestion[];
    answers: Record<string, AnswerData>;
    quizResult: SubmitQuizResponse;
    score10: number | null;
    isLate: boolean;
  } | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const startedRef = React.useRef(false);

  const quizAntiCheat = useAssignmentAntiCheat({
    assignmentId: a.assignmentId,
    enabled: Boolean(session) && !completed && !failed,
    initialViolationCount: a.tabSwitchCount ?? 0,
    initialTotalAwaySeconds: a.totalAwaySeconds ?? 0,
  });

  const quizTimeLimit = a.timeLimitSeconds ?? quiz.data?.timeLimitSeconds ?? undefined;

  /** Server without the assignment quiz session endpoint: a fresh quiz session as before. */
  const beginFresh = React.useCallback(() => {
    clearQuizProgress(a.targetId);
    startQuiz
      .mutateAsync({
        quizId: a.targetId,
        limitedTime: quizTimeLimit,
      })
      .then((s) =>
        setSession({
          id: s.sessionId,
          questions: s.questions,
          startedAt: Date.now(),
        }),
      )
      .catch((e) =>
        setFailed(apiErrorMessage(e, "Không mở được bài kiểm tra.")),
      );
  }, [a.targetId, quizTimeLimit, startQuiz]);

  /**
   * The assignment has one quiz session: coming back (reload, leaving the page) continues it, timed from its first
   * start on the server, with the answers saved on this device.
   */
  const begin = React.useCallback(() => {
    setFailed(null);
    assignmentService
      .openQuizSession(a.assignmentId)
      .then((s) => {
        // Elapsed time by the server's clock, placed on this device's clock.
        const startedAt =
          s.startedAtMs != null && s.serverTimeMs != null ? Date.now() - (s.serverTimeMs - s.startedAtMs) : Date.now();
        const saved = loadQuizProgress(a.targetId);
        const mine = saved?.sessionId === s.sessionId ? saved : null;
        setSession({
          id: s.sessionId,
          questions: s.questions,
          startedAt,
          limitedTime: s.limitedTime ?? undefined,
          answers: mine?.answers,
          flagged: mine?.flagged,
        });
        if (s.resumed) {
          toast.info("Tiếp tục bài đang làm", { description: "Thời gian vẫn tính từ lần mở bài đầu tiên." });
        }
      })
      .catch((e) => {
        const status = apiErrorStatus(e);
        if (status === 404 || status === 405) {
          beginFresh();
          return;
        }
        setFailed(apiErrorMessage(e, "Không mở được bài kiểm tra."));
      });
  }, [a.assignmentId, a.targetId, beginFresh]);

  // Mot phien cho moi lan vao (StrictMode goi effect 2 lan o dev).
  React.useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    begin();
  }, [begin]);

  const handleSubmit = async (
    answers: Record<string, AnswerData>,
    elapsedSeconds: number,
  ) => {
    if (!session) return false;
    let quizResult: SubmitQuizResponse;
    try {
      quizResult = await submitQuiz.mutateAsync({
        sessionId: session.id,
        answers: session.questions.flatMap((q) => {
          const ans = answers[q.questionId];
          return ans && isAnswerComplete(q, ans)
            ? [
                {
                  questionId: q.questionId,
                  answerData: toAnswerPayload(q, ans),
                },
              ]
            : [];
        }),
      });
      clearQuizProgress(a.targetId);
    } catch (e) {
      toast.error(
        apiErrorMessage(e, "Nộp bài kiểm tra thất bại. Vui lòng thử lại."),
      );
      return false;
    }
    try {
      const s = await submitAssignment.mutateAsync({
        id: a.assignmentId,
        payload: { quizSessionId: session.id },
      });
      toast.success(
        `${s.status === "LATE_SUBMITTED" ? "Đã nộp muộn" : "Đã nộp bài"}${s.score !== null ? `: ${formatScore(s.score)} / 10 điểm` : ""}`,
      );
      setCompleted({
        sessionId: session.id,
        questions: session.questions,
        answers,
        quizResult: { ...quizResult, durationSeconds: elapsedSeconds },
        score10: s.score,
        isLate: s.status === "LATE_SUBMITTED",
      });
      return true;
    } catch (e) {
      // Quiz da luu: em co the bam "Nộp lần làm trước" o trang bai tap.
      toast.error(
        apiErrorMessage(
          e,
          "Đã lưu bài làm nhưng chưa nộp được bài tập. Bấm “Nộp lần làm trước” để thử lại.",
        ),
      );
      onExit();
      return true;
    }
  };

  if (completed && quiz.data) {
    return (
      <QuizResultPage
        quiz={quiz.data}
        questions={completed.questions}
        answers={completed.answers}
        submitResult={completed.quizResult}
        sessionId={completed.sessionId}
        onRetry={onExit}
        assignmentMode={{
          score10: completed.score10,
          isLate: completed.isLate,
          onBackToAssignment: onExit,
        }}
      />
    );
  }

  if (failed) {
    return (
      <div className="space-y-4">
        <Notice icon={Info} title="Không mở được bài kiểm tra" tone="danger">
          {failed}
        </Notice>
        <div className="flex gap-2">
          <button type="button" className="btn-crimson" onClick={begin}>
            Thử lại
          </button>
          <button type="button" className="btn-line" onClick={onExit}>
            Quay lại bài tập
          </button>
        </div>
      </div>
    );
  }
  if (!session || !quiz.data) {
    return <QuizSessionSkeleton />;
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-content-muted">
          <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
          Chế độ giám sát bài làm đang bật: rời khỏi màn hình quá 2 giây sẽ được ghi nhận gửi giáo viên.
        </span>
        {quizAntiCheat.violationCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-0.5 font-semibold text-[var(--accent-danger)]">
            Đã ghi nhận rời tab: {quizAntiCheat.violationCount} lần ({quizAntiCheat.totalAwaySeconds}s)
          </span>
        )}
      </div>
      {/* Cau hoi chay theo chieu dai trang; cot thoi gian / nop bai dinh ben phai khi cuon. */}
      <QuizSessionPage
        embedded
        quiz={quiz.data}
        questions={session.questions}
        sessionId={session.id}
        onSubmit={handleSubmit}
        onBack={onExit}
        // Khong co nut "Làm lại" trong bai tap: mo phien moi se tinh lai thoi gian lam bai.
        startTime={session.startedAt}
        limitedTime={session.limitedTime ?? quizTimeLimit}
        initialAnswers={session.answers}
        initialFlagged={session.flagged}
      />
    </div>
  );
}

// ─── UI nho ────────────────────────────────────────────────────────────────

const NOTICE_TONE = {
  neutral:
    "border-[var(--border-strong)] bg-[var(--bg-surface)] text-content-muted",
  success:
    "border-[var(--jade)] bg-[color-mix(in_srgb,var(--jade)_9%,var(--bg-surface))] text-[var(--jade)]",
  danger:
    "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--accent-danger)]",
};

function Notice({
  icon: Icon,
  title,
  tone = "neutral",
  children,
}: {
  icon: typeof Info;
  title: string;
  tone?: keyof typeof NOTICE_TONE;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`flex items-start gap-3 rounded-sm border p-4 ${NOTICE_TONE[tone]}`}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        <p className="text-[14px] font-bold text-content-text">{title}</p>
        <p className="text-[13px] text-content-muted">{children}</p>
      </div>
    </div>
  );
}
