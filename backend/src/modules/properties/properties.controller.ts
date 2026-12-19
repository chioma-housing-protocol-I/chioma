import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  UseInterceptors,
  ClassSerializerInterceptor,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { ApiStandardErrors } from '../../common/decorators/api-standard-errors.decorator';
import { UseReplica } from '../../common/decorators/use-replica.decorator';
import { PropertiesService } from './properties.service';
import { PropertyImportService } from './property-import.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { BulkCreatePropertiesDto } from './dto/bulk-create-properties.dto';
import { BulkUpdatePropertiesDto } from './dto/bulk-update-properties.dto';
import { BulkDeletePropertiesDto } from './dto/bulk-delete-properties.dto';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { QueryPropertyDto } from './dto/query-property.dto';
import {
  StartPropertyListingWizardDto,
  UpdatePropertyListingWizardStepDto,
} from './dto/property-listing-wizard.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User, UserRole } from '../users/entities/user.entity';
import { ListingStatus, Property } from './entities/property.entity';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { ReviewsService } from '../reviews/reviews.service';
import { Review } from '../reviews/review.entity';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { CacheControl } from '../../common/decorators/cache-control.decorator';

@ApiTags('Properties')
@Controller('properties')
@ApiStandardErrors()
// Every response here can carry a loaded `owner` (User) relation
// (findOne/findOnePublic load it via `relations: [..., 'owner']`).
// Without this, class-transformer's @Exclude() decorators on
// User (password, refreshToken, etc.) are never applied, so a public,
// unauthenticated GET /properties/:id call returns the landlord's
// bcrypt password hash in the response. Found while writing snapshot
// tests for this endpoint (#2044); the same gap likely exists on other
// controllers that load a User relation without this interceptor
// (agreements, bookings before this was added elsewhere, payments) —
// see this PR's description for the full disclosure.
@UseInterceptors(ClassSerializerInterceptor)
export class PropertiesController {
  constructor(
    private readonly propertiesService: PropertiesService,
    private readonly propertyImportService: PropertyImportService,
    private readonly reviewsService: ReviewsService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new property listing',
    description:
      'Creates a new property listing. Only agents (landlords) and admins can create properties.',
  })
  @ApiResponse({
    status: 201,
    description: 'Property created successfully',
  })
  async create(
    @Body() createPropertyDto: CreatePropertyDto,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.create(
      createPropertyDto,
      user.id,
      user,
    );
  }

  @Post('bulk')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Bulk import property listings',
    description:
      'Imports up to 500 listings in chunks of 50, with one transaction per chunk.',
  })
  @ApiResponse({ status: 201, description: 'Properties imported successfully' })
  async bulkCreate(
    @Body() dto: BulkCreatePropertiesDto,
    @CurrentUser() user: User,
  ) {
    return await this.propertyImportService.bulkCreate(
      dto.properties,
      user.id,
      user,
    );
  }

  @Patch('bulk')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Bulk update property listings',
    description:
      'Updates up to 500 listings by id. Each item is authorized and applied independently, so one failing item does not block the rest of the batch.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Per-item results: succeeded properties and failed ids with error messages',
  })
  async bulkUpdate(
    @Body() dto: BulkUpdatePropertiesDto,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.bulkUpdate(dto.items, user);
  }

  @Delete('bulk')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Bulk delete (archive) property listings',
    description:
      'Archives up to 500 listings by id. Each item is authorized and applied independently, so one failing item does not block the rest of the batch.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Per-item results: succeeded ids and failed ids with error messages',
  })
  async bulkRemove(
    @Body() dto: BulkDeletePropertiesDto,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.bulkRemove(dto.ids, user);
  }

  @Get()
  @UseReplica({
    maxStaleness: '30s',
    reason: 'Browse listings tolerate brief replication lag',
  })
  @CacheControl.public(60)
  @ApiOperation({
    summary: 'List all properties',
    description:
      'Retrieve a paginated list of property listings with optional filtering. By default, returns only published properties for public access.',
  })
  @ApiPaginatedResponse(Property)
  async findAll(@Query() query: QueryPropertyDto) {
    // For public access, only show published properties unless status is explicitly set
    if (!query.status) {
      query.status = ListingStatus.PUBLISHED;
    }
    return await this.propertiesService.findAll(query);
  }

  @Get('my-properties')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @CacheControl.private(30)
  @ApiOperation({
    summary: 'List current user properties',
    description: 'Retrieve all properties owned by the authenticated user.',
  })
  @ApiPaginatedResponse(Property)
  async findMyProperties(
    @Query() query: QueryPropertyDto,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.findAll({
      ...query,
      ownerId: user.id,
      status: query.status, // Allow filtering by any status for own properties
    });
  }

  @Post(':id/view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record a property view',
    description:
      'Increments view count and updates last viewed time for published listings.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({ status: 200, description: 'View recorded' })
  async recordView(@Param('id', ParseUUIDPipe) id: string) {
    return await this.propertiesService.recordView(id);
  }

  @Post(':id/favorite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record a favorite',
    description: 'Increments favorite count for a published listing.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({ status: 200, description: 'Favorite recorded' })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async recordFavorite(@Param('id', ParseUUIDPipe) id: string) {
    return await this.propertiesService.recordFavorite(id);
  }

  @Get(':id')
  @UseReplica({
    maxStaleness: '30s',
    reason: 'Property detail view tolerates brief replication lag',
  })
  @CacheControl.public(60)
  @ApiOperation({
    summary: 'Get a specific property',
    description:
      'Retrieve detailed information about a specific property by its ID. Only published properties are publicly accessible.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Property retrieved successfully',
  })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return await this.propertiesService.findOnePublic(id);
  }

  @Get(':id/reviews')
  @UseReplica({
    maxStaleness: '30s',
    reason: 'Review listings tolerate brief replication lag',
  })
  @ApiOperation({
    summary: 'Get reviews for a property',
    description:
      'Retrieve a paginated list of reviews for a specific property.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiPaginatedResponse(Review)
  @ApiResponse({ status: 404, description: 'Property not found' })
  async getPropertyReviews(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    // Validates the property exists (and is published) before listing its
    // reviews, so an unpublished or deleted property's ID 404s instead of
    // silently returning an empty page.
    await this.propertiesService.findOnePublic(id);
    return await this.reviewsService.getPropertyReviews(
      id,
      query.page,
      query.limit,
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Update a property',
    description:
      'Update an existing property. Only the owner or admin can update a property.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Property updated successfully',
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - JWT token required',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - not the owner or admin',
  })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updatePropertyDto: UpdatePropertyDto,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.update(id, updatePropertyDto, user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a property',
    description:
      'Delete a property listing. Only the owner or admin can delete a property.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({ status: 204, description: 'Property deleted successfully' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - JWT token required',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - not the owner or admin',
  })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.remove(id, user);
  }

  @Post(':id/publish')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publish a property',
    description:
      'Change property status from draft to published. Only the owner or admin can publish.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Property published successfully',
  })
  @ApiResponse({ status: 400, description: 'Property cannot be published' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - JWT token required',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - not the owner or admin',
  })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.publish(id, user);
  }

  @Post(':id/archive')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Archive a property',
    description:
      'Archive a property listing. Only the owner or admin can archive.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({ status: 200, description: 'Property archived successfully' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - JWT token required',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - not the owner or admin',
  })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.archive(id, user);
  }

  @Post(':id/mark-rented')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mark a property as rented',
    description:
      'Mark a property as rented. Only the owner or admin can change this status.',
  })
  @ApiParam({
    name: 'id',
    description: 'Property UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Property marked as rented successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - JWT token required',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - not the owner or admin',
  })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async markAsRented(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.markAsRented(id, user);
  }

  @ApiResponse({ status: 201, description: 'Created' })
  @Post('/property-listings/wizard/start')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Start property listing wizard',
    description: 'Creates a server-side draft for the property listing wizard.',
  })
  async startListingWizard(
    @Body() body: StartPropertyListingWizardDto,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.startWizard(user.id, body.data);
  }

  @ApiResponse({ status: 200, description: 'Updated' })
  @Patch('/property-listings/wizard/:id/step')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update a wizard step',
    description: 'Persists the current step payload and step progress.',
  })
  async updateListingWizardStep(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdatePropertyListingWizardStepDto,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.updateWizardStep(id, user.id, body);
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get('/property-listings/wizard/:id/draft')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Get wizard draft',
    description: 'Returns an existing draft for resume-later functionality.',
  })
  async getListingWizardDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.getWizardDraft(id, user.id);
  }

  @ApiResponse({ status: 200, description: 'Deleted' })
  @Delete('/property-listings/wizard/:id/draft')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete wizard draft',
    description: 'Deletes a wizard draft for the current user.',
  })
  async deleteListingWizardDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.propertiesService.deleteWizardDraft(id, user.id);
  }

  @ApiResponse({ status: 201, description: 'Created' })
  @Post('/property-listings/wizard/:id/publish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publish wizard draft',
    description:
      'Validates the wizard draft, creates a property listing, and publishes it.',
  })
  async publishListingWizard(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return await this.propertiesService.publishWizardDraft(id, user.id);
  }
}
