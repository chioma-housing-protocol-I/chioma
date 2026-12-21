import { Injectable } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { Permission, ROLE_HIERARCHY, ROLE_PERMISSIONS } from './permissions';

/**
 * Resolves effective permissions for roles by flattening the role hierarchy,
 * and answers authorization questions for guards and services.
 *
 * The resolved permission set for each role is computed once and cached, so
 * runtime checks are plain `Set` lookups.
 */
@Injectable()
export class RbacService {
  private readonly resolvedPermissions = new Map<UserRole, Set<Permission>>();

  constructor() {
    for (const role of Object.values(UserRole)) {
      this.resolvedPermissions.set(role, this.resolvePermissions(role));
    }
  }

  /**
   * All permissions a role effectively holds, including those inherited from
   * ancestor roles in {@link ROLE_HIERARCHY}.
   */
  getPermissionsForRole(role: UserRole): Permission[] {
    return [...(this.resolvedPermissions.get(role) ?? new Set())];
  }

  /** Whether a role holds a single permission. */
  can(role: UserRole | undefined | null, permission: Permission): boolean {
    if (!role) {
      return false;
    }
    return this.resolvedPermissions.get(role)?.has(permission) ?? false;
  }

  /** Whether a role holds every one of the given permissions. */
  canAll(
    role: UserRole | undefined | null,
    permissions: Permission[],
  ): boolean {
    return permissions.every((permission) => this.can(role, permission));
  }

  /** Whether a role holds at least one of the given permissions. */
  canAny(
    role: UserRole | undefined | null,
    permissions: Permission[],
  ): boolean {
    return permissions.some((permission) => this.can(role, permission));
  }

  /**
   * Whether `role` is `target` or inherits from it (i.e. sits at or above
   * `target` in the hierarchy). Useful for "at least this role" checks.
   */
  roleInheritsFrom(role: UserRole, target: UserRole): boolean {
    if (role === target) {
      return true;
    }
    return this.ancestorsOf(role).has(target);
  }

  private resolvePermissions(role: UserRole): Set<Permission> {
    const permissions = new Set<Permission>(ROLE_PERMISSIONS[role] ?? []);
    for (const ancestor of this.ancestorsOf(role)) {
      for (const permission of ROLE_PERMISSIONS[ancestor] ?? []) {
        permissions.add(permission);
      }
    }
    return permissions;
  }

  /** Transitively collects every role that `role` inherits from. */
  private ancestorsOf(role: UserRole): Set<UserRole> {
    const ancestors = new Set<UserRole>();
    const stack = [...(ROLE_HIERARCHY[role] ?? [])];

    while (stack.length > 0) {
      const next = stack.pop()!;
      if (ancestors.has(next)) {
        continue;
      }
      ancestors.add(next);
      stack.push(...(ROLE_HIERARCHY[next] ?? []));
    }

    return ancestors;
  }
}
