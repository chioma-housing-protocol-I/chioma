import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Role, SystemRole } from './entities/role.entity';
import {
  Permission,
  PermissionAction,
  PermissionResource,
} from './entities/permission.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';

export interface PermissionCheck {
  resource: PermissionResource;
  action: PermissionAction;
}

@Injectable()
export class RbacService {
  private readonly logger = new Logger(RbacService.name);

  // Default permission matrix for system roles
  private readonly defaultPermissions: Record<SystemRole, PermissionCheck[]> = {
    [SystemRole.SUPER_ADMIN]: Object.values(PermissionResource).flatMap((r) =>
      Object.values(PermissionAction).map((a) => ({
        resource: r as PermissionResource,
        action: a as PermissionAction,
      })),
    ),
    [SystemRole.ADMIN]: [
      { resource: PermissionResource.USERS, action: PermissionAction.READ },
      { resource: PermissionResource.USERS, action: PermissionAction.UPDATE },
      { resource: PermissionResource.USERS, action: PermissionAction.DELETE },
      {
        resource: PermissionResource.PROPERTIES,
        action: PermissionAction.MANAGE,
      },
      {
        resource: PermissionResource.AGREEMENTS,
        action: PermissionAction.MANAGE,
      },
      {
        resource: PermissionResource.PAYMENTS,
        action: PermissionAction.MANAGE,
      },
      {
        resource: PermissionResource.DISPUTES,
        action: PermissionAction.MANAGE,
      },
      { resource: PermissionResource.KYC, action: PermissionAction.MANAGE },
      { resource: PermissionResource.AUDIT, action: PermissionAction.READ },
      { resource: PermissionResource.SECURITY, action: PermissionAction.READ },
      { resource: PermissionResource.REPORTS, action: PermissionAction.READ },
      { resource: PermissionResource.REPORTS, action: PermissionAction.EXPORT },
      {
        resource: PermissionResource.NOTIFICATIONS,
        action: PermissionAction.MANAGE,
      },
    ],
    [SystemRole.AUDITOR]: [
      { resource: PermissionResource.AUDIT, action: PermissionAction.READ },
      { resource: PermissionResource.AUDIT, action: PermissionAction.EXPORT },
      { resource: PermissionResource.SECURITY, action: PermissionAction.READ },
      { resource: PermissionResource.REPORTS, action: PermissionAction.READ },
      { resource: PermissionResource.REPORTS, action: PermissionAction.EXPORT },
      { resource: PermissionResource.PAYMENTS, action: PermissionAction.READ },
      {
        resource: PermissionResource.AGREEMENTS,
        action: PermissionAction.READ,
      },
    ],
    [SystemRole.SUPPORT]: [
      { resource: PermissionResource.USERS, action: PermissionAction.READ },
      { resource: PermissionResource.DISPUTES, action: PermissionAction.READ },
      {
        resource: PermissionResource.DISPUTES,
        action: PermissionAction.UPDATE,
      },
      {
        resource: PermissionResource.NOTIFICATIONS,
        action: PermissionAction.CREATE,
      },
    ],
    // user: inherits base user permissions AND renter capabilities
    // (formerly: USER + TENANT)
    [SystemRole.USER]: [
      {
        resource: PermissionResource.PROPERTIES,
        action: PermissionAction.READ,
      },
      { resource: PermissionResource.USERS, action: PermissionAction.READ },
      {
        resource: PermissionResource.AGREEMENTS,
        action: PermissionAction.READ,
      },
      {
        resource: PermissionResource.PAYMENTS,
        action: PermissionAction.CREATE,
      },
      { resource: PermissionResource.PAYMENTS, action: PermissionAction.READ },
      {
        resource: PermissionResource.DISPUTES,
        action: PermissionAction.CREATE,
      },
      { resource: PermissionResource.DISPUTES, action: PermissionAction.READ },
    ],
  };

  constructor(
    @InjectRepository(Role)
    private roleRepository: Repository<Role>,
    @InjectRepository(Permission)
    private permissionRepository: Repository<Permission>,
  ) {}

  /**
   * Check if a user role has a specific permission using the default matrix.
   * For DB-backed roles, use hasPermissionByRoleId.
   */
  hasPermission(
    userRole: string,
    resource: PermissionResource,
    action: PermissionAction,
  ): boolean {
    const systemRole = userRole as SystemRole;
    const permissions = this.defaultPermissions[systemRole];
    if (!permissions) return false;

    return permissions.some(
      (p) =>
        p.resource === resource &&
        (p.action === action || p.action === PermissionAction.MANAGE),
    );
  }

  /**
   * Assert permission or throw ForbiddenException.
   */
  assertPermission(
    userRole: string,
    resource: PermissionResource,
    action: PermissionAction,
  ): void {
    if (!this.hasPermission(userRole, resource, action)) {
      this.logger.warn(
        `Permission denied: role=${userRole} resource=${resource} action=${action}`,
      );
      throw new ForbiddenException(
        `Insufficient permissions: cannot ${action} ${resource}`,
      );
    }
  }

  /**
   * Get all permissions for a role from the default matrix.
   */
  getPermissionsForRole(userRole: string): PermissionCheck[] {
    const systemRole = userRole as SystemRole;
    return this.defaultPermissions[systemRole] ?? [];
  }

  /**
   * Seed default roles and permissions into the database.
   */
  async seedDefaultRoles(): Promise<void> {
    this.logger.log('Seeding default roles and permissions');

    for (const [roleName, perms] of Object.entries(this.defaultPermissions)) {
      // Upsert permissions
      const permEntities: Permission[] = [];
      for (const perm of perms) {
        let permission = await this.permissionRepository.findOne({
          where: { resource: perm.resource, action: perm.action },
        });
        if (!permission) {
          permission = this.permissionRepository.create({
            name: `${perm.action}:${perm.resource}`,
            resource: perm.resource,
            action: perm.action,
            description: `Permission to ${perm.action} ${perm.resource}`,
          });
          permission = await this.permissionRepository.save(permission);
        }
        permEntities.push(permission);
      }

      // Upsert role
      let role = await this.roleRepository.findOne({
        where: { name: roleName },
        relations: ['permissions'],
      });
      if (!role) {
        role = this.roleRepository.create({
          name: roleName,
          systemRole: roleName as SystemRole,
          description: `System role: ${roleName}`,
        });
      }
      role.permissions = permEntities;
      await this.roleRepository.save(role);
    }

    this.logger.log('Default roles and permissions seeded successfully');
  }

  /**
   * Find a role by name.
   */
  async findRoleByName(name: string): Promise<Role | null> {
    return this.roleRepository.findOne({
      where: { name },
      relations: ['permissions'],
    });
  }

  /**
   * List all roles.
   */
  async findAllRoles(): Promise<Role[]> {
    return this.roleRepository.find({ relations: ['permissions'] });
  }

  /**
   * List all permissions.
   */
  async findAllPermissions(): Promise<Permission[]> {
    return this.permissionRepository.find();
  }

  /**
   * Create a custom (non-system) role.
   */
  async createRole(dto: CreateRoleDto): Promise<Role> {
    const existing = await this.roleRepository.findOne({
      where: { name: dto.name },
    });
    if (existing) {
      throw new ConflictException(`Role "${dto.name}" already exists`);
    }

    const role = this.roleRepository.create({
      name: dto.name,
      description: dto.description ?? null,
      permissions: [],
    });

    return this.roleRepository.save(role);
  }

  /**
   * Update a role's name/description and/or replace its permission set.
   */
  async updateRole(id: string, dto: UpdateRoleDto): Promise<Role> {
    const role = await this.roleRepository.findOne({
      where: { id },
      relations: ['permissions'],
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    if (dto.name !== undefined && dto.name !== role.name) {
      const existing = await this.roleRepository.findOne({
        where: { name: dto.name },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException(`Role "${dto.name}" already exists`);
      }
      role.name = dto.name;
    }

    if (dto.description !== undefined) {
      role.description = dto.description;
    }

    if (dto.permissionIds !== undefined) {
      role.permissions = await this.resolvePermissions(dto.permissionIds);
    }

    return this.roleRepository.save(role);
  }

  /**
   * Delete a custom role. System roles are protected from deletion.
   */
  async deleteRole(id: string): Promise<void> {
    const role = await this.roleRepository.findOne({ where: { id } });
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (role.systemRole) {
      throw new BadRequestException('System roles cannot be deleted');
    }
    await this.roleRepository.remove(role);
  }

  /**
   * Create a permission.
   */
  async createPermission(dto: CreatePermissionDto): Promise<Permission> {
    const existing = await this.permissionRepository.findOne({
      where: { resource: dto.resource, action: dto.action },
    });
    if (existing) {
      throw new ConflictException(
        `Permission for ${dto.action}:${dto.resource} already exists`,
      );
    }

    const permission = this.permissionRepository.create({
      name: dto.name,
      description: dto.description ?? null,
      resource: dto.resource,
      action: dto.action,
    });

    return this.permissionRepository.save(permission);
  }

  /**
   * Update a permission.
   */
  async updatePermission(
    id: string,
    dto: UpdatePermissionDto,
  ): Promise<Permission> {
    const permission = await this.permissionRepository.findOne({
      where: { id },
    });
    if (!permission) {
      throw new NotFoundException('Permission not found');
    }

    const resource = dto.resource ?? permission.resource;
    const action = dto.action ?? permission.action;

    if (
      resource !== permission.resource ||
      action !== permission.action
    ) {
      const existing = await this.permissionRepository.findOne({
        where: { resource, action },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException(
          `Permission for ${action}:${resource} already exists`,
        );
      }
    }

    if (dto.name !== undefined) {
      permission.name = dto.name;
    }
    if (dto.description !== undefined) {
      permission.description = dto.description;
    }
    permission.resource = resource;
    permission.action = action;

    return this.permissionRepository.save(permission);
  }

  /**
   * Delete a permission.
   */
  async deletePermission(id: string): Promise<void> {
    const permission = await this.permissionRepository.findOne({
      where: { id },
    });
    if (!permission) {
      throw new NotFoundException('Permission not found');
    }
    await this.permissionRepository.remove(permission);
  }

  /**
   * Resolve a list of permission ids, rejecting any unknown ids.
   */
  private async resolvePermissions(ids: string[]): Promise<Permission[]> {
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) return [];

    const permissions = await this.permissionRepository.find({
      where: { id: In(uniqueIds) },
    });
    if (permissions.length !== uniqueIds.length) {
      throw new BadRequestException('One or more permission IDs are invalid');
    }
    return permissions;
  }
}
