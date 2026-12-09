"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Download, Loader2, Plus, Upload } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { StaffFormInput, StaffFormSelect } from "@/components/staff/staff-form";
import { QuizQuestionEditor, toQuestionPayload, type QuizQuestion } from "@/components/staff/quiz-question-editor";
import { QueryState } from "@/components/saas/local-content-ui";
import { Field, Panel, SaasShell } from "@/components/saas/saas-ui";
import { ROUTES } from "@/constants/routes";
import { useRole } from "@/features/auth/usePermission";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import { useLocalQuizMutations, useTeacherLocalContent } from "@/features/saas/hooks-local-content";
import { useImportQuizzesFromCsv } from "@/features/staff/quiz/hooks";
import { staffQuizService } from "@/services/staff.quiz.service";


/**
 * Teacher: soan bo de moi cho mot boi canh cua truong. BE bat buoc >= 1 cau hoi khi tao
 * (POST /teacher/local-contents/contexts/{id}/quizzes), nen cau hoi duoc soan truoc va gui 1 lan,
 * giong luong Content Admin. `?returnTo=` (trang giao bai) de quay lai voi bo de vua tao duoc chon san.
 */
export default function NewLocalQuizPage() {
  return (
    <SaasShell variant="app" title="Soạn bộ đề mới" description="Thêm câu trắc nghiệm, điền chỗ trống hoặc nối cặp. Bộ đề được tạo khi bạn lưu.">
      <React.Suspense fallback={null}>
        <NewQuiz />
      </React.Suspense>
    </SaasShell>
  );
}

function NewQuiz() {
  const role = useRole();
  const params = useSearchParams();
  const rawReturn = params.get("returnTo");
  // Chi chap nhan quay ve trang giao bai (tranh open redirect qua ?returnTo=).
  const returnTo = rawReturn?.startsWith(`${ROUTES.TEACHING.ASSIGNMENT_NEW}?`) ? rawReturn : null;
  const local = useTeacherLocalContent(role === "TEACHER");

  if (role !== "TEACHER") {
    return <EmptyState title="Dành cho giáo viên" description="Chỉ giáo viên soạn được bộ đề của trường." />;
  }
  return (
    <QueryState isLoading={local.isLoading} isError={local.isError} error={local.error} onRetry={() => void local.refetch()}>
      {local.contexts.length === 0 ? (
        <EmptyState
          title="Cần một sự kiện lịch sử của trường"
          description="Bộ đề của trường luôn gắn với một sự kiện lịch sử trong Kho tư liệu. Tạo sự kiện lịch sử trước rồi quay lại."
          action={
            <Link href={ROUTES.TEACHING.LOCAL_NEW("CONTEXT")} className="btn-crimson">
              <Plus className="h-4 w-4" aria-hidden="true" /> Tạo sự kiện lịch sử
            </Link>
          }
        />
      ) : (
        <Composer
          contexts={local.contexts.map((c) => ({ value: c.id, label: c.name }))}
          initialContextId={params.get("contextId")}
          returnTo={returnTo}
        />
      )}
    </QueryState>
  );
}

const HOUR_OPTIONS = Array.from({ length: 4 }, (_, i) => ({ value: String(i), label: `${i} giờ` }));
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => ({ value: String(i), label: `${i} phút` }));

function Composer({
  contexts,
  initialContextId,
  returnTo,
}: {
  contexts: { value: string; label: string }[];
  initialContextId: string | null;
  returnTo: string | null;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { create } = useLocalQuizMutations();
  const importCsv = useImportQuizzesFromCsv();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [title, setTitle] = React.useState("");
  const [contextId, setContextId] = React.useState(
    initialContextId && contexts.some((c) => c.value === initialContextId) ? initialContextId : contexts.length === 1 ? contexts[0].value : "",
  );
  const [limitHours, setLimitHours] = React.useState("0");
  const [limitMinutes, setLimitMinutes] = React.useState("0");
  const [questions, setQuestions] = React.useState<QuizQuestion[]>([]);
  const [formOpen, setFormOpen] = React.useState(false);
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = React.useState(false);

  const hoursNum = Number(limitHours) || 0;
  const minutesNum = hoursNum >= 3 ? 0 : Number(limitMinutes) || 0;
  const timeLimitSeconds = hoursNum * 3600 + minutesNum * 60;

  const back = returnTo ?? ROUTES.TEACHING.LOCAL;
  const dirty = !!title.trim() || questions.length > 0 || formOpen || timeLimitSeconds > 0;
  const blocker = !title.trim()
    ? "Nhập tên bộ đề."
    : !contextId
      ? "Chọn sự kiện lịch sử của trường."
      : formOpen
        ? "Lưu hoặc hủy câu hỏi đang soạn trước."
        : questions.length === 0
          ? "Thêm ít nhất 1 câu hỏi."
          : null;
  const csvBlocker = !title.trim()
    ? "Nhập tên bộ đề trước khi chọn file CSV."
    : !contextId
      ? "Chọn sự kiện lịch sử của trường trước khi chọn file CSV."
      : formOpen
        ? "Lưu hoặc hủy câu hỏi đang soạn trước khi nhập CSV."
        : null;

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      const blob = await staffQuizService.downloadImportTemplate();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "quiz-import-template.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Không tải được file mẫu CSV."));
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || csvBlocker) return;
    importCsv.mutate(
      { file, contextId, title: title.trim() },
      {
        onSuccess: (quiz) => {
          // Xoa cache danh sach bo de de trang giao bai / kho tu lieu tai du lieu moi.
          qc.removeQueries({ queryKey: ["local-content", "quizzes"] });
          const nextHref = returnTo
            ? `${ROUTES.TEACHING.LOCAL_QUIZ(quiz.quizId)}?returnTo=${encodeURIComponent(`${returnTo}&targetId=${quiz.quizId}`)}`
            : ROUTES.TEACHING.LOCAL_QUIZ(quiz.quizId);
          router.push(nextHref);
        },
        onError: (err) => {
          toast.error("Nhập CSV thất bại", {
            description: (
              <span className="whitespace-pre-line">
                {apiErrorMessage(err, "Vui lòng kiểm tra lại file CSV.")}
              </span>
            ),
            duration: 10000,
          });
        },
      },
    );
  };

  // Khong co buoc nhap: tao la xuat ban luon.
  const save = () => {
    if (blocker) return;
    create.mutate(
      {
        contextId,
        payload: {
          title: title.trim(),
          isPublished: true,
          ...(timeLimitSeconds > 0 && { timeLimitSeconds }),
          questions: questions.map(toQuestionPayload),
        },
      },
      {
        onSuccess: (q) => {
          // Bo cache danh sach bo de: trang giao bai mount lai se tai moi (khong hien list cu roi moi nhay).
          qc.removeQueries({ queryKey: ["local-content", "quizzes"] });
          toast.success("Đã tạo bộ đề", { description: `${questions.length} câu hỏi, giao bài được ngay.` });
          if (returnTo) router.push(`${returnTo}&targetId=${encodeURIComponent(q.quizId)}`);
          else router.push(`${ROUTES.TEACHING.LOCAL_QUIZ(q.quizId)}${returnTo ? `?returnTo=${encodeURIComponent(`${returnTo}&targetId=${q.quizId}`)}` : ""}`);
        },
        onError: (err) => toast.error(apiErrorMessage(err, "Không tạo được bộ đề.")),
      },
    );
  };

  return (
    <div className="space-y-6">
      <button type="button" className="archive-link" onClick={() => (dirty ? setLeaveOpen(true) : router.push(back))}>
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {returnTo ? "Quay lại giao bài" : "Soạn tư liệu"}
      </button>

      <Panel>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên bộ đề" required htmlFor="nq-title">
            <StaffFormInput id="nq-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Ôn tập Khởi nghĩa Hai Bà Trưng" />
          </Field>
          <Field label="Gắn với sự kiện lịch sử của trường" required>
            <StaffFormSelect value={contextId} onValueChange={setContextId} placeholder="Chọn sự kiện lịch sử" options={contexts} className="w-full" />
          </Field>
        </div>
        <Field
          label="Thời gian làm bài (tuỳ chọn)"
          hint={
            timeLimitSeconds > 0
              ? `Giới hạn ${hoursNum > 0 ? `${hoursNum} giờ ` : ""}${minutesNum > 0 ? `${minutesNum} phút` : ""}`.trim() + " (học sinh sẽ thấy đồng hồ đếm ngược và tự nộp khi hết giờ)."
              : "Chọn 0 giờ 0 phút = không giới hạn thời gian làm bài (tối đa 3 giờ)."
          }
        >
          <div className="grid max-w-sm grid-cols-2 gap-3">
            <StaffFormSelect
              value={limitHours}
              onValueChange={(v) => {
                setLimitHours(v);
                if (Number(v) >= 3) setLimitMinutes("0");
              }}
              placeholder="Giờ"
              options={HOUR_OPTIONS}
              className="w-full"
            />
            <StaffFormSelect
              value={hoursNum >= 3 ? "0" : limitMinutes}
              onValueChange={setLimitMinutes}
              placeholder="Phút"
              options={hoursNum >= 3 ? [MINUTE_OPTIONS[0]] : MINUTE_OPTIONS}
              className="w-full"
            />
          </div>
        </Field>
      </Panel>

      <Panel className="py-4 sm:py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-content-heading">Nhập hàng loạt từ file CSV</p>
            <p className="text-xs text-content-muted">
              {csvBlocker ??
                (questions.length > 0
                  ? "Nhập CSV sẽ tạo bộ đề nháp mới từ file; các câu đang soạn bên dưới sẽ không được gộp."
                  : "Tạo bộ đề nháp từ file CSV, sau đó kiểm tra và chỉnh sửa từng câu trước khi xuất bản.")}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-line disabled:opacity-50"
              disabled={downloadingTemplate || importCsv.isPending}
              onClick={() => void handleDownloadTemplate()}
            >
              {downloadingTemplate ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              Tải file mẫu
            </button>
            <button
              type="button"
              className="btn-ink disabled:opacity-50"
              disabled={!!csvBlocker || importCsv.isPending || create.isPending}
              onClick={() => fileInputRef.current?.click()}
            >
              {importCsv.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-4 w-4" aria-hidden="true" />
              )}
              {importCsv.isPending ? "Đang nhập CSV..." : "Chọn file CSV"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={handleCsvFileChange}
            />
          </div>
        </div>
      </Panel>

      <Panel>
        <QuizQuestionEditor
          questions={questions}
          onChange={setQuestions}
          onEditingChange={setFormOpen}
        />
      </Panel>

      {/* Thanh luu dinh o day trang: luon thay ly do chua luu duoc. */}
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-3 border-t border-[var(--text-primary)] bg-[var(--bg-surface)] px-4 py-3 sm:mx-0 sm:flex-row sm:items-center sm:justify-between">
        <p className={blocker ? "text-sm text-[var(--status-warning)]" : "text-sm text-content-muted"}>
          {blocker ?? `${questions.length} câu hỏi · sẵn sàng lưu.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-crimson disabled:opacity-50" disabled={!!blocker || create.isPending || importCsv.isPending} onClick={save}>
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
            {returnTo ? "Tạo & dùng để giao" : "Tạo bộ đề"}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        variant="danger"
        title="Bỏ bộ đề đang soạn?"
        description="Bộ đề chưa được lưu. Các câu hỏi bạn đã soạn sẽ mất."
        confirmLabel="Rời đi, bỏ bộ đề"
        onConfirm={() => router.push(back)}
      />
    </div>
  );
}
