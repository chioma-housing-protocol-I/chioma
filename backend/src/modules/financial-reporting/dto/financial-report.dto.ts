import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

/** Kinds of financial report the reporting service can assemble. */
export enum FinancialReportType {
  REVENUE_SUMMARY = 'revenue_summary',
  RENT_COLLECTION = 'rent_collection',
  PLATFORM_FEES = 'platform_fees',
  COMPREHENSIVE = 'comprehensive',
}

/** Output formats supported for generated financial reports. */
export enum FinancialReportFormat {
  JSON = 'json',
  CSV = 'csv',
  EXCEL = 'excel',
}

export class FinancialReportQueryDto {
  @ApiPropertyOptional({
    enum: FinancialReportType,
    default: FinancialReportType.COMPREHENSIVE,
  })
  @IsOptional()
  @IsEnum(FinancialReportType)
  reportType?: FinancialReportType = FinancialReportType.COMPREHENSIVE;

  @ApiPropertyOptional({
    enum: FinancialReportFormat,
    default: FinancialReportFormat.JSON,
  })
  @IsOptional()
  @IsEnum(FinancialReportFormat)
  format?: FinancialReportFormat = FinancialReportFormat.JSON;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 365,
    description: 'Window length in days when startDate is not supplied',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;

  @ApiPropertyOptional({ description: 'ISO-8601 start date of the window' })
  @IsOptional()
  @IsISO8601()
  startDate?: string;

  @ApiPropertyOptional({ description: 'ISO-8601 end date of the window' })
  @IsOptional()
  @IsISO8601()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Restrict rent-collection reporting to one property',
  })
  @IsOptional()
  @IsUUID()
  propertyId?: string;
}
