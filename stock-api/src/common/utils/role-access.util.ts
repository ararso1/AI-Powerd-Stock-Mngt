import { ROLE_NAMES } from '../../database/constants/permissions';

/** Admin-like roles that bypass approval gates and see all dashboards. */
export function isElevatedAdmin(
  roleName: string | null | undefined,
): boolean {
  return (
    roleName === ROLE_NAMES.SUPER_ADMIN || roleName === ROLE_NAMES.ADMIN
  );
}

export function isSuperAdmin(roleName: string | null | undefined): boolean {
  return roleName === ROLE_NAMES.SUPER_ADMIN;
}
