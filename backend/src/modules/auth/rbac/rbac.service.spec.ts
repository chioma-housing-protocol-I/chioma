import { Test, TestingModule } from '@nestjs/testing';
import { UserRole } from '../../users/entities/user.entity';
import { Permission } from './permissions';
import { RbacService } from './rbac.service';

describe('RbacService', () => {
  let service: RbacService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [RbacService],
    }).compile();

    service = module.get<RbacService>(RbacService);
  });

  describe('can', () => {
    it('grants a role its direct permissions', () => {
      expect(service.can(UserRole.USER, Permission.BookingCreate)).toBe(true);
      expect(service.can(UserRole.AGENT, Permission.PropertyCreate)).toBe(true);
    });

    it('denies permissions a role does not hold', () => {
      expect(service.can(UserRole.USER, Permission.PropertyCreate)).toBe(false);
      expect(service.can(UserRole.AGENT, Permission.UserDelete)).toBe(false);
    });

    it('returns false for a missing role', () => {
      expect(service.can(undefined, Permission.PropertyRead)).toBe(false);
      expect(service.can(null, Permission.PropertyRead)).toBe(false);
    });
  });

  describe('inheritance', () => {
    it('lets higher roles inherit permissions from lower roles', () => {
      // AGENT inherits USER permissions
      expect(service.can(UserRole.AGENT, Permission.BookingCreate)).toBe(true);
      // ADMIN inherits AGENT (and therefore USER) permissions
      expect(service.can(UserRole.ADMIN, Permission.PropertyPublish)).toBe(
        true,
      );
      expect(service.can(UserRole.ADMIN, Permission.BookingCreate)).toBe(true);
      // SUPER_ADMIN inherits everything
      expect(service.can(UserRole.SUPER_ADMIN, Permission.PropertyRead)).toBe(
        true,
      );
      expect(service.can(UserRole.SUPER_ADMIN, Permission.AuditRead)).toBe(
        true,
      );
      expect(
        service.can(UserRole.SUPER_ADMIN, Permission.SystemConfigure),
      ).toBe(true);
    });

    it('does not leak permissions downward', () => {
      expect(service.can(UserRole.USER, Permission.AuditRead)).toBe(false);
      expect(service.can(UserRole.ADMIN, Permission.SystemConfigure)).toBe(
        false,
      );
    });
  });

  describe('canAll / canAny', () => {
    it('canAll requires every permission', () => {
      expect(
        service.canAll(UserRole.AGENT, [
          Permission.PropertyCreate,
          Permission.PropertyPublish,
        ]),
      ).toBe(true);
      expect(
        service.canAll(UserRole.AGENT, [
          Permission.PropertyCreate,
          Permission.UserDelete,
        ]),
      ).toBe(false);
    });

    it('canAny requires at least one permission', () => {
      expect(
        service.canAny(UserRole.USER, [
          Permission.UserDelete,
          Permission.BookingCreate,
        ]),
      ).toBe(true);
      expect(
        service.canAny(UserRole.USER, [
          Permission.UserDelete,
          Permission.SystemConfigure,
        ]),
      ).toBe(false);
    });
  });

  describe('roleInheritsFrom', () => {
    it('is true for the same role', () => {
      expect(service.roleInheritsFrom(UserRole.ADMIN, UserRole.ADMIN)).toBe(
        true,
      );
    });

    it('is true for an ancestor role', () => {
      expect(service.roleInheritsFrom(UserRole.ADMIN, UserRole.USER)).toBe(
        true,
      );
      expect(
        service.roleInheritsFrom(UserRole.SUPER_ADMIN, UserRole.AGENT),
      ).toBe(true);
    });

    it('is false for a descendant role', () => {
      expect(service.roleInheritsFrom(UserRole.USER, UserRole.ADMIN)).toBe(
        false,
      );
    });
  });

  describe('getPermissionsForRole', () => {
    it('includes inherited permissions', () => {
      const perms = service.getPermissionsForRole(UserRole.ADMIN);
      expect(perms).toEqual(expect.arrayContaining([Permission.BookingCreate]));
      expect(perms).toEqual(expect.arrayContaining([Permission.AuditRead]));
    });
  });
});
