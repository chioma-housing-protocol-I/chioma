import { UserRole } from '../../users/entities/user.entity';

/**
 * Granular permissions used throughout the application.
 *
 * Permissions are expressed as `resource:action` strings so they read
 * naturally at the call site (`@RequirePermissions(Permission.PropertyUpdate)`)
 * and remain easy to extend without touching guards or services.
 */
export enum Permission {
  // Property management
  PropertyCreate = 'property:create',
  PropertyRead = 'property:read',
  PropertyUpdate = 'property:update',
  PropertyDelete = 'property:delete',
  PropertyPublish = 'property:publish',

  // Booking lifecycle
  BookingCreate = 'booking:create',
  BookingRead = 'booking:read',
  BookingCancel = 'booking:cancel',
  BookingManage = 'booking:manage',

  // User administration
  UserRead = 'user:read',
  UserUpdate = 'user:update',
  UserSuspend = 'user:suspend',
  UserDelete = 'user:delete',

  // Role / access administration
  RoleAssign = 'role:assign',
  RoleRevoke = 'role:revoke',

  // Disputes & moderation
  DisputeRead = 'dispute:read',
  DisputeResolve = 'dispute:resolve',

  // Platform / system administration
  AuditRead = 'audit:read',
  FeatureFlagManage = 'feature-flag:manage',
  SystemConfigure = 'system:configure',
}

/**
 * Direct permission grants per role. A role inherits every permission from the
 * roles listed in {@link ROLE_HIERARCHY} on top of the permissions below, so
 * this map only needs to declare what each role adds.
 */
export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  [UserRole.USER]: [
    Permission.PropertyRead,
    Permission.BookingCreate,
    Permission.BookingRead,
    Permission.BookingCancel,
  ],

  [UserRole.AGENT]: [
    Permission.PropertyCreate,
    Permission.PropertyUpdate,
    Permission.PropertyDelete,
    Permission.PropertyPublish,
    Permission.BookingManage,
    Permission.DisputeRead,
  ],

  [UserRole.ADMIN]: [
    Permission.UserRead,
    Permission.UserUpdate,
    Permission.UserSuspend,
    Permission.DisputeResolve,
    Permission.AuditRead,
    Permission.FeatureFlagManage,
  ],

  [UserRole.SUPER_ADMIN]: [
    Permission.UserDelete,
    Permission.RoleAssign,
    Permission.RoleRevoke,
    Permission.SystemConfigure,
  ],
};

/**
 * Role inheritance graph. Each role additionally receives all permissions of
 * the roles it extends. Keeping the hierarchy declarative makes it trivial to
 * reshape the role tree without rewriting permission lists.
 *
 * USER  ⊂  AGENT  ⊂  ADMIN  ⊂  SUPER_ADMIN
 */
export const ROLE_HIERARCHY: Record<UserRole, UserRole[]> = {
  [UserRole.USER]: [],
  [UserRole.AGENT]: [UserRole.USER],
  [UserRole.ADMIN]: [UserRole.AGENT],
  [UserRole.SUPER_ADMIN]: [UserRole.ADMIN],
};
