import { applyDecorators, SetMetadata } from '@nestjs/common';
import { Permission } from '../rbac/permissions';

export const PERMISSIONS_KEY = 'permissions';
export const PERMISSIONS_MODE_KEY = 'permissions_mode';

/**
 * Require the current user's role to grant ALL of the given permissions.
 *
 * @example
 * ```ts
 * @RequirePermissions(Permission.PropertyUpdate, Permission.PropertyPublish)
 * @Patch(':id/publish')
 * publish() {}
 * ```
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/**
 * Require the current user's role to grant AT LEAST ONE of the given
 * permissions.
 */
export const RequireAnyPermission = (...permissions: Permission[]) =>
  applyDecorators(
    SetMetadata(PERMISSIONS_KEY, permissions),
    SetMetadata(PERMISSIONS_MODE_KEY, 'any'),
  );
