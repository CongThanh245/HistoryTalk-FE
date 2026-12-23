"use client";

import { useCallback, useMemo, useState } from "react";
import { nextNodeId } from "./graph-utils";
import { DEFAULT_BACKGROUND, findCharacter } from "./story-assets";
import { NARRATOR_LABEL } from "./story-meta";
import type { StoryFlowEdge, StoryFlowNode } from "./types";

export type LogEntry = { id: string; speaker: string; text: string; tone?: "choice" | "question" };

type QuizResult = { pickedId: string; correct: boolean };

/** What the player showed before a step, so "back" can show it again exactly as it was left. */
type Snapshot = { currentId: string | null; background: string; logLength: number; quiz: QuizResult | null };

/** Background in effect at a node: the nearest line before it that set one. */
function backgroundBefore(nodes: StoryFlowNode[], edges: StoryFlowEdge[], id: string) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  let current: string | undefined = id;
  while (current && !seen.has(current)) {
    seen.add(current);
    const d = byId.get(current)?.data;
    if (d?.kind === "line" && d.background) return d.background;
    current = edges.find((e) => e.target === current)?.source;
  }
  return DEFAULT_BACKGROUND;
}

export interface StoryEngineInitialState {
  nodeId?: string | null;
  visitedNodeIds?: string[];
  quizAnswers?: Record<string, string>;
}

/**
 * Walks a story graph for the visual-novel player. Pure client state, so the
 * same hook can drive the staff preview and (later) the learner screen.
 */
export function useStoryEngine(
  nodes: StoryFlowNode[],
  edges: StoryFlowEdge[],
  startAt?: string | null,
  initialState?: StoryEngineInitialState | null,
) {
  const startId = useMemo(() => {
    if (startAt && nodes.some((n) => n.id === startAt)) return startAt;
    const start = nodes.find((n) => n.data.kind === "start");
    return start ? nextNodeId(edges, start.id, "next") : null;
  }, [nodes, edges, startAt]);

  const initialNodeId =
    initialState?.nodeId && nodes.some((n) => n.id === initialState.nodeId)
      ? initialState.nodeId
      : startId;
  const initialQuizAnswers = initialState?.quizAnswers ?? {};
  const initialScore = useMemo(() => {
    let correct = 0;
    let total = 0;
    for (const [qNodeId, pickedId] of Object.entries(initialQuizAnswers)) {
      const qNode = nodes.find((n) => n.id === qNodeId);
      if (qNode?.data.kind === "quiz") {
        total += 1;
        if (pickedId === qNode.data.correctId) correct += 1;
      }
    }
    return { correct, total };
  }, [nodes, initialQuizAnswers]);

  const [currentId, setCurrentId] = useState<string | null>(initialNodeId);
  const [background, setBackground] = useState(() => (initialNodeId ? backgroundBefore(nodes, edges, initialNodeId) : DEFAULT_BACKGROUND));
  const [log, setLog] = useState<LogEntry[]>([]);
  const [quiz, setQuiz] = useState<QuizResult | null>(() => {
    const cur = nodes.find((n) => n.id === initialNodeId);
    if (cur?.data.kind === "quiz" && initialQuizAnswers[cur.id]) {
      const pickedId = initialQuizAnswers[cur.id];
      return { pickedId, correct: pickedId === cur.data.correctId };
    }
    return null;
  });
  const [score, setScore] = useState(initialScore);
  const [steps, setSteps] = useState(0);
  const [visitedNodeIds, setVisitedNodeIds] = useState<string[]>(() =>
    initialState?.visitedNodeIds && initialState.visitedNodeIds.length > 0
      ? initialState.visitedNodeIds
      : initialNodeId
        ? [initialNodeId]
        : [],
  );
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>(initialQuizAnswers);
  // Earlier screens, newest last. A quiz comes back answered: going back never lets a learner change an answer.
  const [trail, setTrail] = useState<Snapshot[]>([]);

  const node = useMemo(() => nodes.find((n) => n.id === currentId) ?? null, [nodes, currentId]);
  const speaker = node && "speakerId" in node.data ? findCharacter(node.data.speakerId) : null;
  const speakerName = speaker?.name ?? NARRATOR_LABEL;

  const pushLog = useCallback((entry: Omit<LogEntry, "id">) => {
    setLog((l) => [...l, { ...entry, id: `${l.length}` }]);
  }, []);

  const goTo = useCallback(
    (id: string | null) => {
      const target = nodes.find((n) => n.id === id);
      setTrail((t) => [...t, { currentId, background, logLength: log.length, quiz }]);
      if (target?.data.kind === "line" && target.data.background) setBackground(target.data.background);
      setQuiz(null);
      setSteps((s) => s + 1);
      if (id) {
        setVisitedNodeIds((prev) => (prev[prev.length - 1] === id ? prev : [...prev, id]));
      }
      // A missing target means a dangling branch: the player shows it as a dead end.
      setCurrentId(id ?? "__dead_end__");
    },
    [nodes, currentId, background, log.length, quiz],
  );

  /** Shows the previous screen again; the steps taken since are forgotten, answers given are kept. */
  const back = useCallback(() => {
    const previous = trail[trail.length - 1];
    if (!previous) return;
    setTrail((t) => t.slice(0, -1));
    setLog((l) => l.slice(0, previous.logLength));
    setBackground(previous.background);
    setQuiz(previous.quiz);
    setSteps((s) => s + 1);
    setCurrentId(previous.currentId);
  }, [trail]);

  /** Leave the current node through one of its handles. */
  const follow = useCallback(
    (handle: string) => {
      if (!node) return;
      goTo(nextNodeId(edges, node.id, handle));
    },
    [node, edges, goTo],
  );

  const advance = useCallback(() => {
    if (node?.data.kind !== "line") return;
    pushLog({ speaker: speakerName, text: node.data.text });
    follow("next");
  }, [node, speakerName, pushLog, follow]);

  const choose = useCallback(
    (optionId: string) => {
      if (node?.data.kind !== "choice") return;
      const picked = node.data.options.find((o) => o.id === optionId);
      if (node.data.prompt) pushLog({ speaker: speakerName, text: node.data.prompt, tone: "question" });
      if (picked) pushLog({ speaker: "Bạn", text: picked.label, tone: "choice" });
      follow(optionId);
    },
    [node, speakerName, pushLog, follow],
  );

  const answerQuiz = useCallback(
    (answerId: string) => {
      if (node?.data.kind !== "quiz" || quiz) return;
      const correct = answerId === node.data.correctId;
      setQuiz({ pickedId: answerId, correct });
      setQuizAnswers((prev) => ({ ...prev, [node.id]: answerId }));
      setScore((s) => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1 }));
      const picked = node.data.answers.find((a) => a.id === answerId);
      pushLog({ speaker: speakerName, text: node.data.question, tone: "question" });
      if (picked) pushLog({ speaker: "Bạn", text: `${picked.label} ${correct ? "✓" : "✗"}`, tone: "choice" });
    },
    [node, quiz, speakerName, pushLog],
  );

  const continueAfterQuiz = useCallback(() => {
    if (node?.data.kind !== "quiz" || !quiz) return;
    const wrongTarget = nextNodeId(edges, node.id, "wrong");
    // No wrong branch: everyone continues on the correct one.
    goTo(quiz.correct || !wrongTarget ? nextNodeId(edges, node.id, "correct") : wrongTarget);
  }, [node, quiz, edges, goTo]);

  const restart = useCallback(() => {
    setLog([]);
    setScore({ correct: 0, total: 0 });
    setSteps(0);
    setVisitedNodeIds(startId ? [startId] : []);
    setQuizAnswers({});
    setBackground(startId ? backgroundBefore(nodes, edges, startId) : DEFAULT_BACKGROUND);
    setQuiz(null);
    setTrail([]);
    setCurrentId(startId);
  }, [startId, nodes, edges]);

  return {
    node,
    isDeadEnd: currentId === "__dead_end__" || (!node && currentId !== null) || startId === null,
    speaker,
    speakerName,
    background,
    log,
    quiz,
    score,
    steps,
    visitedNodeIds,
    quizAnswers,
    reachedEnd: node?.data.kind === "end",
    advance,
    choose,
    answerQuiz,
    continueAfterQuiz,
    restart,
    back,
    canGoBack: trail.length > 0,
  };
}
