import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { DocumentService } from './document.service';
import { Document } from './document.entity';
import {
  CreateDocumentDto,
  DocumentFilterDto,
  DocumentResponseDto,
  ShareDocumentDto,
  SignDocumentDto,
  SignatureVerificationDto,
  UpdateDocumentDto,
} from './dto/document.dto';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';

@ApiTags('Documents')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('documents')
export class DocumentController {
  constructor(private readonly documentService: DocumentService) {}

  @Post()
  @ApiOperation({ summary: 'Create a document record' })
  @ApiResponse({
    status: 201,
    description: 'Document created',
    type: DocumentResponseDto,
  })
  async create(
    @Body() dto: CreateDocumentDto,
    @CurrentUser() user: User,
  ): Promise<DocumentResponseDto> {
    const doc = await this.documentService.create(dto, user.id);
    return this.toResponse(doc);
  }

  @Get()
  @ApiOperation({ summary: 'List documents with filtering and pagination' })
  @ApiPaginatedResponse(DocumentResponseDto)
  @ApiQuery({
    name: 'role',
    required: false,
    description: 'Filter by role (owner/shared)',
  })
  async findAll(
    @Query() filters: DocumentFilterDto,
    @Query('role') role: string | undefined,
    @CurrentUser() user: User,
  ) {
    if (role === 'shared') {
      const result = await this.documentService.findSharedWithUser(
        user.id,
        filters.page,
        filters.limit,
      );
      return { ...result, data: result.data.map((d) => this.toResponse(d)) };
    }
    const result = await this.documentService.findAll(user.id, filters);
    return { ...result, data: result.data.map((d) => this.toResponse(d)) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single document' })
  @ApiResponse({ status: 200, type: DocumentResponseDto })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: User,
  ): Promise<DocumentResponseDto> {
    const doc = await this.documentService.findOne(id, user.id);
    return this.toResponse(doc);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update document metadata' })
  @ApiResponse({ status: 200, type: DocumentResponseDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateDocumentDto,
    @CurrentUser() user: User,
  ): Promise<DocumentResponseDto> {
    const doc = await this.documentService.update(id, dto, user.id);
    return this.toResponse(doc);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a document' })
  @ApiResponse({ status: 200, description: 'Document deleted' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: User,
  ): Promise<{ success: true }> {
    await this.documentService.remove(id, user.id);
    return { success: true };
  }

  @Post(':id/share')
  @ApiOperation({ summary: 'Share a document with a tenant' })
  @ApiResponse({ status: 200, type: DocumentResponseDto })
  async share(
    @Param('id') id: string,
    @Body() dto: ShareDocumentDto,
    @CurrentUser() user: User,
  ): Promise<DocumentResponseDto> {
    const doc = await this.documentService.share(id, dto.tenantId, user.id);
    return this.toResponse(doc);
  }

  @Post(':id/sign')
  @ApiOperation({ summary: 'Sign a document as one of its parties' })
  @ApiResponse({ status: 200, type: DocumentResponseDto })
  @ApiResponse({ status: 403, description: 'Not a party to the document' })
  @ApiResponse({ status: 409, description: 'Already signed by this user' })
  async sign(
    @Param('id') id: string,
    @Body() dto: SignDocumentDto,
    @CurrentUser() user: User,
  ): Promise<DocumentResponseDto> {
    const doc = await this.documentService.sign(id, user.id, dto.signatureData);
    return this.toResponse(doc);
  }

  @Get(':id/signatures')
  @ApiOperation({
    summary: 'Verify the integrity of all signatures on a document',
  })
  @ApiResponse({ status: 200, type: SignatureVerificationDto })
  async verifySignatures(
    @Param('id') id: string,
    @CurrentUser() user: User,
  ): Promise<SignatureVerificationDto> {
    return this.documentService.verifySignatures(id, user.id);
  }

  /** Expose who signed and when, but never the raw signature payloads. */
  private toResponse(doc: Document): DocumentResponseDto {
    return {
      id: doc.id,
      name: doc.name,
      type: doc.type,
      status: doc.status,
      category: doc.category,
      fileKey: doc.fileKey,
      fileSize: doc.fileSize,
      fileType: doc.fileType,
      propertyId: doc.propertyId,
      tenantId: doc.tenantId,
      ownerId: doc.ownerId,
      description: doc.description,
      sharedWith: doc.sharedWith,
      signatures:
        doc.signatures?.map(({ signerId, signedAt }) => ({
          signerId,
          signedAt,
        })) ?? null,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }
}
