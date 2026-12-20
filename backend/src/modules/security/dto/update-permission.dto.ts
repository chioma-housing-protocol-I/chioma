import { ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  PermissionAction,
  PermissionResource,
} from '../entities/permission.entity';

export class UpdatePermissionDto {
  @ApiProperty({ required: false, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @ApiProperty({ required: false, enum: PermissionResource })
  @IsOptional()
  @IsEnum(PermissionResource)
  resource?: PermissionResource;

  @ApiProperty({ required: false, enum: PermissionAction })
  @IsOptional()
  @IsEnum(PermissionAction)
  action?: PermissionAction;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  description?: string;
}
