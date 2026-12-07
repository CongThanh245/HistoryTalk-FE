import { test, expect } from "@playwright/test";
import { api, ApiError, login, loginAndSettlePassword } from "../support/api";
import { E2E_PASSWORD, SEED } from "../support/env";
import { loginViaForm } from "../support/ui";

/**
 * A new school starts without the teacher-content commitment: its School Admin must accept it on first sign-in,
 * and until then teachers cannot create school content.
 */
test("SCH-CONSENT-01 quản trị trường mới phải xác nhận cam kết trước khi dùng", async ({ page }) => {
  const stamp = Date.now().toString(36);
  const domain = "e2etest.edu.vn";
  const sys = await login(SEED.systemAdmin.email, SEED.systemAdmin.password);
  const school = await api<{ id: string; name: string; localHistoryPolicyAccepted: boolean }>("POST", "/admin/schools", {
    token: sys.accessToken,
    body: { name: `E2E Cam kết ${stamp}`, contactEmail: `consent.${stamp}@${domain}`, packageType: "ENTERPRISE_SMALL" },
  });
  expect(school.localHistoryPolicyAccepted).toBe(false);

  const adminEmail = `consent.admin.${stamp}@${domain}`;
  const admin = await api<{ initialPassword: string }>("POST", "/admin/school-admins", {
    token: sys.accessToken,
    body: { schoolId: school.id, fullName: `E2E Cam Kết ${stamp}`, email: adminEmail },
  });
  const sa = await loginAndSettlePassword(adminEmail, admin.initialPassword, E2E_PASSWORD);
  const t = await api<{ initialPassword: string }>("POST", "/school-admin/teachers", {
    token: sa.accessToken,
    body: { fullName: `E2E GV Cam Kết ${stamp}`, email: `consent.gv.${stamp}@${domain}` },
  });
  const gv = await loginAndSettlePassword(`consent.gv.${stamp}@${domain}`, t.initialPassword, E2E_PASSWORD);
  const createContext = () =>
    api("POST", "/teacher/local-contents/contexts", {
      token: gv.accessToken,
      body: { name: `Sự kiện ${stamp}`, description: "Thử cam kết", contentScope: "SCHOOL_WIDE", isPublished: false },
    });
  const refused = await createContext().then(
    () => null,
    (e: unknown) => e,
  );
  expect(refused).toBeInstanceOf(ApiError);
  expect((refused as ApiError).status).toBe(400);

  await loginViaForm(page, adminEmail, E2E_PASSWORD);
  const dialog = page.getByRole("dialog", { name: "Cam kết nội dung do giáo viên soạn" });
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Xác nhận cam kết" });
  await expect(confirm).toBeDisabled();
  await dialog.getByText("Tôi đồng ý cam kết trên thay mặt trường").click();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await page.waitForLoadState("networkidle").catch(() => {});
  await expect(dialog).toBeHidden();

  const mine = await api<{ localHistoryPolicyAccepted: boolean; localHistoryPolicyAcceptedAt: string | null }>("GET", "/school-admin/my-school", {
    token: sa.accessToken,
  });
  expect(mine.localHistoryPolicyAccepted).toBe(true);
  expect(mine.localHistoryPolicyAcceptedAt).toBeTruthy();
  await createContext();
});
