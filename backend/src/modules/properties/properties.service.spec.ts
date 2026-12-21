import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  PropertyNotFoundError,
  AuthorizationError,
  BusinessRuleViolationError,
} from '../../common/errors/domain-errors';
import { CacheService } from '../../common/cache/cache.service';
import { PropertiesService } from './properties.service';
import {
  Property,
  PropertyType,
  ListingStatus,
  PropertyRentalMode,
  CancellationPolicy,
} from './entities/property.entity';
import { PropertyImage } from './entities/property-image.entity';
import { PropertyAmenity } from './entities/property-amenity.entity';
import { RentalUnit } from './entities/rental-unit.entity';
import { PropertyListingDraft } from './entities/property-listing-draft.entity';
import { User, UserRole, AuthMethod } from '../users/entities/user.entity';
import { KycStatus } from '../kyc/kyc-status.enum';
import { FraudHooksService } from '../fraud/fraud-hooks.service';
import { SavedSearchService } from '../search/saved-search.service';

describe('PropertiesService', () => {
  let service: PropertiesService;

  const mockOwner: User = {
    id: 'owner-id',
    email: 'owner@example.com',
    password: 'hashedPassword',
    firstName: 'Property',
    lastName: 'Owner',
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
    deletedAt: null,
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

  const mockAdmin: User = {
    ...mockOwner,
    id: 'admin-id',
    email: 'admin@example.com',
    role: UserRole.ADMIN,
  };

  const mockOtherUser: User = {
    ...mockOwner,
    id: 'other-user-id',
    email: 'other@example.com',
    role: UserRole.USER,
  };

  const mockProperty: Property = {
    id: 'property-id',
    title: 'Test Property',
    description: 'A test property description',
    type: PropertyType.APARTMENT,
    status: ListingStatus.DRAFT,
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
    ownerId: 'owner-id',
    owner: mockOwner,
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

  const mockPropertyRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
    softRemove: jest.fn(),
    increment: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockImageRepository = {
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };

  const mockAmenityRepository = {
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };

  const mockRentalUnitRepository = {
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };

  const mockCacheService = {
    get: jest.fn(),
    set: jest.fn(),
    getOrSet: jest.fn(async (_key: string, factory: () => Promise<unknown>) =>
      factory(),
    ),
    invalidatePropertyDomainCaches: jest.fn().mockResolvedValue(undefined),
  };

  const mockPropertyListingDraftRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
  };

  const mockFraudHooksService = {
    onListingPublished: jest.fn().mockResolvedValue(undefined),
    checkListingBeforePublishing: jest.fn().mockResolvedValue(undefined),
  };

  const mockSavedSearchService = {
    notifyMatchingSearches: jest.fn().mockResolvedValue(0),
  };

  beforeEach(async () => {
    mockCacheService.getOrSet.mockImplementation(
      async (_key: string, factory: () => Promise<unknown>) => factory(),
    );
    mockCacheService.invalidatePropertyDomainCaches.mockResolvedValue(
      undefined,
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PropertiesService,
        {
          provide: getRepositoryToken(Property),
          useValue: mockPropertyRepository,
        },
        {
          provide: getRepositoryToken(PropertyImage),
          useValue: mockImageRepository,
        },
        {
          provide: getRepositoryToken(PropertyAmenity),
          useValue: mockAmenityRepository,
        },
        {
          provide: getRepositoryToken(RentalUnit),
          useValue: mockRentalUnitRepository,
        },
        {
          provide: getRepositoryToken(PropertyListingDraft),
          useValue: mockPropertyListingDraftRepository,
        },
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
        {
          provide: FraudHooksService,
          useValue: mockFraudHooksService,
        },
        {
          provide: SavedSearchService,
          useValue: mockSavedSearchService,
        },
      ],
    }).compile();

    service = module.get<PropertiesService>(PropertiesService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a property successfully', async () => {
      const createDto = {
        title: 'New Property',
        price: 2000,
        type: PropertyType.APARTMENT,
      };

      mockPropertyRepository.create.mockReturnValue({
        ...createDto,
        ownerId: mockOwner.id,
        status: ListingStatus.DRAFT,
      });
      mockPropertyRepository.save.mockResolvedValue({
        id: 'new-property-id',
        ...createDto,
        ownerId: mockOwner.id,
        status: ListingStatus.DRAFT,
      });
      mockPropertyRepository.findOne.mockResolvedValue({
        id: 'new-property-id',
        ...createDto,
        ownerId: mockOwner.id,
        status: ListingStatus.DRAFT,
        images: [],
        amenities: [],
        rentalUnits: [],
      });

      const result = await service.create(createDto, mockOwner.id, mockOwner);

      expect(result.title).toBe('New Property');
      expect(result.status).toBe(ListingStatus.DRAFT);
      expect(mockPropertyRepository.create).toHaveBeenCalled();
      expect(mockPropertyRepository.save).toHaveBeenCalled();
    });

    it('should create a property with images', async () => {
      const createDto = {
        title: 'New Property',
        price: 2000,
        images: [{ url: 'https://example.com/img.jpg', isPrimary: true }],
      };

      mockPropertyRepository.create.mockReturnValue({
        title: createDto.title,
        price: createDto.price,
        ownerId: mockOwner.id,
        status: ListingStatus.DRAFT,
      });
      mockPropertyRepository.save.mockResolvedValue({
        id: 'new-property-id',
        title: createDto.title,
        price: createDto.price,
        ownerId: mockOwner.id,
        status: ListingStatus.DRAFT,
      });
      mockImageRepository.create.mockReturnValue({
        url: 'https://example.com/img.jpg',
        isPrimary: true,
        propertyId: 'new-property-id',
      });
      mockImageRepository.save.mockResolvedValue([]);
      mockPropertyRepository.findOne.mockResolvedValue({
        id: 'new-property-id',
        ...createDto,
        images: [{ url: 'https://example.com/img.jpg', isPrimary: true }],
      });

      await service.create(createDto, mockOwner.id, mockOwner);

      expect(mockImageRepository.create).toHaveBeenCalled();
      expect(mockImageRepository.save).toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('should return a property by id', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);

      const result = await service.findOne('property-id');

      expect(result).toEqual(mockProperty);
      expect(mockPropertyRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'property-id' },
        relations: ['images', 'amenities', 'rentalUnits', 'owner'],
      });
    });

    it('should pass the requested id through to the repository for different identifiers', async () => {
      const uuid = '123e4567-e89b-12d3-a456-426614174000';
      mockPropertyRepository.findOne.mockResolvedValue({
        ...mockProperty,
        id: uuid,
      });

      await service.findOne(uuid);

      expect(mockPropertyRepository.findOne).toHaveBeenCalledWith({
        where: { id: uuid },
        relations: ['images', 'amenities', 'rentalUnits', 'owner'],
      });
    });

    it('should throw NotFoundException if property not found', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne('non-existent-id')).rejects.toThrow(
        PropertyNotFoundError,
      );
    });

    it('should include the id in NotFoundException message when not found', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne('missing-uuid')).rejects.toThrow(
        'Property with ID missing-uuid not found',
      );
    });

    it('should treat empty string id as not found when repository returns null', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne('')).rejects.toThrow(PropertyNotFoundError);
      expect(mockPropertyRepository.findOne).toHaveBeenCalledWith({
        where: { id: '' },
        relations: ['images', 'amenities', 'rentalUnits', 'owner'],
      });
    });

    it('should propagate repository errors', async () => {
      mockPropertyRepository.findOne.mockRejectedValue(
        new Error('database unavailable'),
      );

      await expect(service.findOne('property-id')).rejects.toThrow(
        'database unavailable',
      );
    });
  });

  describe('findOnePublic', () => {
    it('should return a published property', async () => {
      const publishedProperty = {
        ...mockProperty,
        status: ListingStatus.PUBLISHED,
      };
      mockPropertyRepository.findOne.mockResolvedValue(publishedProperty);

      const result = await service.findOnePublic('property-id');

      expect(result.status).toBe(ListingStatus.PUBLISHED);
    });

    it('should throw NotFoundException for non-published property', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);

      await expect(service.findOnePublic('property-id')).rejects.toThrow(
        PropertyNotFoundError,
      );
    });

    it('should throw NotFoundException with the same message as findOne when property does not exist', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(null);

      await expect(service.findOnePublic('unknown-id')).rejects.toThrow(
        'Property with ID unknown-id not found',
      );
    });

    it('should not expose draft listings publicly (same 404 message as missing)', async () => {
      mockPropertyRepository.findOne.mockResolvedValue({
        ...mockProperty,
        status: ListingStatus.DRAFT,
      });

      await expect(service.findOnePublic('property-id')).rejects.toThrow(
        'Property with ID property-id not found',
      );
    });

    it('should not expose archived listings publicly', async () => {
      mockPropertyRepository.findOne.mockResolvedValue({
        ...mockProperty,
        status: ListingStatus.ARCHIVED,
      });

      await expect(service.findOnePublic('property-id')).rejects.toThrow(
        'Property with ID property-id not found',
      );
    });

    it('should not expose rented listings publicly', async () => {
      mockPropertyRepository.findOne.mockResolvedValue({
        ...mockProperty,
        status: ListingStatus.RENTED,
      });

      await expect(service.findOnePublic('property-id')).rejects.toThrow(
        'Property with ID property-id not found',
      );
    });

    it('should propagate errors from findOne when the repository fails', async () => {
      mockPropertyRepository.findOne.mockRejectedValue(
        new Error('query timeout'),
      );

      await expect(service.findOnePublic('property-id')).rejects.toThrow(
        'query timeout',
      );
    });
  });

  describe('recordView', () => {
    it('should increment view count and set last viewed time for published property', async () => {
      const published = {
        ...mockProperty,
        status: ListingStatus.PUBLISHED,
      };
      const lastViewedAt = new Date('2026-01-01T12:00:00.000Z');
      mockPropertyRepository.findOne
        .mockResolvedValueOnce(published)
        .mockResolvedValueOnce({
          id: 'property-id',
          viewCount: 3,
          lastViewedAt,
        });
      mockPropertyRepository.increment.mockResolvedValue(undefined);
      mockPropertyRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.recordView('property-id');

      expect(mockPropertyRepository.increment).toHaveBeenCalledWith(
        { id: 'property-id' },
        'viewCount',
        1,
      );
      expect(result.viewCount).toBe(3);
      expect(result.lastViewedAt).toEqual(lastViewedAt);
    });

    it('should reject views for non-published listings', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);

      await expect(service.recordView('property-id')).rejects.toThrow(
        PropertyNotFoundError,
      );
      expect(mockPropertyRepository.increment).not.toHaveBeenCalled();
    });
  });

  describe('recordFavorite', () => {
    it('should increment favorite count for published property', async () => {
      const published = {
        ...mockProperty,
        status: ListingStatus.PUBLISHED,
      };
      mockPropertyRepository.findOne
        .mockResolvedValueOnce(published)
        .mockResolvedValueOnce({
          id: 'property-id',
          favoriteCount: 5,
        });
      mockPropertyRepository.increment.mockResolvedValue(undefined);

      const result = await service.recordFavorite('property-id');

      expect(mockPropertyRepository.increment).toHaveBeenCalledWith(
        { id: 'property-id' },
        'favoriteCount',
        1,
      );
      expect(result.favoriteCount).toBe(5);
    });
  });

  describe('update', () => {
    it('should update a property by owner', async () => {
      const updateDto = { title: 'Updated Title' };
      const updatedProperty = { ...mockProperty, ...updateDto };

      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);
      mockPropertyRepository.save.mockResolvedValue(updatedProperty);

      await service.update('property-id', updateDto, mockOwner);

      expect(mockPropertyRepository.save).toHaveBeenCalled();
    });

    it('should update a property by admin', async () => {
      const updateDto = { title: 'Updated by Admin' };

      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);
      mockPropertyRepository.save.mockResolvedValue({
        ...mockProperty,
        ...updateDto,
      });

      await expect(
        service.update('property-id', updateDto, mockAdmin),
      ).resolves.not.toThrow();
    });

    it('should throw ForbiddenException for non-owner', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);

      await expect(
        service.update('property-id', { title: 'Hack' }, mockOtherUser),
      ).rejects.toThrow(AuthorizationError);
    });

    it('should strip verificationStatus for non-admin owners', async () => {
      const ownerUser = { ...mockOwner, role: UserRole.USER };
      const draft = { ...mockProperty, verificationStatus: null };
      mockPropertyRepository.findOne.mockResolvedValue(draft);
      mockPropertyRepository.save.mockImplementation((p) => Promise.resolve(p));

      await service.update(
        'property-id',
        { verificationStatus: 'verified', title: 'T' },
        ownerUser,
      );

      expect(mockPropertyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          verificationStatus: null,
          title: 'T',
        }),
      );
    });

    it('should allow admin to set verificationStatus', async () => {
      const draft = { ...mockProperty, verificationStatus: null };
      mockPropertyRepository.findOne.mockResolvedValue(draft);
      mockPropertyRepository.save.mockImplementation((p) => Promise.resolve(p));

      await service.update(
        'property-id',
        { verificationStatus: 'verified' },
        mockAdmin,
      );

      expect(mockPropertyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ verificationStatus: 'verified' }),
      );
    });
  });

  describe('remove', () => {
    it('should archive a property by owner', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);
      mockPropertyRepository.softRemove.mockResolvedValue(mockProperty);

      await service.remove('property-id', mockOwner);

      expect(mockPropertyRepository.softRemove).toHaveBeenCalledWith(
        expect.objectContaining({ status: ListingStatus.ARCHIVED }),
      );
    });

    it('should throw ForbiddenException for non-owner', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);

      await expect(
        service.remove('property-id', mockOtherUser),
      ).rejects.toThrow(AuthorizationError);
    });
  });

  describe('bulkUpdate', () => {
    it('updates every item through the same ownership-checked update()', async () => {
      const updateSpy = jest
        .spyOn(service, 'update')
        .mockResolvedValue(mockProperty);

      const result = await service.bulkUpdate(
        [
          { id: 'property-1', data: { title: 'New title 1' } },
          { id: 'property-2', data: { title: 'New title 2' } },
        ],
        mockOwner,
      );

      expect(updateSpy).toHaveBeenCalledTimes(2);
      expect(updateSpy).toHaveBeenNthCalledWith(
        1,
        'property-1',
        { title: 'New title 1' },
        mockOwner,
      );
      expect(result.succeeded).toEqual([mockProperty, mockProperty]);
      expect(result.failed).toEqual([]);
    });

    it('collects per-item failures without aborting the rest of the batch', async () => {
      jest
        .spyOn(service, 'update')
        .mockResolvedValueOnce(mockProperty)
        .mockRejectedValueOnce(new AuthorizationError('not allowed'))
        .mockResolvedValueOnce(mockProperty);

      const result = await service.bulkUpdate(
        [
          { id: 'property-1', data: {} },
          { id: 'property-2', data: {} },
          { id: 'property-3', data: {} },
        ],
        mockOwner,
      );

      expect(result.succeeded).toHaveLength(2);
      expect(result.failed).toEqual([
        { id: 'property-2', error: 'not allowed' },
      ]);
    });
  });

  describe('bulkRemove', () => {
    it('removes every id through the same ownership-checked remove()', async () => {
      const removeSpy = jest.spyOn(service, 'remove').mockResolvedValue();

      const result = await service.bulkRemove(
        ['property-1', 'property-2'],
        mockOwner,
      );

      expect(removeSpy).toHaveBeenCalledTimes(2);
      expect(result.succeeded).toEqual(['property-1', 'property-2']);
      expect(result.failed).toEqual([]);
    });

    it('collects per-item failures without aborting the rest of the batch', async () => {
      jest
        .spyOn(service, 'remove')
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new PropertyNotFoundError('property-2'));

      const result = await service.bulkRemove(
        ['property-1', 'property-2'],
        mockOwner,
      );

      expect(result.succeeded).toEqual(['property-1']);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].id).toBe('property-2');
    });
  });

  describe('publish', () => {
    it('should publish a draft property', async () => {
      const draftProperty = { ...mockProperty, status: ListingStatus.DRAFT };
      const publishedProperty = {
        ...draftProperty,
        status: ListingStatus.PUBLISHED,
      };

      mockPropertyRepository.findOne.mockResolvedValue(draftProperty);
      mockPropertyRepository.save.mockResolvedValue(publishedProperty);

      const result = await service.publish('property-id', mockOwner);

      expect(result.status).toBe(ListingStatus.PUBLISHED);
      expect(mockFraudHooksService.onListingPublished).toHaveBeenCalledWith(
        'property-id',
      );
      expect(
        mockSavedSearchService.notifyMatchingSearches,
      ).toHaveBeenCalledWith(publishedProperty);
    });

    it('should throw BadRequestException if already published', async () => {
      const publishedProperty = {
        ...mockProperty,
        status: ListingStatus.PUBLISHED,
      };
      mockPropertyRepository.findOne.mockResolvedValue(publishedProperty);

      await expect(service.publish('property-id', mockOwner)).rejects.toThrow(
        BusinessRuleViolationError,
      );
    });

    it('should throw BadRequestException if archived', async () => {
      const archivedProperty = {
        ...mockProperty,
        status: ListingStatus.ARCHIVED,
      };
      mockPropertyRepository.findOne.mockResolvedValue(archivedProperty);

      await expect(service.publish('property-id', mockOwner)).rejects.toThrow(
        BusinessRuleViolationError,
      );
    });

    it('should throw BadRequestException if missing title or price', async () => {
      const incompleteProperty = {
        ...mockProperty,
        title: '',
        price: 0,
        status: ListingStatus.DRAFT,
      };
      mockPropertyRepository.findOne.mockResolvedValue(incompleteProperty);

      await expect(service.publish('property-id', mockOwner)).rejects.toThrow(
        BusinessRuleViolationError,
      );
    });
  });

  describe('archive', () => {
    it('should archive a property', async () => {
      const archivedProperty = {
        ...mockProperty,
        status: ListingStatus.ARCHIVED,
      };

      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);
      mockPropertyRepository.save.mockResolvedValue(archivedProperty);

      const result = await service.archive('property-id', mockOwner);

      expect(result.status).toBe(ListingStatus.ARCHIVED);
    });

    it('should throw ForbiddenException for non-owner', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);

      await expect(
        service.archive('property-id', mockOtherUser),
      ).rejects.toThrow(AuthorizationError);
    });
  });

  describe('markAsRented', () => {
    it('should mark a property as rented', async () => {
      const rentedProperty = { ...mockProperty, status: ListingStatus.RENTED };

      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);
      mockPropertyRepository.save.mockResolvedValue(rentedProperty);

      const result = await service.markAsRented('property-id', mockOwner);

      expect(result.status).toBe(ListingStatus.RENTED);
    });
  });

  describe('findAll', () => {
    it('should return paginated properties', async () => {
      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoin: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[mockProperty], 1]),
      };

      mockPropertyRepository.createQueryBuilder.mockReturnValue(
        mockQueryBuilder,
      );

      const result = await service.findAll({ page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
    });

    it('should apply filters correctly', async () => {
      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoin: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };

      mockPropertyRepository.createQueryBuilder.mockReturnValue(
        mockQueryBuilder,
      );

      await service.findAll({
        type: PropertyType.APARTMENT,
        minPrice: 1000,
        maxPrice: 3000,
        city: 'New York',
      });

      // Note: After refactoring to use PropertyQueryBuilder,
      // the query building logic is now in a separate class
      // but the interface and behavior remain the same
      expect(mockQueryBuilder.andWhere).toHaveBeenCalled();
    });

    it('should cache public listings', async () => {
      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoin: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[mockProperty], 1]),
      };

      mockPropertyRepository.createQueryBuilder.mockReturnValue(
        mockQueryBuilder,
      );

      const query = {
        page: 1,
        limit: 10,
        status: ListingStatus.PUBLISHED,
      };
      await service.findAll(query);

      expect(mockCacheService.getOrSet).toHaveBeenCalled();
    });

    it('should return cached data if available', async () => {
      const cachedData = {
        data: [mockProperty],
        meta: { total: 1, page: 1, limit: 10 },
      };
      mockCacheService.getOrSet.mockResolvedValueOnce(cachedData);

      const result = await service.findAll({
        status: ListingStatus.PUBLISHED,
      });

      expect(result).toEqual(cachedData);
      expect(mockPropertyRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('should invalidate cache on update', async () => {
      mockPropertyRepository.findOne.mockResolvedValue(mockProperty);
      mockPropertyRepository.save.mockResolvedValue(mockProperty);

      await service.update('property-id', { title: 'Updated' }, mockOwner);

      expect(
        mockCacheService.invalidatePropertyDomainCaches,
      ).toHaveBeenCalledWith('property-id');
    });
  });

  describe('wizard draft', () => {
    it('starts a wizard draft', async () => {
      mockPropertyListingDraftRepository.create.mockReturnValue({
        id: 'draft-1',
        landlordId: mockOwner.id,
        data: {},
        currentStep: 1,
        completedSteps: [],
      });
      mockPropertyListingDraftRepository.save.mockResolvedValue({
        id: 'draft-1',
        landlordId: mockOwner.id,
        data: {},
        currentStep: 1,
        completedSteps: [],
      });

      const result = await service.startWizard(mockOwner.id, {});
      expect(result.id).toBe('draft-1');
      expect(mockPropertyListingDraftRepository.save).toHaveBeenCalled();
    });

    it('updates a wizard step', async () => {
      mockPropertyListingDraftRepository.findOne.mockResolvedValue({
        id: 'draft-1',
        landlordId: mockOwner.id,
        data: { basicInfo: {} },
        currentStep: 1,
        completedSteps: [1],
      });
      mockPropertyListingDraftRepository.save.mockResolvedValue({
        id: 'draft-1',
        landlordId: mockOwner.id,
        data: { pricing: { monthlyRent: 1200 } },
        currentStep: 2,
        completedSteps: [1, 2],
      });

      const result = await service.updateWizardStep('draft-1', mockOwner.id, {
        step: 2,
        data: { pricing: { monthlyRent: 1200 } },
        completedSteps: [2],
      });
      expect(result.currentStep).toBe(2);
    });
  });
});
