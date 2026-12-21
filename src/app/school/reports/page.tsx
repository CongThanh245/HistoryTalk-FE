"use client";

import { Panel } from "@/components/saas/saas-ui";
import { MessageReportList } from "@/components/saas/message-report-ui";
import { SchoolShell } from "../_components/shared";

/** School Admin: reports of wrong AI answers sent by the school's students and teachers. */
export default function SchoolReportsPage() {
  return (
    <SchoolShell
      title="Báo lỗi trò chuyện"
      description="Học sinh và giáo viên báo câu trả lời sai của nhân vật. Xử lý tại trường hoặc chuyển lên quản trị hệ thống để sửa tư liệu."
    >
      <Panel>
        <MessageReportList viewer="SCHOOL_ADMIN" emptyHint="Báo lỗi của học sinh và giáo viên trong trường sẽ hiện ở đây." />
      </Panel>
    </SchoolShell>
  );
}
