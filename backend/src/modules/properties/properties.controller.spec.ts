import { Test, TestingModule } from '@nestjs/testing';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';
import { PropertyImportService } from './property-import.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { QueryPropertyDto } from './dto/query-property.dto';
import {
  Property,
  PropertyType,
  ListingStatus,
  PropertyRentalMode,
  CancellationPolicy,
} from './entities/property.entity';
import { User, UserRole, AuthMethod } from '../users/entities/user.entity';
import { KycStatus } from '../kyc/kyc-status.enum';
import { ReviewsService } from '../reviews/reviews.service';
import { PropertyNotFoundError } from '../../common/errors/domain-errors';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

describe('PropertiesController', () => {
  let controller: PropertiesController;

  const mockUser: User = {
    id: 'user-id',
    email: 'landlord@example.com',
    password: 'hashedPassword',
    firstName: 'Test',
    lastName: 'Landlord',
    phoneNumber: null,
    avatarUrl: null,
    role: UserRole.ADMIN,
    emailVerified: true,
    verificationToken: null,
    verificationTokenExpires: null,
    resetToken: null,
    resetTokenExpires: null,
    failedLoginAttempts: 0,
    accountLockedUntil: null,
    lastLoginAt: new Date(),
    isActive: true,
    walletAddress: null,
    authMethod: AuthMethod.PASSWORD,
    refreshToken: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    emailCollectedAt: null,
    kycStatus: KycStatus.PENDING,
    loginCount: 0,
    preferredLanguage: 'en',
    timezone: 'UTC',
    twoFactorEnabled: false,
    emailNotifications: true,
    smsNotifications: false,
    marketingOptIn: false,
  };

  const mockProperty: Property = {
    id: 'property-id',
    title: 'Test Property',
    description: 'A test property',
    type: PropertyType.APARTMENT,
    status: ListingStatus.PUBLISHED,
    latitude: 40.7128,
    longitude: -74.006,
    address: '123 Test St',
    city: 'New York',
    state: 'NY',
    postalCode: '10001',
    country: 'USA',
    price: 2500,
    currency: 'USD',
    bedrooms: 2,
    bathrooms: 1,
    area: 85,
    floor: 3,
    isFurnished: true,
    hasParking: true,
    petsAllowed: false,
    metadata: {},
    ownerId: 'user-id',
    owner: mockUser,
    images: [],
    amenities: [],
    rentalUnits: [],
    viewCount: 0,
    favoriteCount: 0,
    lastViewedAt: null,
    verificationStatus: null,
    virtualTourUrl: null,
    videoUrl: null,
    floorPlanUrl: null,
    energyRating: null,
    petPolicy: null,
    parkingSpaces: null,
    rentalMode: PropertyRentalMode.LONG_TERM,
    minStayDays: 1,
    maxStayDays: null,
    nightlyRate: null,
    weeklyDiscount: 0,
    monthlyDiscount: 0,
    cleaningFee: 0,
    extraGuestFee: 0,
    maxGuests: 4,
    instantBooking: false,
    requireGuestVerification: true,
    minimumGuestRating: 0,
    cancellationPolicy: CancellationPolicy.MODERATE,
    checkInTime: '15:00',
    checkOutTime: '11:00',
    checkInMethod: 'lockbox',
    sublettingAllowed: false,
    sublettingApprovalRequired: true,
    sublettingMaxDaysPerYear: 90,
    sublettingTenantShare: 60,
    sublettingLandlordShare: 30,
    smokingAllowed: false,
    partiesAllowed: false,
    childrenAllowed: true,
    aiPricingSuggestion: null,
    aiOptimalMode: null,
    aiOccupancyPrediction: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  const mockPaginatedResponse = {
    data: [mockProperty],
    total: 1,
    page: 1,
    limit: 10,
  };

  const mockPropertiesService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    findOnePublic: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    bulkUpdate: jest.fn(),
    bulkRemove: jest.fn(),
    publish: jest.fn(),
    archive: jest.fn(),
    markAsRented: jest.fn(),
    recordView: jest.fn(),
    recordFavorite: jest.fn(),
  };

  const mockReviewsService = {
    getPropertyReviews: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PropertiesController],
      providers: [
        {
          provide: PropertiesService,
          useValue: mockPropertiesService,
        },
        {
          provide: PropertyImportService,
          useValue: { bulkCreate: jest.fn() },
        },
        {
          provide: ReviewsService,
          useValue: mockReviewsService,
        },
      ],
    }).compile();

    controller = module.get<PropertiesController>(PropertiesController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a new property', async () => {
      const createDto: CreatePropertyDto = {
        title: 'New Property',
        price: 2000,
        type: PropertyType.APARTMENT,
      };

      mockPropertiesService.create.mockResolvedValue(mockProperty);

      const result = await controller.create(createDto, mockUser);

      expect(result).toEqual(mockProperty);
      expect(mockPropertiesService.create).toHaveBeenCalledWith(
        createDto,
        mockUser.id,
        mockUser,
      );
    });
  });

  describe('findAll', () => {
    it('should return paginated properties', async () => {
      const query: QueryPropertyDto = { page: 1, limit: 10 };

      mockPropertiesService.findAll.mockResolvedValue(mockPaginatedResponse);

      const result = await controller.findAll(query);

      expect(result).toEqual(mockPaginatedResponse);
      expect(mockPropertiesService.findAll).toHaveBeenCalledWith({
        ...query,
        status: ListingStatus.PUBLISHED,
      });
    });

    it('should default to published status for public access', async () => {
      const query: QueryPropertyDto = {};

      mockPropertiesService.findAll.mockResolvedValue(mockPaginatedResponse);

      await controller.findAll(query);

      expect(mockPropertiesService.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ status: ListingStatus.PUBLISHED }),
      );
    });
  });

  describe('findMyProperties', () => {
    it('should return user properties', async () => {
      const query: QueryPropertyDto = { page: 1, limit: 10 };

      mockPropertiesService.findAll.mockResolvedValue(mockPaginatedResponse);

      const result = await controller.findMyProperties(query, mockUser);

      expect(result).toEqual(mockPaginatedResponse);
      expect(mockPropertiesService.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ ownerId: mockUser.id }),
      );
    });
  });

  describe('findOne', () => {
    it('should return a property by id', async () => {
      mockPropertiesService.findOnePublic.mockResolvedValue(mockProperty);

      const result = await controller.findOne('property-id');

      expect(result).toEqual(mockProperty);
      expect(mockPropertiesService.findOnePublic).toHaveBeenCalledWith(
        'property-id',
      );
    });
  });

  describe('getPropertyReviews', () => {
    const mockReview = {
      id: 'review-id',
      propertyId: 'property-id',
      rating: 5,
      comment: 'Great place to stay',
    };

    it('returns paginated reviews for a published property', async () => {
      mockPropertiesService.findOnePublic.mockResolvedValue(mockProperty);
      const paginatedReviews = {
        data: [mockReview],
        total: 1,
        page: 1,
        limit: 20,
      };
      mockReviewsService.getPropertyReviews.mockResolvedValue(paginatedReviews);

      const query: PaginationQueryDto = { page: 1, limit: 20 };
      const result = await controller.getPropertyReviews('property-id', query);

      expect(result).toEqual(paginatedReviews);
      expect(mockPropertiesService.findOnePublic).toHaveBeenCalledWith(
        'property-id',
      );
      expect(mockReviewsService.getPropertyReviews).toHaveBeenCalledWith(
        'property-id',
        1,
        20,
      );
    });

    it('returns an empty page when the property has no reviews', async () => {
      mockPropertiesService.findOnePublic.mockResolvedValue(mockProperty);
      mockReviewsService.getPropertyReviews.mockResolvedValue({
        data: [],
        total: 0,
        page: 1,
        limit: 20,
      });

      const result = await controller.getPropertyReviews('property-id', {});

      expect(result.data).toEqual([]);
      expect(result.total).toBe(0);
    });

    it('propagates PropertyNotFoundError without querying reviews for a nonexistent property', async () => {
      mockPropertiesService.findOnePublic.mockRejectedValue(
        new PropertyNotFoundError('missing-id'),
      );

      await expect(
        controller.getPropertyReviews('missing-id', {}),
      ).rejects.toThrow(PropertyNotFoundError);
      expect(mockReviewsService.getPropertyReviews).not.toHaveBeenCalled();
    });

    it('passes page and limit through to the reviews service unchanged', async () => {
      mockPropertiesService.findOnePublic.mockResolvedValue(mockProperty);
      mockReviewsService.getPropertyReviews.mockResolvedValue({
        data: [],
        total: 0,
        page: 3,
        limit: 5,
      });

      await controller.getPropertyReviews('property-id', {
        page: 3,
        limit: 5,
      });

      expect(mockReviewsService.getPropertyReviews).toHaveBeenCalledWith(
        'property-id',
        3,
        5,
      );
    });
  });

  describe('recordView', () => {
    it('should record a view', async () => {
      const payload = {
        viewCount: 2,
        lastViewedAt: new Date(),
      };
      mockPropertiesService.recordView.mockResolvedValue(payload);

      const result = await controller.recordView('property-id');

      expect(result).toEqual(payload);
      expect(mockPropertiesService.recordView).toHaveBeenCalledWith(
        'property-id',
      );
    });
  });

  describe('recordFavorite', () => {
    it('should record a favorite', async () => {
      mockPropertiesService.recordFavorite.mockResolvedValue({
        favoriteCount: 4,
      });

      const result = await controller.recordFavorite('property-id');

      expect(result).toEqual({ favoriteCount: 4 });
      expect(mockPropertiesService.recordFavorite).toHaveBeenCalledWith(
        'property-id',
      );
    });
  });

  describe('update', () => {
    it('should update a property', async () => {
      const updateDto: UpdatePropertyDto = { title: 'Updated Title' };
      const updatedProperty = { ...mockProperty, title: 'Updated Title' };

      mockPropertiesService.update.mockResolvedValue(updatedProperty);

      const result = await controller.update(
        'property-id',
        updateDto,
        mockUser,
      );

      expect(result.title).toBe('Updated Title');
      expect(mockPropertiesService.update).toHaveBeenCalledWith(
        'property-id',
        updateDto,
        mockUser,
      );
    });
  });

  describe('remove', () => {
    it('should delete a property', async () => {
      mockPropertiesService.remove.mockResolvedValue(undefined);

      await controller.remove('property-id', mockUser);

      expect(mockPropertiesService.remove).toHaveBeenCalledWith(
        'property-id',
        mockUser,
      );
    });
  });

  describe('bulkUpdate', () => {
    it('delegates to PropertiesService.bulkUpdate and returns per-item results', async () => {
      const items = [{ id: 'property-id', data: { title: 'New title' } }];
      const expected = {
        succeeded: [{ ...mockProperty, title: 'New title' }],
        failed: [],
      };
      mockPropertiesService.bulkUpdate.mockResolvedValue(expected);

      const result = await controller.bulkUpdate({ items }, mockUser);

      expect(mockPropertiesService.bulkUpdate).toHaveBeenCalledWith(
        items,
        mockUser,
      );
      expect(result).toEqual(expected);
    });
  });

  describe('bulkRemove', () => {
    it('delegates to PropertiesService.bulkRemove and returns per-item results', async () => {
      const ids = ['property-id'];
      const expected = { succeeded: ids, failed: [] };
      mockPropertiesService.bulkRemove.mockResolvedValue(expected);

      const result = await controller.bulkRemove({ ids }, mockUser);

      expect(mockPropertiesService.bulkRemove).toHaveBeenCalledWith(
        ids,
        mockUser,
      );
      expect(result).toEqual(expected);
    });
  });

  describe('publish', () => {
    it('should publish a property', async () => {
      const publishedProperty = {
        ...mockProperty,
        status: ListingStatus.PUBLISHED,
      };

      mockPropertiesService.publish.mockResolvedValue(publishedProperty);

      const result = await controller.publish('property-id', mockUser);

      expect(result.status).toBe(ListingStatus.PUBLISHED);
      expect(mockPropertiesService.publish).toHaveBeenCalledWith(
        'property-id',
        mockUser,
      );
    });
  });

  describe('archive', () => {
    it('should archive a property', async () => {
      const archivedProperty = {
        ...mockProperty,
        status: ListingStatus.ARCHIVED,
      };

      mockPropertiesService.archive.mockResolvedValue(archivedProperty);

      const result = await controller.archive('property-id', mockUser);

      expect(result.status).toBe(ListingStatus.ARCHIVED);
      expect(mockPropertiesService.archive).toHaveBeenCalledWith(
        'property-id',
        mockUser,
      );
    });
  });

  describe('markAsRented', () => {
    it('should mark a property as rented', async () => {
      const rentedProperty = { ...mockProperty, status: ListingStatus.RENTED };

      mockPropertiesService.markAsRented.mockResolvedValue(rentedProperty);

      const result = await controller.markAsRented('property-id', mockUser);

      expect(result.status).toBe(ListingStatus.RENTED);
      expect(mockPropertiesService.markAsRented).toHaveBeenCalledWith(
        'property-id',
        mockUser,
      );
    });
  });
});
