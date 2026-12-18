import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { DocumentStatus, DocumentType } from '../document.entity';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class CreateDocumentDto {
  @ApiProperty({ example: 'Lease Agreement.pdf' })
  @IsString()
  @MaxLength(255)
  name: string;

  @ApiProperty({ enum: DocumentType, example: DocumentType.LEASE })
  @IsEnum(DocumentType)
  type: string;

  @ApiProperty({ example: 'lease' })
  @IsString()
  @MaxLength(50)
  category: string;

  @ApiProperty({ example: 'docs/user/filename' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  fileKey: string;

  @ApiProperty({ example: 1024000 })
  @IsNumber()
  @Min(1)
  fileSize: number;

  @ApiProperty({ example: 'application/pdf' })
  @IsString()
  @MaxLength(128)
  fileType: string;

  @ApiPropertyOptional({ example: 'uuid-of-property' })
  @IsOptional()
  @IsString()
  propertyId?: string;

  @ApiPropertyOptional({ example: 'uuid-of-tenant' })
  @IsOptional()
  @IsString()
  tenantId?: string;

  @ApiPropertyOptional({ example: 'Annual lease agreement' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateDocumentDto {
  @ApiPropertyOptional({ example: 'Updated Name.pdf' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional({
    enum: DocumentStatus,
    example: DocumentStatus.ARCHIVED,
  })
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: string;

  @ApiPropertyOptional({ example: 'Updated description' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class ShareDocumentDto {
  @ApiProperty({ example: 'uuid-of-tenant' })
  @IsString()
  tenantId: string;
}

export class SignDocumentDto {
  @ApiProperty({
    description:
      'Captured signature payload (e.g. base64 signature image or typed name attestation)',
    example: 'data:image/png;base64,iVBORw0...',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100000)
  signatureData: string;
}

export class SignatureStatusDto {
  @ApiProperty()
  signerId: string;

  @ApiProperty()
  signedAt: string;

  @ApiProperty({
    description:
      'False when the document content changed after signing (tamper detected)',
  })
  valid: boolean;
}

export class SignatureVerificationDto {
  @ApiProperty()
  documentId: string;

  @ApiProperty()
  signatureCount: number;

  @ApiProperty({
    description:
      'True when at least one signature exists and every signature hash still matches the document content',
  })
  allValid: boolean;

  @ApiProperty({ type: [SignatureStatusDto] })
  signatures: SignatureStatusDto[];
}

export class DocumentFilterDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DocumentStatus })
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: string;

  @ApiPropertyOptional({ enum: DocumentType })
  @IsOptional()
  @IsEnum(DocumentType)
  type?: string;

  @ApiPropertyOptional({ example: 'lease' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string;

  @ApiPropertyOptional({ example: 'uuid-of-property' })
  @IsOptional()
  @IsString()
  propertyId?: string;

  @ApiPropertyOptional({ example: 'agreement' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;
}

export class DocumentResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: DocumentType })
  type: string;

  @ApiProperty({ enum: DocumentStatus })
  status: string;

  @ApiProperty()
  category: string;

  @ApiProperty()
  fileKey: string;

  @ApiProperty()
  fileSize: number;

  @ApiProperty()
  fileType: string;

  @ApiProperty({ nullable: true })
  propertyId: string | null;

  @ApiProperty({ nullable: true })
  tenantId: string | null;

  @ApiProperty()
  ownerId: string;

  @ApiProperty({ nullable: true })
  description: string | null;

  @ApiProperty({ nullable: true })
  sharedWith: string[] | null;

  @ApiProperty({ type: [SignatureStatusDto], nullable: true })
  signatures: { signerId: string; signedAt: string }[] | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}
