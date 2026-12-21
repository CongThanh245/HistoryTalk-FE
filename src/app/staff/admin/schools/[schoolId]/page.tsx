"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Building2, PauseCircle, PlayCircle, PowerOff } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SchoolAdminsTab } from "@/components/saas/admin-school-admins";
import { ErrorRetry, SchoolStatusPill } from "@/components/saas/admin-school-shared";
import { SchoolInfoTab } from "@/components/saas/admin-school-tabs";
import { SaasShell } from "@/components/saas/saas-ui";
import { ROUTES } from "@/constants/routes";
import { cn } from "@/lib/utils/cn";
import { apiErrorMessage, apiErrorStatus, useApiSchool, useUpdateApiSchoolStatus } from "@/features/saas/hooks-api";
import { PACKAGE_SHORT_LABELS, SCHOOL_STATUS_LABELS, millionTokens, useSchoolAdminCounts } from "@/features/saas/admin-schools";
import { packageYearTokens, type SchoolStatus } from "@/services/school.service";

/** System Admin: one school (`GET /admin/schools/{id}`): info + token pool, and its School Admin accounts. */
export default function AdminSchoolDetailPage() {
  const { schoolId } = useParams<{ schoolId: string }>();
  // Same query as SchoolDetail (React Query dedupes it); the school name becomes the page title.
  const { data: school } = useApiSchool(schoolId);
  return (
    <SaasShell title={school?.name ?? "Chi tiết trường"} backLink={<BackLink />} fallback={<DetailSkeleton />}>
      <SchoolDetail schoolId={schoolId} />
    </SaasShell>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Đang tải dữ liệu">
      <Skeleton className="h-6 w-80 max-w-full" />
      <Skeleton className="h-10 w-full max-w-xs" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-56 w-full" />
      <span className="sr-only">Đang tải dữ liệu...</span>
    </div>
  );
}

const BackLink = ({ label = "Tất cả trường" }: { label?: string }) => (
  <Link href={ROUTES.STAFF.ADMIN.SCHOOLS} className="archive-link">
    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {label}
  </Link>
);

type TabId = "info" | "admins";

function SchoolDetail({ schoolId }: { schoolId: string }) {
  const { data: school, isLoading, isError, error, refetch, isFetching } = useApiSchool(schoolId);
  // `totalElements` of the unfiltered list (all pages), shared with the tab's own queries.
  const { total: adminCount } = useSchoolAdminCounts(schoolId);
  const updateStatus = useUpdateApiSchoolStatus();
  const [tab, setTab] = React.useState<TabId>("info");
  const [nextStatus, setNextStatus] = React.useState<SchoolStatus | null>(null);

  if (isLoading) return <DetailSkeleton />;

  if (isError || !school) {
    const status = apiErrorStatus(error);
    if (status === 404 || status === 400 || (!isError && !school)) {
      return (
        <EmptyState
          icon={Building2}
          title="Không tìm thấy trường"
          description="Trường có thể đã bị xóa hoặc đường dẫn không đúng."
          action={<BackLink label="Về danh sách trường" />}
        />
      );
    }
    return (
      <div className="space-y-6">
        <ErrorRetry
          title="Không tải được thông tin trường"
          message={apiErrorMessage(error, "Máy chủ không phản hồi. Kiểm tra kết nối rồi thử lại.")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      </div>
    );
  }

  const statusCopy: Record<Exclude<SchoolStatus, "EXPIRED">, { title: string; desc: string; confirm: string; variant: "warning" | "danger" | "primary" }> = {
    SUSPENDED: {
      title: `Tạm ngưng ${school.name}?`,
      desc: "Tài khoản Quản trị trường, Giáo viên và Học sinh của trường sẽ tạm thời không thể sử dụng dịch vụ cho đến khi bạn mở lại.",
      confirm: "Tạm ngưng",
      variant: "warning",
    },
    INACTIVE: {
      title: `Ngừng hoạt động ${school.name}?`,
      desc: "Trường được chuyển sang trạng thái Ngừng hoạt động và toàn bộ tài khoản của trường sẽ bị khóa truy cập.",
      confirm: "Ngừng hoạt động",
      variant: "danger",
    },
    ACTIVE: {
      title: `Mở lại hoạt động cho ${school.name}?`,
      desc: "Trường được khôi phục về trạng thái Đang hoạt động và các tài khoản thuộc trường có thể đăng nhập lại bình thường (nếu gói chưa hết hạn).",
      confirm: "Mở lại hoạt động",
      variant: "primary",
    },
  };

  return (
    <div className="space-y-6">
      <SchoolSummary school={school} />

      {school.status !== "EXPIRED" && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {school.status === "ACTIVE" ? (
            <>
              <button
                type="button"
                className="btn-line min-h-8 gap-1.5 px-3 text-xs text-[var(--status-warning)]"
                onClick={() => setNextStatus("SUSPENDED")}
              >
                <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" /> Tạm ngưng trường
              </button>
              <button
                type="button"
                className="btn-line min-h-8 gap-1.5 px-3 text-xs text-[var(--accent-danger)]"
                onClick={() => setNextStatus("INACTIVE")}
              >
                <PowerOff className="h-3.5 w-3.5" aria-hidden="true" /> Ngừng hoạt động
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn-crimson min-h-8 gap-1.5 px-3 text-xs"
              onClick={() => setNextStatus("ACTIVE")}
            >
              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" /> Mở lại hoạt động
            </button>
          )}
        </div>
      )}

      {school.status !== "ACTIVE" && (
        <p
          role="note"
          className="flex items-start gap-2 rounded-sm border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-sm text-[var(--text-secondary)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
          <span>
            Trường đang ở trạng thái <b className="text-content-heading">{SCHOOL_STATUS_LABELS[school.status]}</b>.{" "}
            {school.status === "EXPIRED"
              ? "Gói năm học đã hết hạn: toàn bộ tài khoản của trường bị khóa cho tới khi gia hạn và kích hoạt năm học mới."
              : "Tài khoản của trường có thể không dùng được dịch vụ."}
          </span>
        </p>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabId)} className="gap-5">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <TabsList className="h-10 w-max justify-start">
            <TabsTrigger value="info" className="flex-none px-4">
              Thông tin
            </TabsTrigger>
            <TabsTrigger value="admins" className="flex-none px-4">
              Quản trị trường{adminCount !== undefined ? ` (${adminCount})` : ""}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="info">
          <SchoolInfoTab school={school} />
        </TabsContent>
        <TabsContent value="admins">
          <SchoolAdminsTab school={school} />
        </TabsContent>
      </Tabs>

      {nextStatus && nextStatus !== "EXPIRED" && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && !updateStatus.isPending && setNextStatus(null)}
          variant={statusCopy[nextStatus].variant}
          title={statusCopy[nextStatus].title}
          description={statusCopy[nextStatus].desc}
          confirmLabel={statusCopy[nextStatus].confirm}
          isPending={updateStatus.isPending}
          onConfirm={() => {
            const target = nextStatus;
            updateStatus.mutate(
              { id: school.id, status: target },
              {
                onSuccess: () => {
                  setNextStatus(null);
                  toast.success(`Đã chuyển trạng thái trường sang ${SCHOOL_STATUS_LABELS[target]}`);
                },
                onError: (err) => toast.error(apiErrorMessage(err, "Không cập nhật được trạng thái trường.")),
              },
            );
          }}
        />
      )}
    </div>
  );
}

const SUMMARY_LABEL = "text-xs font-semibold text-[var(--text-tertiary)]";

/** Key facts of the school as a labelled strip: code, package, school-year pool, status. */
function SchoolSummary({ school }: { school: NonNullable<ReturnType<typeof useApiSchool>["data"]> }) {
  const tokens = packageYearTokens(school.packageType, school.totalSchoolTokenQuota);
  const items: { label: string; value: React.ReactNode }[] = [
    { label: "Mã trường", value: <span className="font-mono">{school.schoolCode}</span> },
    { label: "Gói dịch vụ", value: PACKAGE_SHORT_LABELS[school.packageType] ?? school.packageType },
    { label: "Token mỗi năm học", value: tokens ? `${millionTokens(tokens)} token` : "—" },
    { label: "Trạng thái", value: <SchoolStatusPill status={school.status} /> },
  ];
  return (
    <dl className="grid grid-cols-2 rounded-sm border border-border-card bg-[var(--bg-surface)] lg:grid-cols-4">
      {items.map(({ label, value }, i) => (
        <div
          key={label}
          className={cn(
            "space-y-1 px-4 py-3",
            i % 2 === 1 && "border-l border-[var(--border-default)]",
            i >= 2 && "border-t border-[var(--border-default)] lg:border-t-0",
            i === 2 && "lg:border-l",
          )}
        >
          <dt className={SUMMARY_LABEL}>{label}</dt>
          <dd className="text-sm font-bold text-content-heading">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
