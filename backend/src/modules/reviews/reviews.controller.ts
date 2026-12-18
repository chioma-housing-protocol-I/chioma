import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { ReviewsService } from './reviews.service';
import { Review } from './review.entity';
import { GuestReview } from './entities/guest-review.entity';
import { HostReview } from './entities/host-review.entity';
import { CreateReviewDto } from './dto/create-review.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PostGuestReviewDto } from './dto/post-guest-review.dto';
import { PostHostReviewDto } from './dto/post-host-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { RespondReviewDto } from './dto/respond-review.dto';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { CacheResponseInterceptor } from '../../common/interceptors/cache-response.interceptor';

@ApiTags('Reviews')
@Controller('reviews')
@UseGuards(JwtAuthGuard)
@UseInterceptors(CacheResponseInterceptor)
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a review',
    description:
      'Submit a review for a user (e.g. landlord/tenant) in a given context (LEASE, MAINTENANCE).',
  })
  @ApiResponse({ status: 201, description: 'Review created' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  async createReview(
    @Body() body: CreateReviewDto,
    @Req() req: { user?: { id: string } },
  ): Promise<Review> {
    const payload = {
      ...body,
      reviewerId: req.user?.id ?? '',
    };
    return this.reviewsService.create(payload as Partial<Review>);
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @Get()
  @ApiOperation({
    summary:
      'Get reviews for the authenticated user with pagination and filters',
  })
  @ApiPaginatedResponse(Review)
  async getMyReviews(
    @Req() req: { user?: { id: string } },
    @Query() query: PaginationQueryDto,
    @Query('role') role?: string,
    @Query('status') status?: string,
    @Query('rating') rating?: number,
    @Query('search') search?: string,
  ) {
    return this.reviewsService.getMyReviews(
      req.user?.id ?? '',
      query.page,
      query.limit,
      { role, status, rating, search },
    );
  }

  @Get('user/:userId')
  @ApiOperation({ summary: 'Get reviews for a user' })
  @ApiParam({ name: 'userId', description: 'User ID (reviewee)' })
  @ApiPaginatedResponse(Review)
  async getUserReviews(
    @Param('userId') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.reviewsService.getUserReviews(userId, query.page, query.limit);
  }

  @Get('user/:userId/rating-summary')
  @ApiOperation({
    summary: 'Get the aggregated rating summary for a landlord/user',
    description:
      'Average rating, total review count and 1-5 star distribution for a reviewed user.',
  })
  @ApiParam({ name: 'userId', description: 'User ID (reviewee)' })
  @ApiResponse({ status: 200, description: 'Rating summary' })
  async getUserRatingSummary(@Param('userId') userId: string) {
    return this.reviewsService.getUserRatingSummary(userId);
  }

  @Get('property/:propertyId')
  @ApiOperation({ summary: 'Get reviews for a property' })
  @ApiParam({ name: 'propertyId', description: 'Property ID' })
  @ApiPaginatedResponse(Review)
  async getPropertyReviews(
    @Param('propertyId') propertyId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.reviewsService.getPropertyReviews(
      propertyId,
      query.page,
      query.limit,
    );
  }

  @Get('property/:propertyId/rating-summary')
  @ApiOperation({
    summary: 'Get the aggregated rating summary for a property',
    description:
      'Average rating, total review count and 1-5 star distribution for a property.',
  })
  @ApiParam({ name: 'propertyId', description: 'Property ID' })
  @ApiResponse({ status: 200, description: 'Rating summary' })
  async getPropertyRatingSummary(@Param('propertyId') propertyId: string) {
    return this.reviewsService.getPropertyRatingSummary(propertyId);
  }

  @Post('report/:reviewId')
  @ApiOperation({
    summary: 'Report a review',
    description: 'Flag a review for moderation (e.g. inappropriate content).',
  })
  @ApiParam({ name: 'reviewId', description: 'Review ID' })
  @ApiResponse({
    status: 200,
    description: 'Review reported',
    schema: { type: 'object', properties: { success: { type: 'boolean' } } },
  })
  async reportReview(
    @Param('reviewId') reviewId: string,
  ): Promise<{ success: boolean }> {
    await this.reviewsService.reportReview(reviewId);
    return { success: true };
  }

  @ApiResponse({ status: 201, description: 'Created' })
  @ApiOperation({ summary: 'Post guest review' })
  @Post('guest')
  async postGuestReview(
    @Body() dto: PostGuestReviewDto,
    @Req() req: { user?: { id: string } },
  ) {
    return this.reviewsService.postGuestReview(dto, req.user?.id ?? '');
  }

  @ApiResponse({ status: 201, description: 'Created' })
  @ApiOperation({ summary: 'Post host review' })
  @Post('host')
  async postHostReview(
    @Body() dto: PostHostReviewDto,
    @Req() req: { user?: { id: string } },
  ) {
    return this.reviewsService.postHostReview(dto, req.user?.id ?? '');
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @ApiOperation({ summary: 'Get guest reviews' })
  @Get('guest/:userId')
  @ApiPaginatedResponse(GuestReview)
  async getGuestReviews(
    @Param('userId') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.reviewsService.getGuestReviews(userId, query.page, query.limit);
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @ApiOperation({ summary: 'Get host reviews' })
  @Get('host/:userId')
  @ApiPaginatedResponse(HostReview)
  async getHostReviews(
    @Param('userId') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.reviewsService.getHostReviews(userId, query.page, query.limit);
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @ApiOperation({ summary: 'Get reputation' })
  @Get('reputation/:userId')
  async getReputation(@Param('userId') userId: string) {
    return this.reviewsService.getReputation(userId);
  }

  @ApiResponse({ status: 200, description: 'Response saved' })
  @ApiResponse({ status: 403, description: 'Not the reviewed party' })
  @ApiOperation({
    summary: 'Respond to a review',
    description:
      'Create or edit the public response to a review. Only the reviewed party (host/landlord) may respond; one response per review.',
  })
  @ApiParam({ name: 'id', description: 'Review ID' })
  @Put(':id/response')
  async respondToReview(
    @Param('id') id: string,
    @Body() dto: RespondReviewDto,
    @Req() req: { user?: { id: string } },
  ): Promise<Review> {
    return this.reviewsService.respondToReview(id, dto, req.user?.id ?? '');
  }

  @ApiResponse({ status: 200, description: 'Updated' })
  @ApiOperation({ summary: 'Update review' })
  @Patch(':id')
  async updateReview(
    @Param('id') id: string,
    @Body() dto: UpdateReviewDto,
    @Req() req: { user?: { id: string } },
  ) {
    return this.reviewsService.updateReview(id, dto, req.user?.id ?? '');
  }

  @ApiResponse({ status: 200, description: 'Deleted' })
  @ApiOperation({ summary: 'Delete review' })
  @Delete(':id')
  async deleteReview(
    @Param('id') id: string,
    @Req() req: { user?: { id: string } },
  ) {
    return this.reviewsService.deleteReview(id, req.user?.id ?? '');
  }
}
