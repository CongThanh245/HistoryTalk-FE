"use client";

// React Query hooks cho bai tap (US-SP6-04/05) va hoc sinh trong lop (US-SP6-01).
// Chay hoan toan tren API that (src/services/assignment.service.ts), khong co mock.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  assignmentService,
  classroomStudentService,
  type ClassroomStudentListParams,
  type CreateAssignmentPayload,
  type StudentAssignment,
  type StudentAssignmentListParams,
  type SubmitAssignmentPayload,
  type TeacherAssignmentListParams,
  type UpdateAssignmentPayload,
} from "@/services/assignment.service";

// Global tat refetchOnMount: bat lai cho bai tap de du lieu da bi invalidate (sau khi nop / giao / sua bai)
// tai moi khi mo lai trang; du lieu con moi (staleTime) thi khong goi lai.
const REFETCH_STALE = { refetchOnMount: true } as const;

export const assignmentKeys = {
  all: ["assignments"] as const,
  byClassroom: (classroomId: string, params: TeacherAssignmentListParams) =>
    ["assignments", "teacher", classroomId, params] as const,
  gradebook: (id: string) => ["assignments", "gradebook", id] as const,
  antiCheatLogs: (assignmentId: string, submissionId: string) =>
    ["assignments", "gradebook", assignmentId, "anti-cheat-logs", submissionId] as const,
  mine: (params: StudentAssignmentListParams) => ["assignments", "student", params] as const,
  mineDetail: (id: string) => ["assignments", "student", "detail", id] as const,
};

export const rosterKeys = {
  all: (classId: string) => ["classroom-students", classId] as const,
  list: (classId: string, params: ClassroomStudentListParams) => ["classroom-students", classId, "list", params] as const,
  available: (classId: string, params: ClassroomStudentListParams) =>
    ["classroom-students", classId, "available", params] as const,
  promotionCandidates: (sourceClassId: string, targetClassroomId?: string) =>
    ["classroom-students", "promotion-candidates", sourceClassId, targetClassroomId ?? ""] as const,
};

// ─── Teacher ───────────────────────────────────────────────────────────────

export function useClassroomAssignments(classroomId: string | undefined, params: TeacherAssignmentListParams = {}, enabled = true) {
  return useQuery({
    ...REFETCH_STALE,
    queryKey: assignmentKeys.byClassroom(classroomId ?? "", params),
    queryFn: () => assignmentService.listByClassroom(classroomId!, params),
    enabled: enabled && Boolean(classroomId),
    placeholderData: keepPreviousData,
  });
}

export function useAssignmentGradebook(assignmentId: string | undefined, enabled = true) {
  return useQuery({
    ...REFETCH_STALE,
    queryKey: assignmentKeys.gradebook(assignmentId ?? ""),
    queryFn: () => assignmentService.getGradebook(assignmentId!),
    enabled: enabled && Boolean(assignmentId),
  });
}

export function useCreateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateAssignmentPayload) => assignmentService.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: assignmentKeys.all }),
  });
}

export function useUpdateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAssignmentPayload }) => assignmentService.update(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: assignmentKeys.all }),
  });
}

export function useCancelAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => assignmentService.cancel(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: assignmentKeys.all }),
  });
}

export function useSubmissionAntiCheatLogs(
  assignmentId: string | undefined,
  submissionId: string | undefined,
  enabled = true,
) {
  return useQuery({
    ...REFETCH_STALE,
    queryKey: assignmentKeys.antiCheatLogs(assignmentId ?? "", submissionId ?? ""),
    queryFn: () => assignmentService.getAntiCheatLogs(assignmentId!, submissionId!),
    enabled: enabled && Boolean(assignmentId) && Boolean(submissionId),
  });
}

export function useInvalidateSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      assignmentId,
      submissionId,
      reason,
    }: {
      assignmentId: string;
      submissionId: string;
      reason?: string;
    }) => assignmentService.invalidateSubmission(assignmentId, submissionId, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: assignmentKeys.all }),
  });
}

export function useRestoreSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ assignmentId, submissionId }: { assignmentId: string; submissionId: string }) =>
      assignmentService.restoreSubmission(assignmentId, submissionId),
    onSuccess: () => qc.invalidateQueries({ queryKey: assignmentKeys.all }),
  });
}

// ─── Student ───────────────────────────────────────────────────────────────

export function useMyAssignments(params: StudentAssignmentListParams = {}, enabled = true) {
  return useQuery({
    ...REFETCH_STALE,
    queryKey: assignmentKeys.mine(params),
    queryFn: () => assignmentService.listMine(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useMyAssignment(assignmentId: string | undefined, enabled = true) {
  return useQuery({
    ...REFETCH_STALE,
    queryKey: assignmentKeys.mineDetail(assignmentId ?? ""),
    queryFn: () => assignmentService.getMine(assignmentId!),
    enabled: enabled && Boolean(assignmentId),
  });
}

export function useStartAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => assignmentService.start(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: assignmentKeys.all }),
  });
}

export function useOpenAssignmentQuizSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => assignmentService.openQuizSession(id),
    onSuccess: (_data, id) => {
      void qc.invalidateQueries({ queryKey: assignmentKeys.mineDetail(id) });
    },
  });
}

export function useSubmitAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload?: SubmitAssignmentPayload }) => assignmentService.submit(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: assignmentKeys.all }),
  });
}

export function useCompareBattleMap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, attempt, aspect }: { id: string; attempt: unknown; aspect: number }) =>
      assignmentService.compareBattleMap(id, attempt, aspect),
    onSuccess: (data, vars) => {
      qc.setQueryData<StudentAssignment>(assignmentKeys.mineDetail(vars.id), (prev) =>
        prev ? { ...prev, mapCompareCount: data.mapCompareCount } : prev,
      );
      void qc.invalidateQueries({ queryKey: assignmentKeys.mineDetail(vars.id) });
    },
  });
}

// ─── Classroom students ────────────────────────────────────────────────────

export function useClassroomStudents(classId: string | undefined, params: ClassroomStudentListParams = {}, enabled = true) {
  return useQuery({
    ...REFETCH_STALE,
    queryKey: rosterKeys.list(classId ?? "", params),
    queryFn: () => classroomStudentService.list(classId!, params),
    enabled: enabled && Boolean(classId),
    placeholderData: keepPreviousData,
  });
}

export function useAvailableStudents(classId: string | undefined, params: ClassroomStudentListParams = {}, enabled = true) {
  return useQuery({
    ...REFETCH_STALE,
    queryKey: rosterKeys.available(classId ?? "", params),
    queryFn: () => classroomStudentService.listAvailable(classId!, params),
    enabled: enabled && Boolean(classId),
    placeholderData: keepPreviousData,
  });
}

export function usePromotionCandidates(sourceClassId: string | undefined, targetClassroomId?: string, enabled = true) {
  return useQuery({
    ...REFETCH_STALE,
    queryKey: rosterKeys.promotionCandidates(sourceClassId ?? "", targetClassroomId),
    queryFn: () => classroomStudentService.listPromotionCandidates(sourceClassId!, targetClassroomId),
    enabled: enabled && Boolean(sourceClassId),
  });
}

/** Them / xoa / chuyen / import hoc sinh: lam moi roster, si so lop va thong ke. */
export function useRosterMutations(classId: string) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["classroom-students"] });
    // CSV preview lookups (in this class / in the school / new) go stale as soon as the roster changes.
    void qc.removeQueries({ queryKey: ["roster-import-lookup"] });
    void qc.invalidateQueries({ queryKey: ["saas", "classroom"] });
    void qc.invalidateQueries({ queryKey: ["saas", "classrooms"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  return {
    enroll: useMutation({
      mutationFn: (studentIds: string[]) => classroomStudentService.enroll(classId, studentIds),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (studentId: string) => classroomStudentService.remove(classId, studentId),
      onSuccess: refresh,
    }),
    transfer: useMutation({
      mutationFn: ({ targetClassroomId, studentIds }: { targetClassroomId: string; studentIds: string[] }) =>
        classroomStudentService.transfer(classId, targetClassroomId, studentIds),
      onSuccess: refresh,
    }),
    importCsv: useMutation({
      mutationFn: ({ file }: { file: File }) => classroomStudentService.importCsv(classId, file),
      onSuccess: refresh,
    }),
  };
}
