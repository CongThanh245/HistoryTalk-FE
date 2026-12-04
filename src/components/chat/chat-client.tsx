"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ChatCharacter } from "@/services/chat.service";
import { chatService } from "@/services/chat.service";
import { queryKeys } from "@/shared/query-key";
import { ROUTES } from "@/constants/routes";
import { AssignmentWorkBar, countCompletedChatTurns } from "@/components/saas/assignment-work-bar";
import { useAssignmentAntiCheat } from "@/features/saas/use-assignment-anti-cheat";
import { formatScore, isDone, parseLocal } from "@/components/saas/student-assignment-card";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import { useMyAssignment, useSubmitAssignment } from "@/features/saas/hooks-assignment-api";
import { ChatMain } from "./chat-main";
import { ChatRightPanel } from "./chat-right-panel";
import { DocumentCitationDialog } from "./document-citation-dialog";
import { useChatMessages, useCreateSession, useChatSessions } from "@/features/chat/hooks";
import { isTokenExhaustionError } from "@/lib/utils/api-error";

interface ChatClientProps {
  initialCharacterId: string;
  initialContextId?: string;
  initialSessionId?: string;
  /** Start a Vấn đáp session with this many questions instead of opening the interview. */
  initialExamQuestions?: number;
  /** Opened from a student AI_CHAT_ROLEPLAY assignment: renders AssignmentWorkBar and starts a clean session. */
  initialAssignmentId?: string;
}

export function ChatClient({
  initialCharacterId,
  initialContextId,
  initialSessionId,
  initialExamQuestions,
  initialAssignmentId,
}: ChatClientProps) {
  const router = useRouter();
  const [activeCharacterId, setActiveCharacterId] = useState<string | null>(
    initialCharacterId || null,
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialSessionId || null,
  );
  const [tokenExhaustedFor, setTokenExhaustedFor] = useState<string | null>(
    null,
  );
  const sessionInitialized = useRef(false);
  /** Questions of the exam the page was opened for; cleared once it is started. */
  const pendingExamRef = useRef(initialExamQuestions ?? null);

  const { data: activeCharacter, isLoading: isLoadingCharacter } = useQuery({
    queryKey: queryKeys.chat.character(activeCharacterId ?? ""),
    queryFn: () => chatService.getCharacter(activeCharacterId ?? ""),
    staleTime: 1000 * 60 * 10,
    enabled: !!activeCharacterId,
  });

  const characterId = activeCharacter?.id ?? "";
  const routeContextId =
    activeCharacterId === initialCharacterId ? initialContextId : undefined;
  const contextId =
    routeContextId ??
    activeCharacter?.contextId ??
    activeCharacter?.contexts?.[0]?.contextId ??
    "";
  const tokenExhaustionKey =
    characterId && contextId ? `${characterId}:${contextId}` : "";
  const isTokenExhausted = tokenExhaustedFor === tokenExhaustionKey;

  const {
    data: sessions,
    isLoading: isLoadingSessions,
    isSuccess: isSessionsSuccess,
  } = useChatSessions(characterId, contextId, !!activeCharacter);

  const createSession = useCreateSession();
  const assignmentQuery = useMyAssignment(initialAssignmentId);
  const submitAssignment = useSubmitAssignment();
  const assignment = assignmentQuery.data;
  const isAssignmentActive =
    !!initialAssignmentId &&
    !!assignment &&
    assignment.assignmentType === "AI_CHAT_ROLEPLAY" &&
    assignment.targetId === activeCharacterId &&
    !isDone(assignment.submissionStatus) &&
    assignment.submissionStatus !== "EXEMPTED";

  const { data: activeMessagesData } = useChatMessages(isAssignmentActive ? activeSessionId : null);
  const activeSession = useMemo(
    () => sessions?.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );
  const isAssignmentExamStep =
    activeSession?.mode === "EXAM" || Boolean(activeMessagesData?.exam);
  const assignmentReplies = useMemo(
    () => (isAssignmentExamStep ? 0 : countCompletedChatTurns(activeMessagesData?.messages)),
    [activeMessagesData, isAssignmentExamStep],
  );
  const assignmentExamProgress = activeMessagesData?.exam ?? null;
  const requiredExamQuestions = assignment?.examQuestionCount ?? 5;
  const linkedExamFromCurrentChat = useMemo(() => {
    if (!activeSessionId || isAssignmentExamStep) return null;
    return (
      sessions?.find(
        (s) => s.mode === "EXAM" && s.sourceSessionId === activeSessionId,
      ) ?? null
    );
  }, [sessions, activeSessionId, isAssignmentExamStep]);
  const chatAntiCheat = useAssignmentAntiCheat({
    assignmentId: assignment?.assignmentId,
    enabled: isAssignmentActive && assignment?.submissionStatus === "IN_PROGRESS",
    initialViolationCount: assignment?.tabSwitchCount ?? 0,
    initialTotalAwaySeconds: assignment?.totalAwaySeconds ?? 0,
  });

  useEffect(() => {
    sessionInitialized.current = false;
  }, [characterId, contextId]);

  useEffect(() => {
    if (!characterId) return;
    if (!contextId) return;
    if (!isSessionsSuccess) return;
    if (initialAssignmentId && assignmentQuery.isLoading) return;
    if (sessionInitialized.current) return;
    if (activeSessionId) return;
    if (isTokenExhausted) return;
    if (pendingExamRef.current) return;

    sessionInitialized.current = true;

    // When opened from an active AI_CHAT_ROLEPLAY assignment, only resume a session active
    // since the assignment started; if a Step-2 EXAM session linked to a Step-1 chat already exists, resume it.
    const startedMs = isAssignmentActive ? parseLocal(assignment?.startedAt)?.getTime() ?? null : null;
    const linkedExam = isAssignmentActive
      ? sessions?.find((s) => {
          if (s.mode !== "EXAM" || !s.sourceSessionId) return false;
          if (startedMs === null) return true;
          const lastMs = parseLocal(s.lastMessageAt)?.getTime() ?? 0;
          return lastMs >= startedMs;
        })
      : undefined;
    const interview =
      linkedExam ??
      sessions?.find((s) => {
        if (s.mode === "EXAM") return false;
        if (startedMs === null) return true;
        const lastMs = parseLocal(s.lastMessageAt)?.getTime() ?? 0;
        return lastMs >= startedMs;
      });

    if (interview) {
      setActiveSessionId(interview.id);
    } else {
      createSession
        .mutateAsync({ characterId, contextId })
        .then((session) => {
          setActiveSessionId(session.id);
        })
        .catch((error) => {
          if (isTokenExhaustionError(error)) {
            setTokenExhaustedFor(tokenExhaustionKey);
            return;
          }

          sessionInitialized.current = false;
        });
    }
  }, [
    characterId,
    contextId,
    isSessionsSuccess,
    sessions,
    activeSessionId,
    isTokenExhausted,
    tokenExhaustionKey,
    createSession,
    initialAssignmentId,
    assignmentQuery.isLoading,
    isAssignmentActive,
    assignment?.startedAt,
  ]);

  const handleSelectCharacter = useCallback((char: ChatCharacter) => {
    setActiveCharacterId(char.id);
    setActiveSessionId(null);
    setTokenExhaustedFor(null);
    sessionInitialized.current = false;
    pendingExamRef.current = null;
  }, []);

  const handleSessionCreated = useCallback((sessionId: string) => {
    setActiveSessionId(sessionId);
    setTokenExhaustedFor(null);
  }, []);

  const handleDeleteSession = useCallback(
    (deletedSessionId: string) => {
      if (activeSessionId === deletedSessionId) {
        setActiveSessionId(null);
        sessionInitialized.current = false;
      }
    },
    [activeSessionId],
  );

  const [isRightPanelOpen, setIsRightPanelOpen] = useState(false);
  const [citationRequest, setCitationRequest] = useState<{
    quote?: string;
    documentId?: string;
  } | null>(null);

  const handleStartNewSession = useCallback(() => {
    if (!characterId || !contextId) return;
    if (isTokenExhausted) return;

    sessionInitialized.current = true;
    setActiveSessionId(null);
    setIsRightPanelOpen(false);
    createSession
      .mutateAsync({ characterId, contextId })
      .then((session) => {
        setActiveSessionId(session.id);
      })
      .catch((error) => {
        if (isTokenExhaustionError(error)) {
          setTokenExhaustedFor(tokenExhaustionKey);
          return;
        }

        sessionInitialized.current = false;
      });
  }, [characterId, contextId, isTokenExhausted, tokenExhaustionKey, createSession]);

  // Creating an exam session asks question 1 straight away, which takes a few seconds.
  const [isStartingExam, setIsStartingExam] = useState(false);
  const handleStartExamSession = useCallback(
    (questionCount: number, sourceSessionId?: string | null) => {
      if (!characterId || !contextId) return;
      if (isTokenExhausted) return;

      const previousSessionId = activeSessionId;
      sessionInitialized.current = true;
      setActiveSessionId(null);
      setIsRightPanelOpen(false);
      setIsStartingExam(true);
      createSession
        .mutateAsync({ characterId, contextId, exam: { questionCount, sourceSessionId } })
        .then((session) => setActiveSessionId(session.id))
        .catch((error) => {
          if (isTokenExhaustionError(error)) {
            setTokenExhaustedFor(tokenExhaustionKey);
            return;
          }
          // e.g. the character has too few documents: go back to the conversation the learner was in,
          // or open the interview when the exam was picked before coming here.
          setActiveSessionId(previousSessionId);
          if (!previousSessionId) sessionInitialized.current = false;
        })
        .finally(() => setIsStartingExam(false));
    },
    [activeSessionId, characterId, contextId, isTokenExhausted, tokenExhaustionKey, createSession],
  );

  // Opened from the Vấn đáp choice of the mode popup: start that exam once, and drop it from the URL so a reload
  // opens the conversation instead of a second exam.
  useEffect(() => {
    const questions = pendingExamRef.current;
    if (!questions || !characterId || !contextId || !isSessionsSuccess) return;
    pendingExamRef.current = null;
    const url = new URL(window.location.href);
    url.searchParams.delete("mode");
    url.searchParams.delete("questions");
    window.history.replaceState(window.history.state, "", url);
    handleStartExamSession(questions);
  }, [characterId, contextId, isSessionsSuccess, handleStartExamSession]);

  const handleStartAssignmentExamStep = useCallback(() => {
    if (!assignment || !activeSessionId) return;
    if (linkedExamFromCurrentChat) {
      setActiveSessionId(linkedExamFromCurrentChat.id);
      return;
    }
    handleStartExamSession(requiredExamQuestions, activeSessionId);
  }, [assignment, activeSessionId, linkedExamFromCurrentChat, handleStartExamSession, requiredExamQuestions]);

  const handleSubmitChatAssignment = useCallback(() => {
    if (!assignment || !activeSessionId) return;
    const sourceId = activeSession?.sourceSessionId;
    const payload = isAssignmentExamStep
      ? {
          examSessionId: activeSessionId,
          ...(sourceId ? { chatSessionId: sourceId } : {}),
        }
      : { chatSessionId: activeSessionId };
    submitAssignment.mutate(
      { id: assignment.assignmentId, payload },
      {
        onSuccess: (s) => {
          toast.success(
            `${s.status === "LATE_SUBMITTED" ? "Đã nộp muộn" : "Đã nộp bài"}${s.score !== null ? `: ${formatScore(s.score)} / 10 điểm` : ""}`,
          );
          router.push(ROUTES.MY_ASSIGNMENT_DETAIL(assignment.assignmentId));
        },
        onError: (e) => toast.error(apiErrorMessage(e, "Không nộp được bài tập")),
      },
    );
  }, [assignment, activeSessionId, isAssignmentExamStep, activeSession, submitAssignment, router]);

  if (isLoadingCharacter || !activeCharacter) {
    return (
      <div className="flex items-center justify-center w-full h-full">
        <div className="w-6 h-6 border-2 rounded-full border-[var(--text-primary)] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="relative flex w-full h-full overflow-hidden">
      <div className="flex flex-1 min-w-0 h-full flex-col overflow-hidden">
        {isAssignmentActive && assignment && (
          <AssignmentWorkBar
            title={assignment.title}
            className={assignment.className}
            mode="AI_CHAT_ROLEPLAY"
            chatStep={isAssignmentExamStep ? 2 : 1}
            current={assignmentReplies}
            required={assignment.minRequirement ?? 5}
            examAnswered={assignmentExamProgress?.answeredQuestions ?? 0}
            examTotal={assignmentExamProgress?.totalQuestions ?? requiredExamQuestions}
            examFinished={Boolean(assignmentExamProgress?.finished)}
            startingExam={isStartingExam}
            onStartExamStep={handleStartAssignmentExamStep}
            isLate={assignment.expired || assignment.submissionStatus === "MISSED"}
            violationCount={chatAntiCheat.violationCount}
            submitting={submitAssignment.isPending}
            disabled={!activeSessionId}
            onSubmit={handleSubmitChatAssignment}
            onBack={() => router.push(ROUTES.MY_ASSIGNMENT_DETAIL(assignment.assignmentId))}
            backLabel="Bài tập"
            wrapperClassName="static shrink-0"
          />
        )}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <ChatMain
            character={activeCharacter}
            contextId={contextId}
            sessionId={activeSessionId}
            onSessionCreated={handleSessionCreated}
            onStartExamFromChat={(questionCount) => handleStartExamSession(questionCount, activeSessionId)}
            returnToSessionId={sessions?.find((session) => session.id === activeSessionId)?.sourceSessionId}
            onReturnToSession={setActiveSessionId}
            initializingLabel={isStartingExam ? `${activeCharacter.name} đang chuẩn bị câu hỏi vấn đáp...` : undefined}
            toggleRightPanel={() => setIsRightPanelOpen(!isRightPanelOpen)}
            isRightOpen={isRightPanelOpen}
            onOpenCitation={(quote) => setCitationRequest({ quote })}
            isTokenExhausted={isTokenExhausted}
            onTokenExhausted={() => setTokenExhaustedFor(tokenExhaustionKey)}
          />
        </div>
      </div>
      <ChatRightPanel
        activeCharacter={activeCharacter}
        onSelectCharacter={handleSelectCharacter}
        isOpen={isRightPanelOpen}
        setIsOpen={setIsRightPanelOpen}
        characterId={characterId}
        contextId={contextId}
        sessions={sessions ?? []}
        isLoadingSessions={isLoadingSessions}
        activeSessionId={activeSessionId}
        onSelectSession={setActiveSessionId}
        onNewSession={handleStartNewSession}
        onNewExamSession={handleStartExamSession}
        onDeleteSession={handleDeleteSession}
        onOpenDocument={(documentId) => setCitationRequest({ documentId })}
        hideOnDesktop={!!citationRequest}
      />
      {citationRequest && (
        <DocumentCitationDialog
          quote={citationRequest.quote}
          initialDocumentId={citationRequest.documentId}
          characterId={characterId}
          contextId={contextId}
          contextIds={
            activeCharacter?.contexts?.map((c) => c.contextId) ??
            (contextId ? [contextId] : [])
          }
          onClose={() => setCitationRequest(null)}
        />
      )}
    </div>
  );
}
