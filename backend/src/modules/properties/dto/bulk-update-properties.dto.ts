import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { UpdatePropertyDto } from './update-property.dto';
import { BULK_IMPORT_MAX_ITEMS } from './bulk-create-properties.dto';

export class BulkUpdatePropertyItemDto {
  @ApiProperty()
  @IsUUID()
  id: string;

  @ApiProperty({ type: UpdatePropertyDto })
  @ValidateNested()
  @Type(() => UpdatePropertyDto)
  data: UpdatePropertyDto;
}

export class BulkUpdatePropertiesDto {
  @ApiProperty({ type: [BulkUpdatePropertyItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(BULK_IMPORT_MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => BulkUpdatePropertyItemDto)
  items: BulkUpdatePropertyItemDto[];
}
