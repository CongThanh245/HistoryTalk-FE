"use client";

import { Panel, SaasShell } from "@/components/saas/saas-ui";
import { MessageReportList } from "@/components/saas/message-report-ui";

/** System Admin: customers' reports of wrong AI answers and those escalated by school admins. */
export default function AdminReportsPage() {
  return (
    <SaasShell
      title="Báo lỗi trò chuyện"
      description="Báo lỗi của khách hàng và báo lỗi được quản trị trường chuyển lên."
    >
      <Panel>
        <MessageReportList viewer="SYSTEM_ADMIN" emptyHint="Báo lỗi của khách hàng và báo lỗi các trường chuyển lên sẽ hiện ở đây." />
      </Panel>
    </SaasShell>
  );
}
