"use client";

import { normalizeText } from "@/lib/utils/normalize-text";
import { ListHeader } from "@/components/commons/list-header";
import * as React from "react";
import { accountProfileError, normalizeMobile } from "@/lib/utils/content-validation";
import { isValidEmail } from "@/components/saas/saas-ui";
import { useParams } from "next/navigation";
import { formatVietnamDate, parseUtcDate } from "@/lib/utils/datetime";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Pencil,
  Plus,
  Search,
  Users,
  User,
  ShieldCheck,
  Coins,
  LockKeyhole,
  LockKeyholeOpen,
} from "lucide-react";

import { StaffShell } from "@/components/staff/staff-shell";
import { StaffDataTable } from "@/components/staff/staff-data-table";
import { StaffStatCard, StaffStatsGrid } from "@/components/staff/staff-stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { FetchingBadge } from "@/components/commons/fetching-indicator";
import {
  useAdminUsers,
  useAdminCreateUser,
  useAdminUpdateUser,
  useAdminDeleteUser,
  useAdminRestoreUser,
  useAdminRestoreUsersBatch,
  type AdminUser,
} from "@/features/admin/hooks";



// Types & helpers


type AdminRole = "CUSTOMER" | "CONTENT_ADMIN" | "SYSTEM_ADMIN";

// Helper to check if user is soft-deleted (API may use different field)
function isUserDeleted(user: AdminUser): boolean {
  return !!user.deletedAt;
}

interface RoleMeta {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  description: string;
  showToken: boolean;
  showTier: boolean;
}

const ROLE_META: Record<string, RoleMeta> = {
  customer: {
    label: "Khách hàng",
    icon: Users,
    accent: "var(--accent-blue)",
    description: "Tài khoản khách hàng cá nhân.",
    showToken: true,
    showTier: true,
  },
  "content-admin": {
    label: "Content Admin",
    icon: User,
    accent: "var(--accent-bronze)",
    description: "Tài khoản biên tập viên nội dung.",
    showToken: false,
    showTier: false,
  },
  "system-admin": {
    label: "System Admin",
    icon: ShieldCheck,
    accent: "var(--accent-gold)",
    description: "Quản lý tài khoản quản trị viên hệ thống.",
    showToken: false,
    showTier: false,
  },
};

const ROLE_ENUM: Record<string, AdminRole> = {
  customer: "CUSTOMER",
  "content-admin": "CONTENT_ADMIN",
  "system-admin": "SYSTEM_ADMIN",
};

const TIER_LABELS: Record<string, string> = {
  free: "Free",
  plus: "Plus",
  pro: "Pro",
};

const TIER_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  free: { bg: "var(--status-neutral-bg)", text: "var(--text-tertiary)", border: "var(--status-neutral-border)" },
  plus: { bg: "color-mix(in srgb, var(--accent-blue) 10%, transparent)", text: "var(--accent-blue)", border: "color-mix(in srgb, var(--accent-blue) 25%, transparent)" },
  pro: { bg: "var(--accent-gold-active-bg)", text: "var(--accent-gold)", border: "color-mix(in srgb, var(--accent-gold) 30%, transparent)" },
};

function formatDate(iso: string) {
  return formatVietnamDate(iso);
}

function timeAgo(iso: string) {
  const diff = Date.now() - (parseUtcDate(iso)?.getTime() ?? Date.now());
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins} phút trước`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} giờ trước`;
  return `${Math.floor(hrs / 24)} ngày trước`;
}


// Empty user form state


function buildEmptyUser(role: AdminRole): Partial<AdminUser> {
  return {
    role,
    userName: "",
    email: "",
    fullName: "",
    tierId: "tier_free",
    token: 0,
  };
}


// Page


export default function AdminAccountsPage() {
  const { role: roleSlug } = useParams() as { role: string };

  const meta = ROLE_META[roleSlug] ?? ROLE_META["customer"];
  const roleEnum = ROLE_ENUM[roleSlug] ?? "CUSTOMER";

  // Data
  const { data: usersResponse, isLoading, isFetching } = useAdminUsers(roleEnum, { page: 0, size: 100 });
  const allUsers = React.useMemo(() => usersResponse?.content ?? [], [usersResponse?.content]);
  const createUser = useAdminCreateUser();
  const updateUser = useAdminUpdateUser();
  const deleteUser = useAdminDeleteUser();
  const restoreUser = useAdminRestoreUser();
  const restoreBatch = useAdminRestoreUsersBatch();
  const [batchOpen, setBatchOpen] = React.useState(false);

  // POST /auth/register-content-admin chỉ nhận roleName CONTENT_ADMIN | SYSTEM_ADMIN — không tạo được CUSTOMER qua đây.
  const canCreate = roleEnum === "CONTENT_ADMIN" || roleEnum === "SYSTEM_ADMIN";

  // UI state
  const [search, setSearch] = React.useState("");

  // Dialogs
  const [formOpen, setFormOpen] = React.useState(false);
  const [formMode, setFormMode] = React.useState<"create" | "edit">("edit");
  const [formTarget, setFormTarget] = React.useState<AdminUser | null>(null);
  const [formData, setFormData] = React.useState<Partial<AdminUser>>(() => buildEmptyUser(roleEnum));
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");

  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<AdminUser | null>(null);

  const [restoreOpen, setRestoreOpen] = React.useState(false);
  const [restoreTarget, setRestoreTarget] = React.useState<AdminUser | null>(null);

  // Derived
  const filtered = React.useMemo(() => {
    const q = normalizeText(search);
    if (!q) return allUsers;
    return allUsers.filter(
      (u) =>
        normalizeText(u.userName ?? "").includes(q) ||
        normalizeText(u.email ?? "").includes(q) ||
        normalizeText(u.fullName ?? "").includes(q)
    );
  }, [allUsers, search]);

  // Tài khoản đang khóa trong danh sách đang xem (đúng vai trò + từ khóa tìm kiếm) — dùng cho mở khóa hàng loạt.
  const lockedInView = React.useMemo(() => filtered.filter(isUserDeleted), [filtered]);



  function openCreate() {
    setFormMode("create");
    setFormTarget(null);
    setFormData(buildEmptyUser(roleEnum));
    setPassword("");
    setConfirmPassword("");
    setFormOpen(true);
  }

  function openEdit(user: AdminUser) {
    setFormMode("edit");
    setFormTarget(user);
    setFormData({
      userName: user.userName,
      fullName: user.fullName,
      email: user.email,
      dob: user.dob ?? undefined,
      gender: user.gender ?? undefined,
      phoneNumber: user.phoneNumber ?? undefined,
      address: user.address ?? undefined,
      avatarUrl: user.avatarUrl ?? undefined,
    });
    setFormOpen(true);
  }

  // RegisterStaffRequest: user name 3–50, password ≥ 8. AdminUpdateUserRequest: user name 3–100, mobile number format.
  const creating = formMode === "create";
  const formError =
    accountProfileError(creating ? { userName: formData.userName, fullName: formData.fullName } : formData, creating ? 50 : 100) ??
    (creating && !isValidEmail(formData.email ?? "") ? "Email không hợp lệ." : null) ??
    (creating && password.length < 8 ? "Mật khẩu tối thiểu 8 ký tự." : null);

  function handleFormSave() {
    if (formMode === "create") {
      if (!formData.userName?.trim() || !formData.fullName?.trim() || !formData.email?.trim()) return;
      if (formError || password !== confirmPassword) return;
      createUser.mutate(
        {
          userName: formData.userName.trim(),
          name: formData.fullName.trim(),
          email: formData.email.trim(),
          password,
          confirmPassword,
          roleName: roleEnum as "CONTENT_ADMIN" | "SYSTEM_ADMIN",
        },
        { onSuccess: () => setFormOpen(false) }
      );
      return;
    }

    if (!formTarget || formError) return;
    const updates = {
      userName: formData.userName?.trim(),
      fullName: formData.fullName?.trim(),
      dob: formData.dob ?? undefined,
      gender: formData.gender ?? undefined,
      phoneNumber: formData.phoneNumber != null ? normalizeMobile(formData.phoneNumber) : undefined,
      address: formData.address?.trim() ?? undefined,
      avatarUrl: formData.avatarUrl ?? undefined,
    };
    updateUser.mutate(
      { uid: formTarget.uid, updates },
      { onSuccess: () => setFormOpen(false) }
    );
  }

  const isFormValid =
    formMode === "create"
      ? !!formData.userName?.trim() &&
        !!formData.fullName?.trim() &&
        !!formData.email?.trim() &&
        !formError &&
        password === confirmPassword
      : !formError;



  const columns = React.useMemo<ColumnDef<AdminUser>[]>(() => {
    const base: ColumnDef<AdminUser>[] = [
      {
        accessorKey: "userName",
        header: "Người dùng",
        cell: ({ row }) => {
          const u = row.original;
          // Generate initials avatar
          const displayName = u.fullName || u.userName || "Unknown";
          const initials = displayName
            .split(" ")
            .slice(-2)
            .map((w: string) => w[0])
            .join("")
            .toUpperCase() || "?";
          const colors = [
            "var(--accent-gold)", "var(--accent-blue)", "var(--accent-teal)", "var(--quest-quiz)",
            "var(--accent-bronze)", "var(--status-success)", "var(--accent-earth)", "var(--gold-on-light)",
          ];
          const uidKey = u.uid || displayName;
          const bgColor = colors[uidKey.charCodeAt(uidKey.length - 1) % colors.length];
          return (
            <div className="flex items-center gap-3 min-w-[200px]">
              <div
                className="flex items-center justify-center text-sm font-bold text-[var(--text-inverse)] rounded-full select-none w-9 h-9 shrink-0"
                style={{ background: bgColor }}
              >
                {initials}
              </div>
              <div>
                <p className="text-sm font-semibold text-content-heading">
                  {u.fullName || u.userName}
                </p>
                <p className="text-xs text-content-muted">
                  {u.email}
                </p>
                {meta.showTier && u.tierTitle && (
                  <span className="text-[12px] px-1.5 py-0.5 rounded-sm bg-primary/10 text-primary">
                    {u.tierTitle}
                  </span>
                )}
              </div>
            </div>
          );
        },
      },
    ];

    // Customer specific columns
    if (meta.showTier) {
      base.push({
        accessorKey: "tierId",
        header: "Gói",
        cell: ({ row }) => {
          const tier = row.original.tierTitle || "free";
          const c = TIER_COLORS[tier] ?? TIER_COLORS["free"];
          return (
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-sm text-[12px] font-bold"
              style={{ background: c.bg, color: c.text, border: `1px solid ${c.border}` }}
            >
              {TIER_LABELS[tier] ?? tier}
            </span>
          );
        },
      });
    }

    if (meta.showToken) {
      base.push({
        accessorKey: "token",
        header: "Token",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Coins className="h-3.5 w-3.5 text-accent-gold" />
            <span className="text-sm font-semibold text-content-heading">
              {row.original.token.toLocaleString("vi-VN")}
            </span>
          </div>
        ),
      });
    }

    base.push(
      {
        accessorKey: "createdAt",
        header: "Ngày tạo",
        cell: ({ row }) => (
          <span className="text-xs text-content-muted">
            {formatDate(row.original.createdAt)}
          </span>
        ),
      },
      {
        accessorKey: "deletedAt",
        header: () => <span className="whitespace-nowrap">Trạng thái</span>,
        cell: ({ row }) => {
          const u = row.original;
          const isDeleted = isUserDeleted(u);
          return isDeleted ? (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-2.5 py-1 text-[12px] font-bold bg-[var(--status-danger-bg)] text-[var(--accent-danger)] border border-[var(--status-danger-border)]">
              <LockKeyhole className="w-3 h-3" />
              Đã khóa
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-2.5 py-1 text-[12px] font-bold bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" />
              Hoạt động
            </span>
          );
        },
      },
      {
        id: "actions",
        header: () => <div className="pr-2 text-right">Thao tác</div>,
        cell: ({ row }) => {
          const u = row.original;
          const isDeleted = isUserDeleted(u);
          return (
            <div className="flex items-center justify-end gap-1">
              {isDeleted ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-sm text-[var(--status-success)]"
                  title="Mở khóa tài khoản"
                  onClick={() => {
                    setRestoreTarget(u);
                    setRestoreOpen(true);
                  }}
                  disabled={restoreUser.isPending}
                >
                  <LockKeyholeOpen className="w-4 h-4" />
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-sm text-accent-danger"
                  title="Khóa tài khoản"
                  onClick={() => {
                    setDeleteTarget(u);
                    setDeleteOpen(true);
                  }}
                  disabled={deleteUser.isPending}
                >
                  <LockKeyhole className="w-4 h-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-sm text-[var(--header-text-muted)]"
                title="Chỉnh sửa"
                onClick={() => openEdit(u)}
              >
                <Pencil className="w-4 h-4" />
              </Button>
            </div>
          );
        },
      }
    );

    return base;
  }, [meta, deleteUser.isPending, restoreUser.isPending]);


  const Icon = meta.icon;


  // Render


  return (
    <StaffShell
      title={`Quản lý ${meta.label}`}
      label="Tài khoản"
      description={meta.description}
      icon={Icon}
      accent={meta.accent}
    >
      <div className="space-y-6">
      {/* Stats summary strip */}
      {!isLoading && (
        <StaffStatsGrid>
          <StaffStatCard
            label="Tổng tài khoản"
            value={allUsers.length}
            icon={<Users className="w-5 h-5" />}
            tone="blue"
          />
          <StaffStatCard
            label="Đang hoạt động"
            value={allUsers.filter((u) => !isUserDeleted(u)).length}
            icon={<ShieldCheck className="w-5 h-5" />}
            tone="green"
          />
          <StaffStatCard
            label="Đang bị khóa"
            value={allUsers.filter((u) => isUserDeleted(u)).length}
            icon={<LockKeyhole className="w-5 h-5" />}
            tone="red"
          />
          {meta.showToken && (
            <StaffStatCard
              label="Tổng token còn lại"
              value={allUsers.reduce((s, u) => s + (u.token || 0), 0).toLocaleString("vi-VN")}
              icon={<Coins className="w-5 h-5" />}
              tone="gold"
            />
          )}
        </StaffStatsGrid>
      )}
      {/* Main table card */}
      <section className="p-6 space-y-5 border rounded-xl bg-[var(--bg-surface)] border-border-card">
        {/* Same list header as every other list: title and count, actions right, search on its own row. */}
        <ListHeader
          title={`Danh sách ${meta.label}`}
          count={
            isLoading ? (
              "Đang tải..."
            ) : (
              <>
                {filtered.length} tài khoản
                {isFetching && <FetchingBadge active />}
              </>
            )
          }
          actions={
            (lockedInView.length > 0 || canCreate) && (
              <>
            {lockedInView.length > 0 && (
              <Button
                variant="outline"
                onClick={() => setBatchOpen(true)}
                disabled={restoreBatch.isPending}
                className="h-10 shrink-0 gap-1.5 rounded-sm border-[var(--status-success-border)] text-[var(--status-success)] hover:bg-[var(--status-success-bg)]"
              >
                <LockKeyholeOpen className="w-4 h-4" />
                Mở khóa {lockedInView.length} tài khoản
              </Button>
            )}
            {canCreate && (
              <Button
                onClick={openCreate}
                className="text-white border-0 rounded-sm gap-1.5 shrink-0 bg-[var(--accent-gold)] hover:bg-[var(--accent-bronze)]"
              >
                <Plus className="w-4 h-4" />
                Tạo tài khoản
              </Button>
            )}
              </>
            )
          }
        >
            <div className="relative w-full sm:min-w-[260px] sm:flex-1">
              <Search className="absolute w-4 h-4 -translate-y-1/2 left-3 top-1/2 text-content-subtle" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, email..."
                className="pl-10 h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)]"
              />
            </div>
        </ListHeader>

        {/* Table */}
        <StaffDataTable
          columns={columns}
          data={filtered}
          isLoading={isLoading}
          isFetching={isFetching}
          emptyMessage={`Không tìm thấy ${meta.label.toLowerCase()} phù hợp.`}
        />
      </section>

      {/* Create / Edit dialog */}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-md staff-theme rounded-xl bg-[var(--bg-surface)] border-border-card text-content-text">
          <DialogHeader>
            <DialogTitle className="text-content-heading">
              {formMode === "create" ? `Tạo tài khoản ${meta.label}` : "Chỉnh sửa tài khoản"}
            </DialogTitle>
            <DialogDescription className="text-content-muted">
              {formMode === "create"
                ? `Tài khoản mới sẽ có vai trò ${meta.label} và đăng nhập được ngay bằng email/mật khẩu bên dưới.`
                : "Cập nhật thông tin tài khoản người dùng."}
            </DialogDescription>
          </DialogHeader>

          <div className="py-1 space-y-4">
            {/* Username */}
            <div className="space-y-1.5">
              <Label className="text-content-heading text-[13px]">
                Tên người dùng <span className="text-destructive">*</span>
              </Label>
              <Input
                value={formData.userName ?? ""}
                onChange={(e) => setFormData((p: Partial<AdminUser>) => ({ ...p, userName: e.target.value }))}
                placeholder="Nhập tên người dùng"
                className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
              />
            </div>

            {/* Full Name */}
            <div className="space-y-1.5">
              <Label className="text-content-heading text-[13px]">
                Họ và tên {formMode === "create" && <span className="text-destructive">*</span>}
              </Label>
              <Input
                value={formData.fullName ?? ""}
                onChange={(e) => setFormData((p: Partial<AdminUser>) => ({ ...p, fullName: e.target.value }))}
                placeholder="Nhập họ và tên"
                className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
              />
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <Label className="text-content-heading text-[13px]">
                Email <span className="text-destructive">*</span>
              </Label>
              <Input
                type="email"
                value={formData.email ?? ""}
                disabled={formMode === "edit"}
                onChange={(e) => setFormData((p: Partial<AdminUser>) => ({ ...p, email: e.target.value }))}
                placeholder="example@historytalk.vn"
                className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading disabled:opacity-60"
              />
            </div>

            {formMode === "create" ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-content-heading text-[13px]">
                    Mật khẩu <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Tối thiểu 8 ký tự"
                    className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-content-heading text-[13px]">
                    Xác nhận mật khẩu <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
                  />
                  {confirmPassword && password !== confirmPassword && (
                    <p className="text-[12px] text-destructive">Mật khẩu xác nhận không khớp.</p>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Phone Number */}
                <div className="space-y-1.5">
                  <Label className="text-content-heading text-[13px]">
                    Số điện thoại
                  </Label>
                  <Input
                    value={formData.phoneNumber ?? ""}
                    onChange={(e) => setFormData((p: Partial<AdminUser>) => ({ ...p, phoneNumber: e.target.value }))}
                    placeholder="Nhập số điện thoại"
                    className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
                  />
                </div>

                {/* Address */}
                <div className="space-y-1.5">
                  <Label className="text-content-heading text-[13px]">
                    Địa chỉ
                  </Label>
                  <Input
                    value={formData.address ?? ""}
                    onChange={(e) => setFormData((p: Partial<AdminUser>) => ({ ...p, address: e.target.value }))}
                    placeholder="Nhập địa chỉ"
                    className="h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading"
                  />
                </div>

                {/* Tier - customer only (read only, cannot change via update API) */}
                {meta.showTier && formTarget?.tierTitle && (
                  <div className="space-y-1.5">
                    <Label className="text-content-heading text-[13px]">Gói dịch vụ hiện tại</Label>
                    <div className="h-10 rounded-sm border px-3 flex items-center text-sm bg-[var(--bg-elevated)] border-[var(--border-strong)] text-content-heading">
                      {formTarget.tierTitle}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {formError && (creating ? !!(formData.userName?.trim() && formData.email?.trim() && password) : true) && (
            <p role="alert" className="text-xs text-destructive">{formError}</p>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setFormOpen(false)}
              className="rounded-sm border-card-light-border"
            >
              Huỷ
            </Button>
            <Button
              onClick={handleFormSave}
              disabled={!isFormValid || createUser.isPending || updateUser.isPending}
              className="text-white border-0 rounded-sm bg-[var(--accent-gold)] hover:bg-[var(--accent-bronze)]"
            >
              {createUser.isPending || updateUser.isPending
                ? "Đang lưu..."
                : formMode === "create"
                  ? "Tạo tài khoản"
                  : "Lưu thay đổi"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deactivate confirm */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Khóa tài khoản?"
        description={`Tài khoản "${deleteTarget?.fullName || deleteTarget?.userName}" sẽ bị vô hiệu hóa. Bạn có thể mở khóa lại bất kỳ lúc nào.`}
        confirmLabel={deleteUser.isPending ? "Đang khóa..." : "Khóa tài khoản"}
        variant="danger"
        isPending={deleteUser.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteUser.mutate(
            { uid: deleteTarget.uid, role: deleteTarget.role },
            {
              onSuccess: () => {
                setDeleteOpen(false);
                setDeleteTarget(null);
              },
            }
          );
        }}
      />

      {/* Bulk restore confirm (PATCH /admin/users/restore/batch) */}
      <ConfirmDialog
        open={batchOpen}
        onOpenChange={setBatchOpen}
        title={`Mở khóa ${lockedInView.length} tài khoản?`}
        description={
          search.trim()
            ? `Các tài khoản ${meta.label} đang khóa khớp với "${search.trim()}" sẽ được kích hoạt trở lại.`
            : `Mọi tài khoản ${meta.label} đang khóa sẽ được kích hoạt trở lại.`
        }
        confirmLabel="Mở khóa tất cả"
        isPending={restoreBatch.isPending}
        onConfirm={() =>
          restoreBatch.mutate(
            lockedInView.map((u) => u.uid),
            { onSuccess: () => setBatchOpen(false) },
          )
        }
      >
        <ul className="space-y-1">
          {lockedInView.slice(0, 20).map((u) => (
            <li key={u.uid} className="truncate">
              • {u.fullName || u.userName} <span className="text-content-muted">({u.email})</span>
            </li>
          ))}
          {lockedInView.length > 20 && <li className="text-content-muted">… và {lockedInView.length - 20} tài khoản khác</li>}
        </ul>
      </ConfirmDialog>

      {/* Restore confirm */}
      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        title="Mở khóa tài khoản?"
        description={`Tài khoản "${restoreTarget?.fullName || restoreTarget?.userName}" sẽ được kích hoạt trở lại.`}
        confirmLabel={restoreUser.isPending ? "Đang mở khóa..." : "Mở khóa"}
        variant="primary"
        isPending={restoreUser.isPending}
        onConfirm={() => {
          if (!restoreTarget) return;
          restoreUser.mutate(
            { uid: restoreTarget.uid, role: restoreTarget.role },
            {
              onSuccess: () => {
                setRestoreOpen(false);
                setRestoreTarget(null);
              },
            }
          );
        }}
      />

    </StaffShell>
  );
}
