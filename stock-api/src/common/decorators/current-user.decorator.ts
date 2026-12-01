import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface JwtPayload {
  sub: string;
  email: string;
  /** Populated by PermissionsGuard after an authenticated permission check. */
  roleName?: string | null;
  permissions?: string[];
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user ?? { sub: '', email: '' };
    return {
      ...user,
      roleName: request.roleName ?? user.roleName ?? null,
      permissions: request.permissions ?? user.permissions ?? [],
    };
  },
);
