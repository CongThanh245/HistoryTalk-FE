// src/services/message-report.service.ts
// Reports of wrong or inappropriate AI chat answers. A student's or teacher's report goes to their School Admin,
// who may resolve it or escalate it to the System Admin; a customer's report goes to the System Admin directly.
// Shapes follow the Java DTOs (dto/report/*).
import { axiosClient } from "@/configs/axios.client";
import { fromServerPage, withServerPage } from "@/lib/utils/pagination";
import type { ApiPage } from "@/services/school.service";

export type MessageReportReason = "WRONG_FACT" | "INAPPROPRIATE" | "TECHNICAL" | "OTHER";

/** PENDING_SCHOOL waits for the School Admin, PENDING_SYSTEM for the System Admin. */
export type MessageReportStatus = "PENDING_SCHOOL" | "PENDING_SYSTEM" | "RESOLVED" | "REJECTED";

export interface MessageReport {
  id: string;
  /** Null for a general report, or once the chat has been deleted. */
  messageId: string | null;
  sessionId: string | null;
  characterName: string | null;
  /** Portrait of the character; not sent by the backend yet (the list falls back to an initial). */
  characterImage?: string | null;
  /** Title of the chat the report came from; not sent by the backend yet (falls back to a short id). */
  sessionTitle?: string | null;
  userQuestion: string | null;
  reportedContent: string | null;
  reason: MessageReportReason;
  description: string | null;
  status: MessageReportStatus;
  reporterId: string | null;
  reporterName: string | null;
  reporterEmail: string | null;
  reporterRole: string | null;
  schoolName: string | null;
  schoolHandledByName: string | null;
  schoolNote: string | null;
  schoolHandledAt: string | null;
  escalatedAt: string | null;
  systemHandledByName: string | null;
  systemNote: string | null;
  systemHandledAt: string | null;
  createdAt: string;
}

export interface CreateMessageReportPayload {
  /** The AI answer reported; leave out for a general report about the chat. */
  messageId?: string;
  reason: MessageReportReason;
  /** ≤ 1000 characters. */
  description?: string;
}

export interface ReviewMessageReportPayload {
  /** ESCALATE is for the School Admin only. */
  action: "RESOLVE" | "REJECT" | "ESCALATE";
  /** ≤ 500 characters. */
  note?: string;
}

export interface MessageReportListParams {
  status?: MessageReportStatus;
  /** 0-based. */
  page?: number;
  limit?: number;
}

interface ReportPage {
  content: MessageReport[];
  totalElements: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

function toPage(page: ReportPage | undefined): ApiPage<MessageReport> {
  const items = page?.content ?? [];
  return {
    items,
    page: fromServerPage(page?.currentPage),
    size: page?.pageSize ?? items.length,
    totalElements: page?.totalElements ?? items.length,
    totalPages: page?.totalPages ?? 1,
    hasNext: page?.hasNext ?? false,
    hasPrevious: page?.hasPrevious ?? false,
  };
}

export const messageReportService = {
  create: async (payload: CreateMessageReportPayload): Promise<MessageReport> => {
    const res = await axiosClient.post("/message-reports", payload);
    return res.data.data;
  },
  listMine: async (params: MessageReportListParams = {}): Promise<ApiPage<MessageReport>> => {
    const res = await axiosClient.get("/message-reports/mine", { params: withServerPage(params) });
    return toPage(res.data.data);
  },
  listForSchool: async (params: MessageReportListParams = {}): Promise<ApiPage<MessageReport>> => {
    const res = await axiosClient.get("/school-admin/message-reports", { params: withServerPage(params) });
    return toPage(res.data.data);
  },
  reviewAsSchool: async (id: string, payload: ReviewMessageReportPayload): Promise<MessageReport> => {
    const res = await axiosClient.put(`/school-admin/message-reports/${id}/review`, payload);
    return res.data.data;
  },
  listForSystem: async (params: MessageReportListParams = {}): Promise<ApiPage<MessageReport>> => {
    const res = await axiosClient.get("/admin/message-reports", { params: withServerPage(params) });
    return toPage(res.data.data);
  },
  reviewAsSystem: async (id: string, payload: ReviewMessageReportPayload): Promise<MessageReport> => {
    const res = await axiosClient.put(`/admin/message-reports/${id}/review`, payload);
    return res.data.data;
  },
};
