import { axiosClient } from "@/configs/axios.client";
import { fromServerPage, withServerPage } from "@/lib/utils/pagination";
import {
  parseQuestionData,
  parseQuestionType,
  type QuestionData,
  type QuestionType,
} from "@/features/quiz/question-data";

export type StaffQuizEra =
  | "ANCIENT"
  | "MEDIEVAL"
  | "MODERN"
  | "CONTEMPORARY";

export type QuestionDifficulty = "EASY" | "MEDIUM" | "HARD";

// ── Question ───────────────────────────────────────────────

export interface StaffQuizQuestion {
  questionId: string;
  content: string;
  questionType: QuestionType;
  /** Staff luon nhan questionData day du (co dap an). */
  questionData: QuestionData;
  explanation?: string;
  difficulty?: QuestionDifficulty;
}

export interface CreateQuestionPayload {
  content: string;
  questionType: QuestionType;
  questionData: QuestionData;
  explanation?: string;
  /** Do kho cua tung cau hoi; BE bat buoc khi tao, FE mac dinh MEDIUM neu khong truyen. */
  difficulty?: QuestionDifficulty;
}

// ── QuizSet ────────────────────────────────────────────────

export interface StaffQuizSet {
  quizId: string;
  title: string;
  era: StaffQuizEra;
  playCount: number;
  contextId: string;
  contextTitle: string;
  createdBy: string | { uid?: string; userName?: string };
  createdDate: string;
  updatedDate: string;
  isPublished: boolean;
  timeLimitSeconds?: number | null;
  deletedAt?: string | null;
  questions: StaffQuizQuestion[];
}

// ── Params & Responses ─────────────────────────────────────

export interface GetStaffQuizzesParams {
  search?: string;
  era?: StaffQuizEra;
  page?: number;
  size?: number;
}

export interface GetStaffQuizzesResponse {
  content: StaffQuizSet[];
  totalElements: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  hasNext: boolean;
  hasPrevious: boolean;
}


// ── Payloads ───────────────────────────────────────────────

export interface CreateQuizPayload {
  title: string;
  contextId: string;
  questions: CreateQuestionPayload[];
  isPublished?: boolean;
  timeLimitSeconds?: number;
}

export interface UpdateQuizPayload {
  title?: string;
  contextId?: string;
  isPublished?: boolean;
  /** 0 = bo gioi han, 60..10800 = gioi han theo giay. */
  timeLimitSeconds?: number;
}

export type UpdateQuestionPayload = Partial<CreateQuestionPayload>;

// ── Question Bank ─────────────────────────────────────────

export interface QuestionBankItem extends StaffQuizQuestion {
  /** Cau hoi dang duoc gan vao it nhat 1 quiz. */
  assignedToQuiz: boolean;
}

export interface GetQuestionBankParams {
  questionType?: QuestionType;
  difficulty?: QuestionDifficulty;
  search?: string;
  page?: number;
  size?: number;
}

export interface GetQuestionBankResponse {
  content: QuestionBankItem[];
  totalElements: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

// ── Import CSV Types ──────────────────────────────────────

// One CSV = one draft quiz; title and context come from the form, each CSV row is a question.
export interface ImportQuizFromCsvPayload {
  file: File;
  contextId: string;
  title: string;
}

type RawStaffQuizQuestion = Record<string, unknown>;

type RawStaffQuizSet = Partial<Omit<StaffQuizSet, "questions">> & {
  questions?: RawStaffQuizQuestion[];
};

// ── Map functions ──────────────────────────────────────────

function parseDifficulty(value: unknown): QuestionDifficulty | undefined {
  return value === "EASY" || value === "MEDIUM" || value === "HARD" ? value : undefined;
}

export function mapStaffQuestion(raw: RawStaffQuizQuestion): StaffQuizQuestion {
  return {
    questionId: typeof raw.questionId === "string" ? raw.questionId : "",
    content: typeof raw.content === "string" ? raw.content : "",
    questionType: parseQuestionType(raw.questionType),
    questionData: parseQuestionData(raw),
    explanation: typeof raw.explanation === "string" ? raw.explanation : undefined,
    difficulty: parseDifficulty(raw.difficulty),
  };
}

export function mapQuestionBankItem(raw: RawStaffQuizQuestion): QuestionBankItem {
  return {
    ...mapStaffQuestion(raw),
    assignedToQuiz: Boolean(raw.assignedToQuiz),
  };
}

export function mapStaffQuizSet(raw: RawStaffQuizSet): StaffQuizSet {
  return {
    quizId: raw.quizId ?? "",
    title: raw.title ?? "",
    era: raw.era as StaffQuizEra,
    playCount: raw.playCount ?? 0,
    contextId: raw.contextId ?? "",
    contextTitle: raw.contextTitle ?? "",
    createdBy: raw.createdBy ?? "",
    createdDate: raw.createdDate ?? "",
    updatedDate: raw.updatedDate ?? "",
    isPublished: raw.isPublished ?? false,
    timeLimitSeconds: typeof raw.timeLimitSeconds === "number" ? raw.timeLimitSeconds : null,
    deletedAt: raw.deletedAt ?? null,
    questions: (raw.questions ?? []).map(mapStaffQuestion),
  };
}

// ── Service Methods ────────────────────────────────────────

export const staffQuizService = {
  // GET /staff/quizzes
  getAll: async (
    params?: GetStaffQuizzesParams,
  ): Promise<GetStaffQuizzesResponse> => {
    const res = await axiosClient.get("/staff/quizzes", { params: withServerPage(params) });
    const raw = res.data.data;
    return {
      ...raw,
      currentPage: fromServerPage(raw?.currentPage),
      content: (raw.content ?? []).map(mapStaffQuizSet),
    };
  },

  // GET /staff/quizzes/:quizId
  getById: async (quizId: string): Promise<StaffQuizSet> => {
    const res = await axiosClient.get(`/staff/quizzes/${quizId}`);
    return mapStaffQuizSet(res.data.data);
  },

  // POST /staff/quizzes
  create: async (payload: CreateQuizPayload): Promise<StaffQuizSet> => {
    const res = await axiosClient.post("/staff/quizzes", toContractQuizPayload(payload));
    return mapStaffQuizSet(res.data.data);
  },

  // PUT /staff/quizzes/:quizId
  updateQuiz: async (
    quizId: string,
    payload: UpdateQuizPayload,
  ): Promise<StaffQuizSet> => {
    const res = await axiosClient.put(
      `/staff/quizzes/${quizId}`,
      toContractQuizPayload(payload),
    );
    return mapStaffQuizSet(res.data.data);
  },

  // DELETE /staff/quizzes/:quizId
  permanentDelete: async (quizId: string): Promise<void> => {
    await axiosClient.delete(`/staff/quizzes/${quizId}`);
  },

  // PATCH /staff/quizzes/:quizId/soft-delete
  softDelete: async (quizId: string): Promise<void> => {
    await axiosClient.patch(`/staff/quizzes/${quizId}/soft-delete`);
  },

  // POST /staff/quizzes/:quizId/questions
  addQuestion: async (
    quizId: string,
    payload: CreateQuestionPayload,
  ): Promise<StaffQuizQuestion> => {
    const res = await axiosClient.post(
      `/staff/quizzes/${quizId}/questions`,
      toContractQuestionPayload({ difficulty: "MEDIUM", ...payload }),
    );
    return mapStaffQuestion(res.data.data);
  },

  // PUT /staff/quizzes/:quizId/questions/:questionId
  updateQuestion: async (
    quizId: string,
    questionId: string,
    payload: UpdateQuestionPayload,
  ): Promise<void> => {
    await axiosClient.put(
      `/staff/quizzes/${quizId}/questions/${questionId}`,
      toContractQuestionPayload(payload),
    );
  },

  // DELETE /staff/quizzes/:quizId/questions/:questionId
  deleteQuestion: async (
    quizId: string,
    questionId: string,
  ): Promise<void> => {
    await axiosClient.delete(
      `/staff/quizzes/${quizId}/questions/${questionId}`,
    );
  },

  // GET /staff/quizzes/import/template — UTF-8 (BOM) sample with one row per question type, straight from the backend
  // so the columns always match what the importer accepts.
  downloadImportTemplate: async (): Promise<Blob> => {
    const res = await axiosClient.get("/staff/quizzes/import/template", { responseType: "blob" });
    return res.data as Blob;
  },

  // POST /staff/quizzes/import
  // All-or-nothing: any bad row fails with 400 listing every bad row ("Câu hỏi N: ..."), nothing saved.
  importFromCsv: async ({ file, contextId, title }: ImportQuizFromCsvPayload): Promise<StaffQuizSet> => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("contextId", contextId);
    formData.append("title", title);
    const res = await axiosClient.post("/staff/quizzes/import", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });
    return mapStaffQuizSet(res.data.data);
  },


  // ── Question Bank ───────────────────────────────────────

  // GET /staff/question-bank?questionType=&search=&page=&size= (BE is 1-based; FE passes a 0-based index)
  getQuestionBank: async (
    params?: GetQuestionBankParams,
  ): Promise<GetQuestionBankResponse> => {
    const res = await axiosClient.get("/staff/question-bank", { params: withServerPage(params) });
    const raw = res.data.data;
    return {
      ...raw,
      currentPage: fromServerPage(raw?.currentPage),
      content: (raw.content ?? []).map(mapQuestionBankItem),
    };
  },

  // POST /staff/question-bank
  createBankQuestion: async (payload: CreateQuestionPayload): Promise<QuestionBankItem> => {
    const res = await axiosClient.post(
      "/staff/question-bank",
      toContractQuestionPayload({ difficulty: "MEDIUM", ...payload }),
    );
    return mapQuestionBankItem(res.data.data);
  },

  // PUT /staff/question-bank/:questionId
  updateBankQuestion: async (
    questionId: string,
    payload: UpdateQuestionPayload,
  ): Promise<QuestionBankItem> => {
    const res = await axiosClient.put(
      `/staff/question-bank/${questionId}`,
      toContractQuestionPayload(payload),
    );
    return mapQuestionBankItem(res.data.data);
  },

  // PATCH /staff/question-bank/:questionId/soft-delete
  softDeleteBankQuestion: async (questionId: string): Promise<void> => {
    await axiosClient.patch(`/staff/question-bank/${questionId}/soft-delete`);
  },

  // POST /staff/question-bank/:questionId/attach/:quizId
  attachBankQuestion: async (questionId: string, quizId: string): Promise<void> => {
    await axiosClient.post(`/staff/question-bank/${questionId}/attach/${quizId}`);
  },

  // DELETE /staff/question-bank/:questionId/detach/:quizId
  detachBankQuestion: async (questionId: string, quizId: string): Promise<void> => {
    await axiosClient.delete(`/staff/question-bank/${questionId}/detach/${quizId}`);
  },
};

// ── Internal helpers ───────────────────────────────────────

export function toContractQuestionPayload(question: UpdateQuestionPayload) {
  return {
    ...(question.content !== undefined && { content: question.content }),
    ...(question.questionType !== undefined && { questionType: question.questionType }),
    ...(question.questionData !== undefined && { questionData: question.questionData }),
    ...(question.explanation !== undefined && { explanation: question.explanation }),
    ...(question.difficulty !== undefined && { difficulty: question.difficulty }),
  };
}

export function toContractQuizPayload(payload: CreateQuizPayload | UpdateQuizPayload) {
  return {
    ...(payload.title !== undefined && { title: payload.title }),
    ...(payload.contextId !== undefined && { contextId: payload.contextId }),
    ...(payload.isPublished !== undefined && { isPublished: payload.isPublished }),
    ...(payload.timeLimitSeconds !== undefined && { timeLimitSeconds: payload.timeLimitSeconds }),
    ...("questions" in payload && {
      questions: payload.questions.map((q) => toContractQuestionPayload({ difficulty: "MEDIUM", ...q })),
    }),
  };
}
