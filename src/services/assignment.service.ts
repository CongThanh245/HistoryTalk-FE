// src/services/assignment.service.ts
// Sprint 6 — bai tap (US-SP6-04, US-SP6-05) va hoc sinh trong lop (US-SP6-01).
// Type bam theo DTO Java: dto/assignment/*, dto/classroom/ClassroomStudentResponse...
import { axiosClient } from "@/configs/axios.client";
import { useAuthStore } from "@/store/auth.store";
import { fromPagination, type ApiPage, type Gender, type StudentImportResult } from "@/services/school.service";
import { mapQuizQuestion, type QuizQuestion } from "@/services/quiz.service";
import { withServerPage } from "@/lib/utils/pagination";

// ─── Enums ─────────────────────────────────────────────────────────────────

export type AssignmentType =
  | "CONTEXT_READING"
  | "AI_CHAT_ROLEPLAY"
  | "QUIZ_TEST"
  | "BATTLE_MAP_MEMORY"
  | "VISUAL_NOVEL_READING";
export type AssignmentStatus = "ACTIVE" | "CANCELLED" | "ARCHIVED";
export type SubmissionStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "LATE_SUBMITTED"
  | "MISSED"
  | "EXEMPTED"
  | "INVALIDATED";
export type AntiCheatEventType = "TAB_SWITCH" | "WINDOW_BLUR" | "PAGE_LEAVE";

// ─── Teacher ───────────────────────────────────────────────────────────────

export interface TeacherAssignment {
  assignmentId: string;
  classroomId: string;
  className: string;
  title: string;
  description: string | null;
  assignmentType: AssignmentType;
  targetId: string;
  targetTitle: string | null;
  /** LocalDateTime, khong co mui gio. */
  deadline: string;
  minRequirement: number | null;
  examQuestionCount?: number | null;
  timeLimitSeconds?: number | null;
  status: AssignmentStatus;
  totalStudents: number;
  submittedCount: number;
  lateSubmittedCount: number;
  inProgressCount: number;
  notStartedCount: number;
  createdAt: string;
}

export interface SubmissionItem {
  submissionId: string;
  studentId: string;
  studentCode: string | null;
  fullName: string;
  email: string | null;
  status: SubmissionStatus;
  /** Diem thang 10 do BE tu cham. */
  score: number | null;
  messageCount: number | null;
  readingDurationSeconds: number | null;
  startedAt: string | null;
  submittedAt: string | null;
  tabSwitchCount?: number;
  totalAwaySeconds?: number;
  hasViolation?: boolean;
  originalScore?: number | null;
  invalidatedAt?: string | null;
  invalidationReason?: string | null;
  quizSessionId?: string | null;
  chatSessionId?: string | null;
  examSessionId?: string | null;
  examScore?: number | null;
  examCorrectCount?: number | null;
  examPartialCount?: number | null;
  examIncorrectCount?: number | null;
  examTotalQuestions?: number | null;
  mapAccuracyPercent?: number | null;
  mapCompareCount?: number | null;
  mapAttempt?: unknown;
  mapResult?: BattleMapServerResult | null;
  vnCompletedNodesCount?: number | null;
  vnQuizCorrectCount?: number | null;
  vnQuizTotalCount?: number | null;
  vnEndNodeId?: string | null;
}

export interface BattleMapServerResult {
  percent: number;
  matches: { answerId: string; attemptId: string; score: number }[];
  missedIds: string[];
  extraIds: string[];
  answerCount: number;
  attemptCount: number;
}

export interface AntiCheatEventLog {
  logId: string;
  eventType: AntiCheatEventType;
  leftAt: string;
  returnedAt: string | null;
  awayDurationSeconds: number;
  createdAt: string;
}

export interface LogAntiCheatEventPayload {
  eventType: AntiCheatEventType;
  leftAt: string;
  returnedAt?: string | null;
  awayDurationMs: number;
}

export interface AntiCheatSummary {
  submissionId: string;
  logged: boolean;
  tabSwitchCount: number;
  totalAwaySeconds: number;
}

export interface ReadingHeartbeatResponse {
  readingDurationSeconds: number;
  minRequirement: number;
  estimatedScore: number;
}

export interface BattleMapCompareResponse {
  mapAccuracyPercent: number;
  mapResult: BattleMapServerResult;
  mapCompareCount: number;
  maxCompareCount: number;
  penaltyPerCompare: number;
  estimatedScore: number;
}

export interface AssignmentGradebook {
  assignmentId: string;
  classroomId: string;
  className: string;
  title: string;
  description: string | null;
  assignmentType: AssignmentType;
  targetId: string;
  targetTitle: string | null;
  deadline: string;
  minRequirement: number | null;
  examQuestionCount?: number | null;
  timeLimitSeconds?: number | null;
  status: AssignmentStatus;
  totalAssignedStudents: number;
  totalSubmittedStudents: number;
  submissions: SubmissionItem[];
}

export interface CreateAssignmentPayload {
  classId: string;
  title: string;
  description?: string;
  assignmentType: AssignmentType;
  targetId: string;
  /** "YYYY-MM-DDTHH:mm:ss" (LocalDateTime, phai o tuong lai). */
  deadline: string;
  /** CHAT: so tin nhan toi thieu Buoc 1 (mac dinh 5). READING: giay doc. MAP: % muc tieu (1-100). VN: giay doc (mac dinh 30). */
  minRequirement?: number;
  /** AI_CHAT_ROLEPLAY: so cau van dap Buoc 2 (3-10, mac dinh 5). */
  examQuestionCount?: number;
  /** QUIZ_TEST: gioi han thoi gian lam bai (giay, 60-10800; override bo de). */
  timeLimitSeconds?: number;
}

export interface UpdateAssignmentPayload {
  title?: string;
  description?: string;
  deadline?: string;
  minRequirement?: number;
  examQuestionCount?: number;
  timeLimitSeconds?: number;
  status?: AssignmentStatus;
}

export interface TeacherAssignmentListParams {
  status?: AssignmentStatus;
  page?: number;
  size?: number;
}

// ─── Student ───────────────────────────────────────────────────────────────

export interface StudentAssignment {
  assignmentId: string;
  classroomId: string;
  className: string;
  title: string;
  description: string | null;
  assignmentType: AssignmentType;
  targetId: string;
  targetTitle: string | null;
  deadline: string;
  minRequirement: number | null;
  examQuestionCount?: number | null;
  timeLimitSeconds?: number | null;
  submissionStatus: SubmissionStatus;
  score: number | null;
  messageCount: number | null;
  readingDurationSeconds: number | null;
  startedAt: string | null;
  submittedAt: string | null;
  /** Jackson serialize `boolean isExpired` thanh `expired`. */
  expired: boolean;
  tabSwitchCount?: number;
  totalAwaySeconds?: number;
  invalidatedAt?: string | null;
  invalidationReason?: string | null;
  quizSessionId?: string | null;
  chatSessionId?: string | null;
  examSessionId?: string | null;
  examScore?: number | null;
  examCorrectCount?: number | null;
  examPartialCount?: number | null;
  examIncorrectCount?: number | null;
  examTotalQuestions?: number | null;
  mapAccuracyPercent?: number | null;
  mapCompareCount?: number | null;
  mapAttempt?: unknown;
  mapResult?: BattleMapServerResult | null;
  vnCompletedNodesCount?: number | null;
  vnQuizCorrectCount?: number | null;
  vnQuizTotalCount?: number | null;
  vnEndNodeId?: string | null;
}

export interface StudentSubmission {
  submissionId: string;
  assignmentId: string;
  status: SubmissionStatus;
  score: number | null;
  messageCount: number | null;
  readingDurationSeconds: number | null;
  startedAt: string | null;
  submittedAt: string | null;
  tabSwitchCount?: number;
  totalAwaySeconds?: number;
  invalidatedAt?: string | null;
  invalidationReason?: string | null;
  quizSessionId?: string | null;
  chatSessionId?: string | null;
  examSessionId?: string | null;
  examScore?: number | null;
  examCorrectCount?: number | null;
  examPartialCount?: number | null;
  examIncorrectCount?: number | null;
  examTotalQuestions?: number | null;
  mapAccuracyPercent?: number | null;
  mapCompareCount?: number | null;
  mapAttempt?: unknown;
  mapResult?: BattleMapServerResult | null;
  vnCompletedNodesCount?: number | null;
  vnQuizCorrectCount?: number | null;
  vnQuizTotalCount?: number | null;
  vnEndNodeId?: string | null;
}

export interface StudentAssignmentListParams {
  classroomId?: string;
  status?: SubmissionStatus;
  page?: number;
  size?: number;
}

export interface SubmitAssignmentPayload {
  quizSessionId?: string;
  chatSessionId?: string;
  examSessionId?: string;
  finalActiveDeltaSeconds?: number;
  battleMapAttempt?: unknown;
  battleMapAspect?: number;
  visitedNodeIds?: string[];
  storyQuizAnswers?: Record<string, string>;
}

// ─── Classroom students ────────────────────────────────────────────────────

export interface ClassroomStudent {
  studentId: string;
  studentCode: string | null;
  userName: string | null;
  fullName: string;
  email: string | null;
  dob: string | null;
  gender: Gender | null;
  phoneNumber: string | null;
  token: number | null;
  joinedAt: string | null;
  status: string | null;
}

/** /available-students tra StudentResponse (hoc sinh cua truong chua thuoc lop). */
export interface AvailableStudent {
  uid: string;
  studentCode: string | null;
  userName: string | null;
  fullName: string;
  email: string | null;
  token: number | null;
  active: boolean | null;
}

export interface BatchEnrollResult {
  classroomId: string;
  className: string;
  totalRequested: number;
  successCount: number;
  alreadyEnrolledCount: number;
  currentStudentCount: number;
  notes: string[];
}

export interface ClassroomStudentListParams {
  search?: string;
  page?: number;
  size?: number;
}

export type PromotionCandidateStatus =
  | "ELIGIBLE"
  | "ALREADY_IN_TARGET_CLASS"
  | "ALREADY_IN_ACTIVE_CLASS"
  | "DEACTIVATED";

export interface PromotionCandidate {
  studentId: string;
  studentCode: string | null;
  userName: string | null;
  fullName: string;
  email: string | null;
  dob: string | null;
  gender: Gender | null;
  phoneNumber: string | null;
  eligibilityStatus: PromotionCandidateStatus;
  currentActiveClassroomId: string | null;
  currentActiveClassroomName: string | null;
  note: string | null;
}

export interface PromotionCandidatesResponse {
  sourceClassroomId: string;
  sourceClassName: string;
  sourceGradeLevel: number | null;
  sourceAcademicYear: number | null;
  sourceStatus: string;
  totalStudents: number;
  eligibleCount: number;
  alreadyInTargetCount: number;
  alreadyInOtherActiveClassCount: number;
  deactivatedCount: number;
  candidates: PromotionCandidate[];
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapStudentAssignment(raw: StudentAssignment & { isExpired?: boolean }): StudentAssignment {
  return {
    ...raw,
    score: toNumber(raw.score),
    ...(raw.examScore !== undefined ? { examScore: toNumber(raw.examScore) } : {}),
    ...(raw.mapAccuracyPercent !== undefined ? { mapAccuracyPercent: toNumber(raw.mapAccuracyPercent) } : {}),
    expired: Boolean(raw.expired ?? raw.isExpired),
  };
}

function mapSubmission<
  T extends {
    score: number | null;
    originalScore?: number | null;
    examScore?: number | null;
    mapAccuracyPercent?: number | null;
  },
>(raw: T): T {
  return {
    ...raw,
    score: toNumber(raw.score),
    ...(raw.originalScore !== undefined ? { originalScore: toNumber(raw.originalScore) } : {}),
    ...(raw.examScore !== undefined ? { examScore: toNumber(raw.examScore) } : {}),
    ...(raw.mapAccuracyPercent !== undefined ? { mapAccuracyPercent: toNumber(raw.mapAccuracyPercent) } : {}),
  };
}

// ─── Service ───────────────────────────────────────────────────────────────

export const assignmentService = {
  // Teacher
  create: async (payload: CreateAssignmentPayload): Promise<TeacherAssignment> => {
    const res = await axiosClient.post("/teacher/assignments", payload);
    return res.data.data;
  },
  listByClassroom: async (
    classroomId: string,
    params: TeacherAssignmentListParams = {},
  ): Promise<ApiPage<TeacherAssignment>> => {
    const res = await axiosClient.get(`/teacher/assignments/classroom/${classroomId}`, { params: withServerPage(params) });
    return fromPagination<TeacherAssignment>(res.data);
  },
  getGradebook: async (assignmentId: string): Promise<AssignmentGradebook> => {
    const res = await axiosClient.get(`/teacher/assignments/${assignmentId}`);
    const data = res.data.data as AssignmentGradebook;
    return { ...data, submissions: (data.submissions ?? []).map(mapSubmission) };
  },
  update: async (assignmentId: string, payload: UpdateAssignmentPayload): Promise<TeacherAssignment> => {
    const res = await axiosClient.put(`/teacher/assignments/${assignmentId}`, payload);
    return res.data.data;
  },
  cancel: async (assignmentId: string): Promise<void> => {
    await axiosClient.delete(`/teacher/assignments/${assignmentId}`);
  },
  getAntiCheatLogs: async (assignmentId: string, submissionId: string): Promise<AntiCheatEventLog[]> => {
    const res = await axiosClient.get(`/teacher/assignments/${assignmentId}/submissions/${submissionId}/anti-cheat-logs`);
    return res.data.data ?? [];
  },
  invalidateSubmission: async (assignmentId: string, submissionId: string, reason?: string): Promise<SubmissionItem> => {
    const res = await axiosClient.post(`/teacher/assignments/${assignmentId}/submissions/${submissionId}/invalidate`, {
      reason: reason?.trim() || undefined,
    });
    return mapSubmission(res.data.data);
  },
  restoreSubmission: async (assignmentId: string, submissionId: string): Promise<SubmissionItem> => {
    const res = await axiosClient.post(`/teacher/assignments/${assignmentId}/submissions/${submissionId}/restore`);
    return mapSubmission(res.data.data);
  },

  // Student
  listMine: async (params: StudentAssignmentListParams = {}): Promise<ApiPage<StudentAssignment>> => {
    const res = await axiosClient.get("/student/assignments", { params: withServerPage(params) });
    const page = fromPagination<StudentAssignment>(res.data);
    return { ...page, items: page.items.map(mapStudentAssignment) };
  },
  getMine: async (assignmentId: string): Promise<StudentAssignment> => {
    const res = await axiosClient.get(`/student/assignments/${assignmentId}`);
    return mapStudentAssignment(res.data.data);
  },
  /**
   * The assignment's own quiz session: created on first open, the same one afterwards, so its time limit runs from
   * the first start (POST /student/assignments/{id}/quiz-session).
   */
  openQuizSession: async (assignmentId: string): Promise<AssignmentQuizSession> => {
    const res = await axiosClient.post(`/student/assignments/${assignmentId}/quiz-session`);
    const raw = res.data.data;
    return {
      sessionId: raw.sessionId,
      questions: (raw.questions ?? []).map(mapQuizQuestion),
      startedAtMs: raw.startedAtMs ?? null,
      serverTimeMs: raw.serverTimeMs ?? null,
      limitedTime: raw.limitedTime ?? null,
      resumed: !!raw.resumed,
    };
  },
  start: async (assignmentId: string): Promise<StudentSubmission> => {
    const res = await axiosClient.post(`/student/assignments/${assignmentId}/start`);
    return mapSubmission(res.data.data);
  },
  submit: async (assignmentId: string, payload: SubmitAssignmentPayload = {}): Promise<StudentSubmission> => {
    const res = await axiosClient.post(`/student/assignments/${assignmentId}/submit`, payload);
    return mapSubmission(res.data.data);
  },
  logAntiCheatEvent: async (assignmentId: string, payload: LogAntiCheatEventPayload): Promise<AntiCheatSummary> => {
    const res = await axiosClient.post(`/student/assignments/${assignmentId}/anti-cheat/events`, payload);
    return res.data.data;
  },
  logAntiCheatEventKeepalive: (assignmentId: string, payload: LogAntiCheatEventPayload): void => {
    if (typeof window === "undefined") return;
    const baseUrl = axiosClient.defaults.baseURL ?? "";
    const token = useAuthStore.getState().tokens?.accessToken;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    void fetch(`${baseUrl}/student/assignments/${encodeURIComponent(assignmentId)}/anti-cheat/events`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  },
  recordReadingHeartbeat: async (assignmentId: string, activeDeltaSeconds: number): Promise<ReadingHeartbeatResponse> => {
    const res = await axiosClient.post(`/student/assignments/${assignmentId}/reading/heartbeat`, {
      activeDeltaSeconds,
    });
    const data = res.data.data as ReadingHeartbeatResponse;
    return { ...data, estimatedScore: toNumber(data.estimatedScore) ?? 0 };
  },
  compareBattleMap: async (
    assignmentId: string,
    battleMapAttempt: unknown,
    battleMapAspect: number,
  ): Promise<BattleMapCompareResponse> => {
    const res = await axiosClient.post(`/student/assignments/${assignmentId}/battle-map/compare`, {
      battleMapAttempt,
      battleMapAspect,
    });
    const data = res.data.data as BattleMapCompareResponse;
    return {
      ...data,
      mapAccuracyPercent: toNumber(data.mapAccuracyPercent) ?? 0,
      penaltyPerCompare: toNumber(data.penaltyPerCompare) ?? 1,
      estimatedScore: toNumber(data.estimatedScore) ?? 0,
    };
  },
};

export const classroomStudentService = {
  list: async (classId: string, params: ClassroomStudentListParams = {}): Promise<ApiPage<ClassroomStudent>> => {
    const res = await axiosClient.get(`/classrooms/${classId}/students`, { params: withServerPage(params) });
    return fromPagination<ClassroomStudent>(res.data);
  },
  listAvailable: async (classId: string, params: ClassroomStudentListParams = {}): Promise<ApiPage<AvailableStudent>> => {
    const res = await axiosClient.get(`/classrooms/${classId}/available-students`, { params: withServerPage(params) });
    return fromPagination<AvailableStudent>(res.data);
  },
  listPromotionCandidates: async (
    sourceClassId: string,
    targetClassroomId?: string,
  ): Promise<PromotionCandidatesResponse> => {
    const res = await axiosClient.get(`/classrooms/${sourceClassId}/promotion-candidates`, {
      params: targetClassroomId ? { targetClassroomId } : undefined,
    });
    return res.data.data;
  },
  enroll: async (classId: string, studentIds: string[]): Promise<BatchEnrollResult> => {
    const res = await axiosClient.post(`/classrooms/${classId}/students/batch`, { studentIds });
    return res.data.data;
  },
  /** `defaultInitialToken=0`: students spend from the shared school pool, so nothing is handed out on import. */
  importCsv: async (classId: string, file: File): Promise<StudentImportResult> => {
    const form = new FormData();
    form.append("file", file);
    const res = await axiosClient.post(`/classrooms/${classId}/students/import-csv`, form, {
      params: { defaultInitialToken: 0 },
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 180_000,
    });
    return res.data.data;
  },
  remove: async (classId: string, studentId: string): Promise<void> => {
    await axiosClient.delete(`/classrooms/${classId}/students/${studentId}`);
  },
  transfer: async (fromClassId: string, targetClassroomId: string, studentIds: string[]): Promise<unknown> => {
    const res = await axiosClient.post(`/classrooms/${fromClassId}/students/transfer`, { targetClassroomId, studentIds });
    return res.data.data;
  },
};

/** A quiz assignment's one session (see assignmentService.openQuizSession). Times are epoch ms of the server. */
export interface AssignmentQuizSession {
  sessionId: string;
  questions: QuizQuestion[];
  startedAtMs: number | null;
  serverTimeMs: number | null;
  /** Seconds; null = no time limit. */
  limitedTime: number | null;
  /** The student came back to a session already started. */
  resumed: boolean;
}
