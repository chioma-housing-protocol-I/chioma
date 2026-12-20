import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Res,
  UseGuards,
  ParseUUIDPipe,
  DefaultValuePipe,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { SecurityEventsService } from './security-events.service';
import { ThreatDetectionService } from './threat-detection.service';
import { SecurityIncidentService } from './security-incident.service';
import { ComplianceService } from './compliance.service';
import { RbacService } from './rbac.service';
import { BlockchainAuditService } from './blockchain-audit.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { User, UserRole } from '../users/entities/user.entity';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PermissionDelegationService } from './permission-delegation.service';
import { AuditLog } from '../audit/decorators/audit-log.decorator';
import { AuditAction, AuditLevel } from '../audit/entities/audit-log.entity';
import { AuditLogInterceptor } from '../audit/interceptors/audit-log.interceptor';
import {
  QueryThreatStatsDto,
  QueryComplianceReportDto,
  ResolveIncidentDto,
  AnchorAuditLogsDto,
  DelegatePermissionDto,
  CreateRoleDto,
  UpdateRoleDto,
  CreatePermissionDto,
  UpdatePermissionDto,
} from './dto';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { SecurityEvent } from './entities/security-event.entity';
import { ThreatEvent } from './entities/threat-event.entity';

@ApiTags('Security')
@Controller()
@UseInterceptors(AuditLogInterceptor)
export class SecurityController {
  constructor(
    private readonly configService: ConfigService,
    private readonly securityEventsService: SecurityEventsService,
    private readonly threatDetectionService: ThreatDetectionService,
    private readonly incidentService: SecurityIncidentService,
    private readonly complianceService: ComplianceService,
    private readonly rbacService: RbacService,
    private readonly permissionDelegationService: PermissionDelegationService,
    private readonly blockchainAuditService: BlockchainAuditService,
  ) {}

  // ─── Public endpoints ─────────────────────────────────────────────────────

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @ApiOperation({ summary: 'Get' })
  @Get('security.txt')
  @Get('.well-known/security.txt')
  @ApiOperation({
    summary: 'Security policy information',
    description: 'Returns security contact and policy information per RFC 9116',
  })
  @ApiResponse({
    status: 200,
    description: 'Security.txt content',
    content: { 'text/plain': { schema: { type: 'string' } } },
  })
  getSecurityTxt(@Res() res: Response): void {
    const contact =
      this.configService.get<string>('SECURITY_CONTACT') ||
      'security@chioma.app';
    const policy =
      this.configService.get<string>('SECURITY_POLICY_URL') ||
      'https://chioma.app/security';
    const ack =
      this.configService.get<string>('SECURITY_ACKNOWLEDGMENTS_URL') ||
      'https://chioma.app/security/acknowledgments';
    const langs =
      this.configService.get<string>('SECURITY_PREFERRED_LANGUAGES') || 'en';
    const canonical =
      this.configService.get<string>('SECURITY_CANONICAL_URL') ||
      'https://chioma.app/.well-known/security.txt';
    const expires =
      this.configService.get<string>('SECURITY_EXPIRES') ||
      new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    const txt = [
      `Contact: ${contact}`,
      `Expires: ${expires}`,
      `Preferred-Languages: ${langs}`,
      `Canonical: ${canonical}`,
      `Policy: ${policy}`,
      `Acknowledgments: ${ack}`,
    ].join('\n');

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(txt);
  }

  // ─── Security Events ──────────────────────────────────────────────────────

  @Get('security/events')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get recent security events' })
  @ApiQuery({ name: 'hours', required: false, type: Number })
  @ApiPaginatedResponse(SecurityEvent)
  async getSecurityEvents(
    @Query('hours', new DefaultValuePipe(24), ParseIntPipe) hours: number,
    @Query() query: PaginationQueryDto,
  ) {
    return this.securityEventsService.getRecentEvents(
      hours,
      query.page,
      query.limit,
    );
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/events/user/:userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get security events for a specific user' })
  @ApiParam({ name: 'userId', type: String })
  @ApiPaginatedResponse(SecurityEvent)
  async getUserEvents(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.securityEventsService.getUserEvents(
      userId,
      query.page,
      query.limit,
    );
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/events/suspicious/:userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Check for suspicious activity on a user account' })
  async detectSuspicious(@Param('userId', ParseUUIDPipe) userId: string) {
    const suspicious =
      await this.securityEventsService.detectSuspiciousActivity(userId);
    return { userId, suspicious };
  }

  // ─── Threat Detection ─────────────────────────────────────────────────────

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/threats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get recent threat events' })
  @ApiPaginatedResponse(ThreatEvent)
  async getThreats(@Query() query: PaginationQueryDto) {
    return this.threatDetectionService.getRecentThreats(
      query.page,
      query.limit,
    );
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/threats/stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get threat detection statistics' })
  async getThreatStats(@Query() query: QueryThreatStatsDto) {
    return this.threatDetectionService.getThreatStats(query.hours);
  }

  @ApiResponse({ status: 200, description: 'Updated' })
  @Patch('security/threats/:id/false-positive')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark a threat event as false positive' })
  @AuditLog({
    action: AuditAction.SECURITY_INCIDENT,
    entityType: 'ThreatEvent',
    level: AuditLevel.SECURITY,
    includeNewValues: true,
  })
  async markFalsePositive(@Param('id', ParseUUIDPipe) threatId: string) {
    await this.threatDetectionService.markFalsePositive(threatId);
  }

  // ─── Incident Management ──────────────────────────────────────────────────

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/incidents')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get open security incidents' })
  async getIncidents(@Query() query: PaginationQueryDto) {
    return this.incidentService.getOpenIncidents(query.page, query.limit);
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/incidents/metrics')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get incident response KPIs (MTTD / MTTR)' })
  async getIncidentMetrics() {
    return this.incidentService.getResponseMetrics();
  }

  @ApiResponse({ status: 201, description: 'Created' })
  @Post('security/incidents/:id/resolve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Resolve a security incident' })
  @AuditLog({
    action: AuditAction.SECURITY_INCIDENT,
    entityType: 'SecurityIncident',
    level: AuditLevel.SECURITY,
    includeNewValues: true,
  })
  async resolveIncident(
    @Param('id') incidentId: string,
    @Body() dto: ResolveIncidentDto,
  ) {
    return this.incidentService.resolveIncident(
      incidentId,
      dto.resolution ?? 'Resolved by admin',
    );
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/incidents/:id/report')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate a post-incident report' })
  async getIncidentReport(@Param('id') incidentId: string) {
    return this.incidentService.generateIncidentReport(incidentId);
  }

  // ─── Compliance Reports ───────────────────────────────────────────────────

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/compliance/score')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get overall security compliance score' })
  async getComplianceScore() {
    return this.complianceService.getSecurityScore();
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/compliance/gdpr')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate GDPR compliance report' })
  async getGdprReport(@Query() query: QueryComplianceReportDto) {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - 30 * 24 * 3600 * 1000);
    return this.complianceService.generateGdprReport(from, to);
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/compliance/soc2')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate SOC2 Type II compliance report' })
  async getSoc2Report(@Query() query: QueryComplianceReportDto) {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - 30 * 24 * 3600 * 1000);
    return this.complianceService.generateSoc2Report(from, to);
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/compliance/pci-dss')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate PCI-DSS compliance report' })
  async getPciDssReport(@Query() query: QueryComplianceReportDto) {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - 30 * 24 * 3600 * 1000);
    return this.complianceService.generatePciDssReport(from, to);
  }

  // ─── RBAC Management ─────────────────────────────────────────────────────

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/rbac/roles')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all RBAC roles with permissions' })
  async getRoles() {
    return this.rbacService.findAllRoles();
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('security/rbac/permissions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all permissions' })
  async getPermissions() {
    return this.rbacService.findAllPermissions();
  }

  @ApiResponse({ status: 201, description: 'Created' })
  @Post('security/rbac/roles')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new RBAC role' })
  @AuditLog({
    action: AuditAction.PERMISSION_CHANGE,
    entityType: 'Role',
    level: AuditLevel.SECURITY,
    includeNewValues: true,
  })
  async createRole(@Body() dto: CreateRoleDto) {
    return this.rbacService.createRole(dto);
  }

  @ApiResponse({ status: 200, description: 'Updated' })
  @Patch('security/rbac/roles/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update a role and/or replace its permission set',
  })
  @AuditLog({
    action: AuditAction.PERMISSION_CHANGE,
    entityType: 'Role',
    level: AuditLevel.SECURITY,
    includeNewValues: true,
  })
  async updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.rbacService.updateRole(id, dto);
  }

  @ApiResponse({ status: 204, description: 'Deleted' })
  @Delete('security/rbac/roles/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a custom RBAC role' })
  @AuditLog({
    action: AuditAction.PERMISSION_CHANGE,
    entityType: 'Role',
    level: AuditLevel.SECURITY,
  })
  async deleteRole(@Param('id', ParseUUIDPipe) id: string) {
    await this.rbacService.deleteRole(id);
  }

  @ApiResponse({ status: 201, description: 'Created' })
  @Post('security/rbac/permissions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new permission' })
  @AuditLog({
    action: AuditAction.PERMISSION_CHANGE,
    entityType: 'Permission',
    level: AuditLevel.SECURITY,
    includeNewValues: true,
  })
  async createPermission(@Body() dto: CreatePermissionDto) {
    return this.rbacService.createPermission(dto);
  }

  @ApiResponse({ status: 200, description: 'Updated' })
  @Patch('security/rbac/permissions/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a permission' })
  @AuditLog({
    action: AuditAction.PERMISSION_CHANGE,
    entityType: 'Permission',
    level: AuditLevel.SECURITY,
    includeNewValues: true,
  })
  async updatePermission(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePermissionDto,
  ) {
    return this.rbacService.updatePermission(id, dto);
  }

  @ApiResponse({ status: 204, description: 'Deleted' })
  @Delete('security/rbac/permissions/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a permission' })
  @AuditLog({
    action: AuditAction.PERMISSION_CHANGE,
    entityType: 'Permission',
    level: AuditLevel.SECURITY,
  })
  async deletePermission(@Param('id', ParseUUIDPipe) id: string) {
    await this.rbacService.deletePermission(id);
  }

  @ApiResponse({ status: 201, description: 'Created' })
  @Post('security/rbac/seed')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Seed default RBAC roles and permissions' })
  @AuditLog({
    action: AuditAction.PERMISSION_CHANGE,
    entityType: 'Rbac',
    level: AuditLevel.SECURITY,
  })
  async seedRbac() {
    await this.rbacService.seedDefaultRoles();
  }

  @Post('security/rbac/delegations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delegate a permission to another admin',
    description:
      'An admin may grant a permission they already hold to another admin. The grant is idempotent.',
  })
  @ApiResponse({ status: 200, description: 'Permission delegated' })
  @AuditLog({
    action: AuditAction.PERMISSION_CHANGE,
    entityType: 'PermissionDelegation',
    level: AuditLevel.SECURITY,
    includeNewValues: true,
  })
  async delegatePermission(
    @CurrentUser() user: User,
    @Body() dto: DelegatePermissionDto,
  ) {
    return this.permissionDelegationService.delegate(user, dto);
  }

  // ─── Blockchain Audit Anchoring ───────────────────────────────────────────

  @ApiResponse({ status: 201, description: 'Created' })
  @Post('security/audit/anchor')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Anchor latest audit log batch to blockchain' })
  @AuditLog({
    action: AuditAction.BLOCKCHAIN_TX_SUBMITTED,
    entityType: 'AuditBatch',
    level: AuditLevel.SECURITY,
    includeNewValues: true,
  })
  async anchorAuditLogs(@Query() query: AnchorAuditLogsDto) {
    const result = await this.blockchainAuditService.anchorAuditBatch(
      query.batchSize,
    );
    if (!result) return { message: 'No un-anchored audit logs found' };
    return result;
  }
}
