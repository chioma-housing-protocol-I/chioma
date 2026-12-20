import {
  Controller,
  Get,
  Post,
  Query,
  Res,
  UseGuards,
  Body,
} from '@nestjs/common';
import { Response } from 'express';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ExportFormat } from './dto/export-analytics.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { AnalyticsService } from './analytics.service';
import { LandlordAnalyticsQueryDto } from './dto/landlord-analytics-query.dto';
import { ExportAnalyticsDto } from './dto/export-analytics.dto';
import { GenerateReportDto } from './dto/generate-report.dto';
import { UseReplica } from '../../common/decorators/use-replica.decorator';

@ApiTags('Analytics')
@Controller('analytics')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @ApiOkResponse({ description: 'Retrieved landlord dashboard analytics' })
  @Get('landlord/dashboard')
  @UseReplica({
    maxStaleness: '5m',
    reason: 'Dashboard analytics tolerate staleness for performance',
  })
  @ApiOperation({ summary: 'Get landlord property analytics dashboard data' })
  @ApiQuery({
    name: 'days',
    required: false,
    type: Number,
    description: 'Number of days to include in trend data (1-365)',
  })
  async getLandlordDashboard(
    @CurrentUser() user: User,
    @Query() query: LandlordAnalyticsQueryDto,
  ) {
    return this.analyticsService.getLandlordDashboard(
      user.id,
      query.days ?? 30,
    );
  }

  @ApiOkResponse({ description: 'Analytics export file stream' })
  @Get('landlord/export')
  @ApiOperation({
    summary: 'Export landlord analytics as CSV, JSON or Excel (.xlsx)',
  })
  async exportLandlordAnalytics(
    @CurrentUser() user: User,
    @Query() query: ExportAnalyticsDto,
    @Res() res: Response,
  ) {
    const file = await this.analyticsService.exportAnalyticsFile(
      user.id,
      query.format ?? ExportFormat.JSON,
      query.days ?? 30,
    );
    res.setHeader('Content-Type', file.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    res.send(file.body);
  }

  @ApiOkResponse({ description: 'Retrieved landlord platform fees summary' })
  @Get('landlord/fees-summary')
  @UseReplica({
    maxStaleness: '5m',
    reason: 'Fees summary tolerates staleness',
  })
  @ApiOperation({ summary: 'Get landlord platform fees summary' })
  async getLandlordFeesSummary(@CurrentUser() user: User) {
    return this.analyticsService.getLandlordFeesSummary(user.id);
  }

  @ApiOkResponse({ description: 'Retrieved overall dashboard metrics' })
  @Get('dashboard/metrics')
  @UseReplica({
    maxStaleness: '5m',
    reason: 'Dashboard metrics tolerate staleness',
  })
  @ApiOperation({ summary: 'Get overall dashboard metrics' })
  async getDashboardMetrics(@CurrentUser() user: User) {
    return this.analyticsService.getDashboardMetrics(user.id);
  }

  @ApiOkResponse({ description: 'Retrieved payment analytics' })
  @Get('payment/analytics')
  @UseReplica({
    maxStaleness: '5m',
    reason: 'Payment analytics tolerate staleness',
  })
  @ApiOperation({ summary: 'Get payment analytics data' })
  @ApiQuery({
    name: 'days',
    required: false,
    type: Number,
    description: 'Number of days to include (1-365)',
  })
  async getPaymentAnalytics(
    @CurrentUser() user: User,
    @Query() query: LandlordAnalyticsQueryDto,
  ) {
    return this.analyticsService.getPaymentAnalytics(user.id, query.days ?? 30);
  }

  @ApiOkResponse({ description: 'Retrieved user activity analytics' })
  @Get('user/activity')
  @UseReplica({
    maxStaleness: '5m',
    reason: 'User activity analytics tolerate staleness',
  })
  @ApiOperation({ summary: 'Get user activity analytics' })
  @ApiQuery({
    name: 'days',
    required: false,
    type: Number,
    description: 'Number of days to include (1-365)',
  })
  async getUserActivityAnalytics(
    @CurrentUser() user: User,
    @Query() query: LandlordAnalyticsQueryDto,
  ) {
    return this.analyticsService.getUserActivityAnalytics(
      user.id,
      query.days ?? 30,
    );
  }

  @ApiCreatedResponse({ description: 'Analytics report generated' })
  @Post('reports/generate')
  @ApiOperation({ summary: 'Generate analytics report' })
  async generateReport(
    @CurrentUser() user: User,
    @Body() dto: GenerateReportDto,
  ) {
    return this.analyticsService.generateReport(user.id, dto);
  }

  @ApiCreatedResponse({ description: 'Analytics export generated' })
  @Post('export')
  @ApiOperation({ summary: 'Export analytics data' })
  async exportAnalytics(
    @CurrentUser() user: User,
    @Body() dto: ExportAnalyticsDto,
  ) {
    return this.analyticsService.exportAnalyticsData(user.id, dto);
  }
}
