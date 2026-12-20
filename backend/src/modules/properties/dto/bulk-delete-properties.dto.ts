import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { BULK_IMPORT_MAX_ITEMS } from './bulk-create-properties.dto';

export class BulkDeletePropertiesDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(BULK_IMPORT_MAX_ITEMS)
  @IsUUID('4', { each: true })
  ids: string[];
}
