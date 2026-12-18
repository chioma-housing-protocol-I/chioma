import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export enum ExportType {
  PROPERTY = 'property',
  PAYMENT = 'payment',
  USER_ACTIVITY = 'user_activity',
  ALL = 'all',
}

export enum ExportFormat {
  CSV = 'csv',
  JSON = 'json',
  EXCEL = 'excel',
}

export class ExportAnalyticsDto {
  @ApiPropertyOptional({ enum: ExportType, default: ExportType.ALL })
  @IsEnum(ExportType)
  exportType: ExportType;

  @ApiPropertyOptional({ enum: ExportFormat, default: ExportFormat.JSON })
  @IsEnum(ExportFormat)
  format: ExportFormat;

  @ApiPropertyOptional({ minimum: 1, maximum: 365 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;

  @ApiPropertyOptional({ description: 'ISO-8601 start date of the window' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'ISO-8601 end date of the window' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Restrict the export to one property' })
  @IsOptional()
  @IsString()
  propertyId?: string;
}
