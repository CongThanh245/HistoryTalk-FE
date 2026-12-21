"use client";

// React Query hooks for src/services/message-report.service.ts: reporting an AI answer from the chat, and the
// report lists of the reporter, the School Admin and the System Admin.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  messageReportService,
  type CreateMessageReportPayload,
  type MessageReportListParams,
  type ReviewMessageReportPayload,
} from "@/services/message-report.service";

/** Who is looking at the reports decides which endpoint lists them. */
export type ReportViewer = "MINE" | "SCHOOL_ADMIN" | "SYSTEM_ADMIN";

export const reportKeys = {
  all: ["message-reports"] as const,
  list: (viewer: ReportViewer, params: MessageReportListParams) => ["message-reports", viewer, params] as const,
};

const LIST_BY_VIEWER = {
  MINE: messageReportService.listMine,
  SCHOOL_ADMIN: messageReportService.listForSchool,
  SYSTEM_ADMIN: messageReportService.listForSystem,
};

export function useMessageReports(viewer: ReportViewer, params: MessageReportListParams) {
  return useQuery({
    queryKey: reportKeys.list(viewer, params),
    queryFn: () => LIST_BY_VIEWER[viewer](params),
    placeholderData: keepPreviousData,
  });
}

export function useCreateMessageReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateMessageReportPayload) => messageReportService.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.all }),
  });
}

export function useReviewMessageReport(viewer: "SCHOOL_ADMIN" | "SYSTEM_ADMIN") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ReviewMessageReportPayload }) =>
      viewer === "SCHOOL_ADMIN"
        ? messageReportService.reviewAsSchool(id, payload)
        : messageReportService.reviewAsSystem(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.all }),
  });
}
