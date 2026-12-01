import { rolePermissionCodes } from "@/lib/role-permissions";
import type { User } from "@/lib/types";

export const SUPER_ADMIN_ROLE = "Super Admin";

export function hasPermission(
  user: User | null | undefined,
  permission: string
): boolean {
  if (!user?.role?.permissions) return false;
  return rolePermissionCodes(user.role.permissions).includes(permission);
}

export function hasAnyPermission(
  user: User | null | undefined,
  permissions: string[]
): boolean {
  return permissions.some((p) => hasPermission(user, p));
}

/** Super Admin can hard-delete; every other role soft-deletes. */
export function isSuperAdmin(user: User | null | undefined): boolean {
  if (!user?.role?.name) return false;
  if (user.role.name === SUPER_ADMIN_ROLE) return true;
  return hasPermission(user, "data.hard_delete");
}

export function deleteActionLabel(user: User | null | undefined): string {
  return isSuperAdmin(user) ? "Permanently delete" : "Deactivate";
}

export function deleteConfirmDescription(
  user: User | null | undefined,
  entityLabel: string
): string {
  if (isSuperAdmin(user)) {
    return `${entityLabel} will be permanently removed from the database, including associated data where allowed.`;
  }
  return `${entityLabel} will be marked inactive and hidden from day-to-day lists. History is preserved.`;
}

/** Label for transactional delete (purchases/sales/lots/transfers). */
export function voidActionLabel(user: User | null | undefined): string {
  return isSuperAdmin(user) ? "Permanently delete" : "Void";
}

export function voidConfirmDescription(
  user: User | null | undefined,
  entityLabel: string
): string {
  if (isSuperAdmin(user)) {
    return `${entityLabel} will be permanently removed after reversing stock and ledger entries. This cannot be undone.`;
  }
  return `${entityLabel} will be voided. Stock and ledger are reversed; the record is kept for history.`;
}
