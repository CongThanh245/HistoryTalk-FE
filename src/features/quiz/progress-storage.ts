import type { QuizQuestion } from "@/services/quiz.service";
import type { AnswerData } from "@/features/quiz/question-data";

// v2: cau hoi dung questionType/questionData, cau tra loi dung answerData.
const KEY_PREFIX = "quiz-progress-v2:";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface SavedQuizProgress {
  quizId: string;
  sessionId: string;
  quizTitle: string;
  questions: QuizQuestion[];
  answers: Record<string, AnswerData>;
  limitedTime?: number;
  elapsedSeconds: number;
  flagged: string[];
  savedAt: number;
}

export function saveQuizProgress(progress: SavedQuizProgress): void {
  try {
    localStorage.setItem(KEY_PREFIX + progress.quizId, JSON.stringify(progress));
  } catch {
    // best-effort — khong lam gian doan trai nghiem lam bai neu ghi that bai
  }
}

export function loadQuizProgress(quizId: string): SavedQuizProgress | null {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + quizId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedQuizProgress;
    if (Date.now() - parsed.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(KEY_PREFIX + quizId);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearQuizProgress(quizId: string): void {
  try {
    localStorage.removeItem(KEY_PREFIX + quizId);
  } catch {
    // ignore
  }
}

// Draft riêng cho bài kiểm tra Assignment theo sessionId (không lẫn với luyện tập tự do).
const ASSIGNMENT_DRAFT_PREFIX = "assignment-quiz-draft-v1:";

export interface SavedAssignmentQuizDraft {
  sessionId: string;
  answers: Record<string, AnswerData>;
  flagged: string[];
  savedAt: number;
}

export function saveAssignmentQuizDraft(
  sessionId: string,
  answers: Record<string, AnswerData>,
  flagged: string[],
): void {
  try {
    const payload: SavedAssignmentQuizDraft = {
      sessionId,
      answers,
      flagged,
      savedAt: Date.now(),
    };
    localStorage.setItem(ASSIGNMENT_DRAFT_PREFIX + sessionId, JSON.stringify(payload));
  } catch {
    // best-effort
  }
}

export function loadAssignmentQuizDraft(sessionId: string): SavedAssignmentQuizDraft | null {
  try {
    const raw = localStorage.getItem(ASSIGNMENT_DRAFT_PREFIX + sessionId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedAssignmentQuizDraft;
    if (Date.now() - parsed.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(ASSIGNMENT_DRAFT_PREFIX + sessionId);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearAssignmentQuizDraft(sessionId: string): void {
  try {
    localStorage.removeItem(ASSIGNMENT_DRAFT_PREFIX + sessionId);
  } catch {
    // ignore
  }
}
