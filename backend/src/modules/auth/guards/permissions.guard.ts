import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../users/entities/user.entity';
import {
  PERMISSIONS_KEY,
  PERMISSIONS_MODE_KEY,
} from '../decorators/permissions.decorator';
import { Permission } from '../rbac/permissions';
import { RbacService } from '../rbac/rbac.service';

/**
 * Enforces permission metadata set by `@RequirePermissions` /
 * `@RequireAnyPermission`. Routes with no permission metadata are allowed
 * through, so this guard can be registered globally alongside the JWT guard.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly rbac: RbacService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required || required.length === 0) {
      return true;
    }

    const mode =
      this.reflector.getAllAndOverride<'all' | 'any'>(PERMISSIONS_MODE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'all';

    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: { id?: string; role?: UserRole } }>();

    if (!user) {
      this.logger.warn('PermissionsGuard: No user found in request');
      throw new ForbiddenException('User not authenticated');
    }

    if (!user.role) {
      this.logger.warn(
        `PermissionsGuard: User ${user.id} has no role assigned`,
      );
      throw new ForbiddenException('User has no role assigned');
    }

    const granted =
      mode === 'any'
        ? this.rbac.canAny(user.role, required)
        : this.rbac.canAll(user.role, required);

    if (!granted) {
      this.logger.warn(
        `PermissionsGuard: User ${user.id} (${user.role}) lacks ${mode} of: ${required.join(', ')}`,
      );
      throw new ForbiddenException(
        `Insufficient permissions. Required (${mode}): ${required.join(', ')}`,
      );
    }

    return true;
  }
}
