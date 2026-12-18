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
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { FinancialReportService } from './financial-report.service';
import { FinancialReportQueryDto } from './dto/financial-report.dto';

/**
 * Financial reporting API (#2335).
 *
 * All endpoints are JWT-guarded and scoped to the authenticated user's own
 * payments, rent agreements and sublet bookings.
 */
@ApiTags('Financial Reports')
@Controller('financial-reports')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
export class FinancialReportController {
  constructor(private readonly reportService: FinancialReportService) {}

  @ApiOkResponse({ description: 'Financial report generated as JSON' })
  @Get('summary')
  @ApiOperation({
    summary: 'Generate a financial report (revenue, rent collection, fees)',
  })
  async getReport(
    @CurrentUser() user: User,
    @Query() query: FinancialReportQueryDto,
  ) {
    return this.reportService.generateReport(user.id, query);
  }

  @ApiOkResponse({ description: 'Financial report file downloaded' })
  @Get('export')
  @ApiOperation({
    summary: 'Download a financial report as JSON, CSV or Excel (.xlsx)',
  })
  async exportReport(
    @CurrentUser() user: User,
    @Query() query: FinancialReportQueryDto,
    @Res() res: Response,
  ) {
    const file = await this.reportService.exportReport(user.id, query);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    res.send(file.body);
  }

  @ApiCreatedResponse({ description: 'Financial report generated' })
  @Post('generate')
  @ApiOperation({ summary: 'Generate a financial report envelope' })
  async generateReport(
    @CurrentUser() user: User,
    @Body() dto: FinancialReportQueryDto,
  ) {
    return this.reportService.generateReport(user.id, dto);
  }

  @ApiOkResponse({ description: 'Revenue summary retrieved' })
  @Get('revenue/summary')
  @ApiOperation({ summary: 'Get payment revenue summary for a date window' })
  async getRevenueSummary(
    @CurrentUser() user: User,
    @Query() query: FinancialReportQueryDto,
  ) {
    const range = this.reportService.resolveRange(query);
    return this.reportService.getRevenueSummary(user.id, range);
  }

  @ApiOkResponse({ description: 'Rent collection report retrieved' })
  @Get('rent-collection')
  @ApiOperation({ summary: 'Get rent collection report for a date window' })
  async getRentCollection(
    @CurrentUser() user: User,
    @Query() query: FinancialReportQueryDto,
  ) {
    const range = this.reportService.resolveRange(query);
    return this.reportService.getRentCollection(
      user.id,
      range,
      query.propertyId,
    );
  }

  @ApiOkResponse({ description: 'Platform fees report retrieved' })
  @Get('platform-fees')
  @ApiOperation({ summary: 'Get sublet platform fees report' })
  async getPlatformFees(
    @CurrentUser() user: User,
    @Query() query: FinancialReportQueryDto,
  ) {
    const range = this.reportService.resolveRange(query);
    return this.reportService.getPlatformFees(user.id, range);
  }
}
