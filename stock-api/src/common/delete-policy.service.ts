import { Injectable } from '@nestjs/common';
import type { JwtPayload } from './decorators/current-user.decorator';
import { isSuperAdmin } from './utils/role-access.util';

export type DeleteMode = 'hard' | 'soft';

export type DeleteActor = {
  userId?: string | null;
  roleName?: string | null;
  permissions?: string[] | null;
};

export function deleteActorFromUser(
  user?: JwtPayload | null,
): DeleteActor {
  return {
    userId: user?.sub ?? null,
    roleName: user?.roleName ?? null,
    permissions: user?.permissions ?? null,
  };
}

/**
 * Super Admin permanently removes records; every other role soft-deletes.
 */
@Injectable()
export class DeletePolicyService {
  canHardDelete(actor?: DeleteActor | null): boolean {
    if (!actor) return false;
    if (isSuperAdmin(actor.roleName)) return true;
    return Boolean(actor.permissions?.includes('data.hard_delete'));
  }

  resolveMode(actor?: DeleteActor | null): DeleteMode {
    return this.canHardDelete(actor) ? 'hard' : 'soft';
  }
}
