"use client";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";

/** Asked before a running class is archived, from the class page or from the status field of the edit form. */
export function ArchiveClassConfirm({
  className,
  open,
  onOpenChange,
  onConfirm,
  isPending,
}: {
  className: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPending: boolean;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Lưu trữ lớp ${className}?`}
      description="Dùng khi lớp đã học xong năm học. Sau khi lưu trữ, bạn có thể lên lớp mới từ lớp này."
      confirmLabel="Lưu trữ lớp"
      variant="warning"
      isPending={isPending}
      onConfirm={onConfirm}
    >
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Danh sách học sinh, bài đã nộp và điểm được giữ lại.</li>
        <li>Không thêm hoặc bớt học sinh trong lớp được nữa.</li>
        <li>Học sinh vẫn xem lại được bài tập cũ và tư liệu trong bài.</li>
        <li>Bài tập đang giao sẽ đóng. Bài chưa nộp tính là “Bỏ lỡ”, 0 điểm, và không khôi phục khi mở lại lớp.</li>
        <li>Muốn mở lại, sửa trạng thái lớp về “Đang hoạt động” khi học sinh chưa vào lớp mới.</li>
      </ul>
    </ConfirmDialog>
  );
}
