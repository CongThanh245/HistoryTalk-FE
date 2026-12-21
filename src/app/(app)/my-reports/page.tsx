"use client";

import { Panel, SaasShell } from "@/components/saas/saas-ui";
import { MessageReportList } from "@/components/saas/message-report-ui";

/** The reports of wrong AI answers the user sent from the chat, and how they were handled. */
export default function MyReportsPage() {
  return (
    <SaasShell variant="app" title="Báo lỗi của tôi" description="Các câu trả lời bạn đã báo lỗi và kết quả xử lý của quản trị viên.">
      <Panel>
        <MessageReportList viewer="MINE" emptyHint="Bấm “Báo lỗi” dưới câu trả lời sai của nhân vật để gửi cho quản trị viên." />
      </Panel>
    </SaasShell>
  );
}
