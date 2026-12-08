"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import { useLogout } from "@/features/auth/hooks";
import { schoolService } from "@/services/school.service";
import { useAuthStore } from "@/store/auth.store";

const MY_SCHOOL_KEY = ["school-admin", "my-school"] as const;

/**
 * The school itself commits to the content its teachers write: its School Admin is asked once, on first sign-in,
 * before using the workspace. Until then teachers cannot create local contexts or characters (the backend refuses).
 */
export function SchoolPolicyConsent() {
  const isSchoolAdmin = useAuthStore((s) => s.isAuthenticated && s.user?.role === "SCHOOL_ADMIN");
  const queryClient = useQueryClient();
  const { data: school } = useQuery({
    queryKey: MY_SCHOOL_KEY,
    queryFn: schoolService.getMySchool,
    enabled: isSchoolAdmin,
    staleTime: 5 * 60_000,
  });
  const [agreed, setAgreed] = React.useState(false);
  const { mutate: logout, isPending: isLoggingOut } = useLogout();
  const accept = useMutation({
    mutationFn: schoolService.acceptLocalHistoryPolicy,
    onSuccess: (updated) => {
      queryClient.setQueryData(MY_SCHOOL_KEY, updated);
      toast.success("Đã xác nhận cam kết", { description: "Giáo viên của trường có thể soạn sự kiện và nhân vật riêng." });
    },
    onError: (error) => toast.error(apiErrorMessage(error, "Không xác nhận được. Vui lòng thử lại.")),
  });

  const open = isSchoolAdmin && !!school && !school.localHistoryPolicyAccepted;
  if (!open) return null;

  return (
    <Dialog open>
      <DialogContent
        className="staff-theme sm:max-w-lg"
        showCloseButton={false}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Cam kết nội dung do giáo viên soạn</DialogTitle>
          <DialogDescription>
            Trước khi bắt đầu, {school.name} cần xác nhận trách nhiệm với nội dung lịch sử mà giáo viên của trường tự soạn.
          </DialogDescription>
        </DialogHeader>

        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-content-text">
          <li>Sự kiện lịch sử và nhân vật do giáo viên soạn phải chính xác, có nguồn và phù hợp chương trình.</li>
          <li>Trường chịu trách nhiệm kiểm duyệt nội dung trước khi chia sẻ cho học sinh.</li>
          <li>Trường có thể ẩn bất kỳ nội dung nào không phù hợp trong mục Nội dung giáo viên.</li>
        </ul>

        <label htmlFor="school-policy-agree" className="flex cursor-pointer items-start gap-3 rounded-sm border border-[var(--border-strong)] p-3">
          <Checkbox id="school-policy-agree" checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} className="mt-0.5" />
          <span className="text-sm font-semibold text-content-heading">Tôi đồng ý cam kết trên thay mặt trường</span>
        </label>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <button
            type="button"
            className="text-sm text-content-muted hover:text-content-heading hover:underline"
            disabled={accept.isPending || isLoggingOut}
            onClick={() => logout()}
          >
            {isLoggingOut ? "Đang đăng xuất..." : "Đăng xuất"}
          </button>
          <button
            type="button"
            className="btn-crimson disabled:opacity-50"
            disabled={!agreed || accept.isPending}
            onClick={() => accept.mutate()}
          >
            {accept.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Xác nhận cam kết
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
