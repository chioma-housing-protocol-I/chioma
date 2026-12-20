import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Review } from './review.entity';
import { containsProhibitedLanguage } from './review-moderation.util';
import { GuestReview } from './entities/guest-review.entity';
import { HostReview } from './entities/host-review.entity';
import { PostGuestReviewDto } from './dto/post-guest-review.dto';
import { PostHostReviewDto } from './dto/post-host-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { RespondReviewDto } from './dto/respond-review.dto';
import { PaginationUtils } from '../../common/utils';
import {
  AgreementStatus,
  RentAgreement,
} from '../rent/entities/rent-contract.entity';
import {
  ReviewNotFoundError,
  AuthorizationError,
  ValidationError,
  BusinessRuleViolationError,
  AgreementNotFoundError,
} from '../../common/errors/domain-errors';

/** Days after a booking completes during which reviews are accepted. */
export const DEFAULT_REVIEW_WINDOW_DAYS = 30;

/** Aggregated rating information for a property or a user (landlord). */
export interface RatingSummary {
  average: number;
  total: number;
  distribution: { [star: string]: number };
}

@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(Review)
    private readonly reviewRepository: Repository<Review>,
    @InjectRepository(GuestReview)
    private readonly guestReviewRepository: Repository<GuestReview>,
    @InjectRepository(HostReview)
    private readonly hostReviewRepository: Repository<HostReview>,
    @InjectRepository(RentAgreement)
    private readonly agreementRepository: Repository<RentAgreement>,
    private readonly configService: ConfigService,
  ) {}

  /** Review window in days, configurable via `REVIEW_WINDOW_DAYS`. */
  private getReviewWindowDays(): number {
    const configured = Number(
      this.configService.get('REVIEW_WINDOW_DAYS', DEFAULT_REVIEW_WINDOW_DAYS),
    );
    return Number.isFinite(configured) && configured > 0
      ? configured
      : DEFAULT_REVIEW_WINDOW_DAYS;
  }

  /**
   * Reject reviews for bookings that completed longer than the review
   * window ago. Agreements without any completion timestamp (legacy rows)
   * are not window-checked, since there is nothing to measure from.
   */
  private assertWithinReviewWindow(agreement: RentAgreement): void {
    const completedAt = agreement.endDate ?? agreement.updatedAt;
    if (!completedAt) {
      return;
    }
    const windowDays = this.getReviewWindowDays();
    const windowMs = windowDays * 24 * 60 * 60 * 1000;
    if (Date.now() - new Date(completedAt).getTime() > windowMs) {
      throw new BusinessRuleViolationError(
        `Review window of ${windowDays} days has closed for this booking`,
      );
    }
  }

  /**
   * Find the most recent completed (expired) agreement connecting the two
   * users — in either tenant/landlord direction — optionally scoped to a
   * property. This is what qualifies someone to post a review.
   */
  private async findQualifyingAgreement(
    reviewerId: string,
    revieweeId: string,
    propertyId?: string | null,
  ): Promise<RentAgreement | null> {
    const propertyFilter = propertyId ? { propertyId } : {};
    const agreements = await this.agreementRepository.find({
      where: [
        {
          userId: reviewerId,
          adminId: revieweeId,
          status: AgreementStatus.EXPIRED,
          ...propertyFilter,
        },
        {
          userId: revieweeId,
          adminId: reviewerId,
          status: AgreementStatus.EXPIRED,
          ...propertyFilter,
        },
      ],
      order: { updatedAt: 'DESC' },
      take: 1,
    });
    return agreements[0] ?? null;
  }

  async create(reviewData: Partial<Review>): Promise<Review> {
    if (containsProhibitedLanguage(reviewData.comment ?? '')) {
      throw new Error('Review contains prohibited language.');
    }
    if (!reviewData.reviewerId || !reviewData.revieweeId) {
      throw new ValidationError('reviewerId and revieweeId are required');
    }
    if (reviewData.reviewerId === reviewData.revieweeId) {
      throw new ValidationError('Users cannot review themselves');
    }

    const agreement = await this.findQualifyingAgreement(
      reviewData.reviewerId,
      reviewData.revieweeId,
      reviewData.propertyId,
    );
    if (!agreement) {
      throw new BusinessRuleViolationError(
        'A completed booking between the reviewer and reviewee is required before submitting a review',
      );
    }
    this.assertWithinReviewWindow(agreement);

    const review = this.reviewRepository.create(reviewData);
    return this.reviewRepository.save(review);
  }

  async getUserReviews(userId: string, page = 1, limit = 20) {
    PaginationUtils.validatePagination(page, limit);
    const [data, total] = await this.reviewRepository.findAndCount({
      where: [{ reviewerId: userId }, { revieweeId: userId }],
      skip: PaginationUtils.calculateOffset(page, limit),
      take: limit,
    });
    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async getPropertyReviews(propertyId: string, page = 1, limit = 20) {
    PaginationUtils.validatePagination(page, limit);
    const [data, total] = await this.reviewRepository.findAndCount({
      where: { propertyId },
      skip: PaginationUtils.calculateOffset(page, limit),
      take: limit,
    });
    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async getAverageRatingForUser(userId: string): Promise<number> {
    const { avg } = await this.reviewRepository
      .createQueryBuilder('review')
      .select('AVG(review.rating)', 'avg')
      .where('review.revieweeId = :userId', { userId })
      .getRawOne();
    return avg ? parseFloat(avg) : 0;
  }

  async getAverageRatingForProperty(propertyId: string): Promise<number> {
    const { avg } = await this.reviewRepository
      .createQueryBuilder('review')
      .select('AVG(review.rating)', 'avg')
      .where('review.propertyId = :propertyId', { propertyId })
      .getRawOne();
    return avg ? parseFloat(avg) : 0;
  }

  /** Compute average, count and 1-5 star distribution from review rows. */
  private buildRatingSummary(reviews: Review[]): RatingSummary {
    const distribution: RatingSummary['distribution'] = {
      '1': 0,
      '2': 0,
      '3': 0,
      '4': 0,
      '5': 0,
    };
    let sum = 0;
    for (const review of reviews) {
      const rating = Math.trunc(Number(review.rating));
      if (rating >= 1 && rating <= 5) {
        distribution[String(rating)] += 1;
        sum += rating;
      }
    }
    const total = reviews.length;
    return {
      average: total === 0 ? 0 : Math.round((sum / total) * 10) / 10,
      total,
      distribution,
    };
  }

  /** Aggregated rating summary for a property, used on listing/detail pages. */
  async getPropertyRatingSummary(propertyId: string): Promise<RatingSummary> {
    const reviews = await this.reviewRepository.find({ where: { propertyId } });
    return this.buildRatingSummary(reviews);
  }

  /** Aggregated rating summary for a landlord (or any reviewed user). */
  async getUserRatingSummary(userId: string): Promise<RatingSummary> {
    const reviews = await this.reviewRepository.find({
      where: { revieweeId: userId },
    });
    return this.buildRatingSummary(reviews);
  }

  async reportReview(reviewId: string): Promise<void> {
    await this.reviewRepository.update(reviewId, { reported: true });
  }

  async postGuestReview(
    dto: PostGuestReviewDto,
    hostId: string,
  ): Promise<GuestReview> {
    if (containsProhibitedLanguage(dto.comment ?? '')) {
      throw new ValidationError('Review contains prohibited language.');
    }

    const agreement = await this.agreementRepository.findOne({
      where: { id: dto.bookingId },
    });

    if (!agreement) {
      throw new AgreementNotFoundError(dto.bookingId);
    }

    if (agreement.status !== AgreementStatus.EXPIRED) {
      throw new BusinessRuleViolationError('Booking must be completed');
    }
    this.assertWithinReviewWindow(agreement);

    if (agreement.adminId !== hostId) {
      throw new AuthorizationError('Not authorized');
    }

    const existing = await this.guestReviewRepository.findOne({
      where: { bookingId: dto.bookingId, hostId },
    });

    if (existing) {
      throw new BusinessRuleViolationError('Review already posted');
    }

    const review = this.guestReviewRepository.create({
      bookingId: dto.bookingId,
      guestId: agreement.userId,
      hostId,
      cleanliness: dto.cleanliness,
      communication: dto.communication,
      respectForRules: dto.respectForRules,
      comment: dto.comment,
      wouldHostAgain: dto.wouldHostAgain,
    });

    return this.guestReviewRepository.save(review);
  }

  async postHostReview(
    dto: PostHostReviewDto,
    guestId: string,
  ): Promise<HostReview> {
    if (containsProhibitedLanguage(dto.comment ?? '')) {
      throw new ValidationError('Review contains prohibited language.');
    }

    const agreement = await this.agreementRepository.findOne({
      where: { id: dto.bookingId },
    });

    if (!agreement) {
      throw new AgreementNotFoundError(dto.bookingId);
    }

    if (agreement.status !== AgreementStatus.EXPIRED) {
      throw new BusinessRuleViolationError('Booking must be completed');
    }
    this.assertWithinReviewWindow(agreement);

    if (agreement.userId !== guestId) {
      throw new AuthorizationError('Not authorized');
    }

    const existing = await this.hostReviewRepository.findOne({
      where: { bookingId: dto.bookingId, guestId },
    });

    if (existing) {
      throw new BusinessRuleViolationError('Review already posted');
    }

    const review = this.hostReviewRepository.create({
      bookingId: dto.bookingId,
      guestId,
      hostId: agreement.adminId,
      accuracy: dto.accuracy,
      cleanliness: dto.cleanliness,
      checkIn: dto.checkIn,
      communication: dto.communication,
      location: dto.location,
      value: dto.value,
      comment: dto.comment,
    });

    return this.hostReviewRepository.save(review);
  }

  async getGuestReviews(userId: string, page = 1, limit = 20) {
    PaginationUtils.validatePagination(page, limit);
    const [data, total] = await this.guestReviewRepository.findAndCount({
      where: { guestId: userId },
      order: { createdAt: 'DESC' },
      skip: PaginationUtils.calculateOffset(page, limit),
      take: limit,
    });

    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async getHostReviews(userId: string, page = 1, limit = 20) {
    PaginationUtils.validatePagination(page, limit);
    const [data, total] = await this.hostReviewRepository.findAndCount({
      where: { hostId: userId },
      order: { createdAt: 'DESC' },
      skip: PaginationUtils.calculateOffset(page, limit),
      take: limit,
    });

    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async getReputation(userId: string) {
    const guestReviews = await this.guestReviewRepository.find({
      where: { hostId: userId },
    });

    const hostReviews = await this.hostReviewRepository.find({
      where: { guestId: userId },
    });

    const guestAvg =
      guestReviews.length > 0
        ? guestReviews.reduce(
            (sum, r) =>
              sum + r.cleanliness + r.communication + r.respectForRules,
            0,
          ) /
          (guestReviews.length * 3)
        : 0;

    const hostAvg =
      hostReviews.length > 0
        ? hostReviews.reduce(
            (sum, r) =>
              sum +
              r.accuracy +
              r.cleanliness +
              r.checkIn +
              r.communication +
              r.location +
              r.value,
            0,
          ) /
          (hostReviews.length * 6)
        : 0;

    return {
      asHost: {
        averageRating: Math.round(guestAvg * 10) / 10,
        reviewCount: guestReviews.length,
        wouldHostAgainPercentage:
          guestReviews.length === 0
            ? 0
            : (guestReviews.filter((r) => r.wouldHostAgain).length /
                guestReviews.length) *
              100,
      },
      asGuest: {
        averageRating: Math.round(hostAvg * 10) / 10,
        reviewCount: hostReviews.length,
      },
    };
  }

  async getMyReviews(userId: string, page = 1, limit = 20, filters: any = {}) {
    const query = this.reviewRepository
      .createQueryBuilder('review')
      .where('(review.reviewerId = :userId OR review.revieweeId = :userId)', {
        userId,
      });

    if (filters.rating) {
      query.andWhere('review.rating = :rating', { rating: filters.rating });
    }
    if (filters.status) {
      if (filters.status === 'FLAGGED') {
        query.andWhere('review.reported = :reported', { reported: true });
      } else if (filters.status === 'PUBLISHED') {
        query.andWhere('review.reported = :reported', { reported: false });
      }
    }
    if (filters.search) {
      query.andWhere('review.comment ILIKE :search', {
        search: `%${filters.search}%`,
      });
    }

    const [data, total] = await query
      .orderBy('review.createdAt', 'DESC')
      .skip(PaginationUtils.calculateOffset(page, limit))
      .take(limit)
      .getManyAndCount();

    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async updateReview(id: string, dto: UpdateReviewDto, userId: string) {
    const review = await this.reviewRepository.findOne({
      where: { id },
    });
    if (review) {
      if (review.reviewerId !== userId) {
        throw new AuthorizationError('Not authorized');
      }
      Object.assign(review, dto);
      return this.reviewRepository.save(review);
    }

    const guestReview = await this.guestReviewRepository.findOne({
      where: { id },
    });
    if (guestReview) {
      if (guestReview.hostId !== userId) {
        throw new AuthorizationError('Not authorized');
      }
      Object.assign(guestReview, dto);
      return this.guestReviewRepository.save(guestReview);
    }

    const hostReview = await this.hostReviewRepository.findOne({
      where: { id },
    });
    if (hostReview) {
      if (hostReview.guestId !== userId) {
        throw new AuthorizationError('Not authorized');
      }
      Object.assign(hostReview, dto);
      return this.hostReviewRepository.save(hostReview);
    }

    throw new ReviewNotFoundError(id);
  }

  async deleteReview(id: string, userId: string) {
    const review = await this.reviewRepository.findOne({
      where: { id },
    });
    if (review) {
      if (review.reviewerId !== userId) {
        throw new AuthorizationError('Not authorized');
      }
      await this.reviewRepository.softDelete({ id });
      return { deleted: true };
    }

    const guestReview = await this.guestReviewRepository.findOne({
      where: { id },
    });
    if (guestReview) {
      if (guestReview.hostId !== userId) {
        throw new AuthorizationError('Not authorized');
      }
      await this.guestReviewRepository.softDelete({ id });
      return { deleted: true };
    }

    const hostReview = await this.hostReviewRepository.findOne({
      where: { id },
    });
    if (hostReview) {
      if (hostReview.guestId !== userId) {
        throw new AuthorizationError('Not authorized');
      }
      await this.hostReviewRepository.softDelete({ id });
      return { deleted: true };
    }

    throw new ReviewNotFoundError(id);
  }

  /**
   * Create or edit the reviewee's public response to a review. Only the
   * reviewed party (revieweeId) may respond, so edits are implicitly limited
   * to the original responder.
   */
  async respondToReview(
    id: string,
    dto: RespondReviewDto,
    userId: string,
  ): Promise<Review> {
    if (containsProhibitedLanguage(dto.response)) {
      throw new ValidationError('Response contains prohibited language.');
    }
    const review = await this.reviewRepository.findOne({ where: { id } });
    if (!review) {
      throw new ReviewNotFoundError(id);
    }
    if (!userId || review.revieweeId !== userId) {
      throw new AuthorizationError(
        'Only the reviewed party can respond to this review',
      );
    }
    review.response = dto.response.trim();
    review.respondedAt = new Date();
    return this.reviewRepository.save(review);
  }
}
