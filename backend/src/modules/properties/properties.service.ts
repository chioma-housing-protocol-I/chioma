import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'crypto';
import { Repository } from 'typeorm';
import {
  Property,
  ListingStatus,
  PropertyType,
} from './entities/property.entity';
import { PropertyListingDraft } from './entities/property-listing-draft.entity';
import { CreatePropertyDto } from './dto/create-property.dto';
import { UpdatePropertyListingWizardStepDto } from './dto/property-listing-wizard.dto';
import { PropertyImage } from './entities/property-image.entity';
import { PropertyAmenity } from './entities/property-amenity.entity';
import { RentalUnit } from './entities/rental-unit.entity';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { QueryPropertyDto } from './dto/query-property.dto';
import { User, UserRole } from '../users/entities/user.entity';
import { PropertyQueryBuilder } from './property-query-builder';
import { PaginationUtils } from '../../common/utils';
import { CacheService } from '../../common/cache/cache.service';
import {
  CACHE_PREFIX_PROPERTIES_LIST,
  TTL_PUBLIC_PROPERTY_LIST_MS,
} from '../../common/cache/cache.constants';
import { FraudHooksService } from '../fraud/fraud-hooks.service';
import { SavedSearchService } from '../search/saved-search.service';
import {
  PropertyNotFoundError,
  AuthorizationError,
  ValidationError,
  BusinessRuleViolationError,
} from '../../common/errors/domain-errors';

/** Owner fields that may appear on public (unauthenticated) property responses. */
const PUBLIC_OWNER_COLUMNS = [
  'id',
  'firstName',
  'lastName',
  'avatarUrl',
] as const;

@Injectable()
export class PropertiesService {
  constructor(
    @InjectRepository(Property)
    private readonly propertyRepository: Repository<Property>,
    @InjectRepository(PropertyImage)
    private readonly imageRepository: Repository<PropertyImage>,
    @InjectRepository(PropertyAmenity)
    private readonly amenityRepository: Repository<PropertyAmenity>,
    @InjectRepository(RentalUnit)
    private readonly rentalUnitRepository: Repository<RentalUnit>,
    @InjectRepository(PropertyListingDraft)
    private readonly propertyListingDraftRepository: Repository<PropertyListingDraft>,
    private readonly cacheService: CacheService,
    private readonly fraudHooksService: FraudHooksService,
    private readonly savedSearchService: SavedSearchService,
  ) {}

  private generateCacheKey(query: QueryPropertyDto): string {
    const queryStr = JSON.stringify(query);
    const hash = crypto.createHash('md5').update(queryStr).digest('hex');
    return `${CACHE_PREFIX_PROPERTIES_LIST}:${hash}`;
  }

  async create(
    createPropertyDto: CreatePropertyDto,
    ownerId: string,
    actingUser?: User,
  ): Promise<Property> {
    const { images, amenities, rentalUnits, ...propertyData } =
      createPropertyDto;

    if (!actingUser || actingUser.role !== UserRole.ADMIN) {
      delete (propertyData as { verificationStatus?: string })
        .verificationStatus;
    }

    const property = this.propertyRepository.create({
      ...propertyData,
      ownerId,
      status: ListingStatus.DRAFT,
    });

    const savedProperty = await this.propertyRepository.save(property);

    if (images && images.length > 0) {
      const propertyImages = images.map((img) =>
        this.imageRepository.create({
          ...img,
          propertyId: savedProperty.id,
        }),
      );
      await this.imageRepository.save(propertyImages);
    }

    if (amenities && amenities.length > 0) {
      const propertyAmenities = amenities.map((amenity) =>
        this.amenityRepository.create({
          ...amenity,
          propertyId: savedProperty.id,
        }),
      );
      await this.amenityRepository.save(propertyAmenities);
    }

    if (rentalUnits && rentalUnits.length > 0) {
      const propertyUnits = rentalUnits.map((unit) =>
        this.rentalUnitRepository.create({
          ...unit,
          propertyId: savedProperty.id,
        }),
      );
      await this.rentalUnitRepository.save(propertyUnits);
    }

    await this.cacheService.invalidatePropertyDomainCaches(savedProperty.id);
    return this.findOne(savedProperty.id);
  }

  async findAll(query: QueryPropertyDto) {
    const isPublicListing =
      query.status === ListingStatus.PUBLISHED && !query.ownerId;

    if (isPublicListing) {
      const cacheKey = this.generateCacheKey(query);
      return this.cacheService.getOrSet(
        cacheKey,
        () => this.fetchListingsPage(query),
        TTL_PUBLIC_PROPERTY_LIST_MS,
      );
    }

    return this.fetchListingsPage(query);
  }

  private async fetchListingsPage(query: QueryPropertyDto) {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'DESC',
      ...filters
    } = query;

    const baseQuery = this.propertyRepository
      .createQueryBuilder('property')
      .leftJoinAndSelect('property.images', 'images')
      .leftJoinAndSelect('property.amenities', 'amenities')
      // Public listings expose only the owner's display profile, never PII.
      .leftJoin('property.owner', 'owner')
      .addSelect(PUBLIC_OWNER_COLUMNS.map((c) => `owner.${c}`));

    const propertyQueryBuilder = new PropertyQueryBuilder(baseQuery);

    const [data, total] = await propertyQueryBuilder
      .applyFilters(filters)
      .applySorting(sortBy, sortOrder)
      .applyPagination(page, limit)
      .execute();

    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async findOne(id: string): Promise<Property> {
    const property = await this.propertyRepository.findOne({
      where: { id },
      relations: ['images', 'amenities', 'rentalUnits', 'owner'],
    });

    if (!property) {
      throw new PropertyNotFoundError(id);
    }

    return property;
  }

  async findOnePublic(id: string): Promise<Property> {
    const property = await this.findOne(id);

    if (property.status !== ListingStatus.PUBLISHED) {
      throw new PropertyNotFoundError(id);
    }

    // Anonymous callers get the owner's display profile only (no email,
    // phone, KYC or login metadata).
    if (property.owner) {
      const publicOwner = {} as Record<string, unknown>;
      for (const column of PUBLIC_OWNER_COLUMNS) {
        publicOwner[column] = property.owner[column];
      }
      property.owner = publicOwner as unknown as Property['owner'];
    }

    return property;
  }

  async recordView(
    id: string,
  ): Promise<{ viewCount: number; lastViewedAt: Date }> {
    await this.findOnePublic(id);
    await this.propertyRepository.increment({ id }, 'viewCount', 1);
    const lastViewedAt = new Date();
    await this.propertyRepository.update({ id }, { lastViewedAt });
    const row = await this.propertyRepository.findOne({
      where: { id },
      select: ['id', 'viewCount', 'lastViewedAt'],
    });
    if (!row) {
      throw new PropertyNotFoundError(id);
    }
    return { viewCount: row.viewCount, lastViewedAt: row.lastViewedAt! };
  }

  async recordFavorite(id: string): Promise<{ favoriteCount: number }> {
    await this.findOnePublic(id);
    await this.propertyRepository.increment({ id }, 'favoriteCount', 1);
    const row = await this.propertyRepository.findOne({
      where: { id },
      select: ['id', 'favoriteCount'],
    });
    if (!row) {
      throw new PropertyNotFoundError(id);
    }
    return { favoriteCount: row.favoriteCount };
  }

  async update(
    id: string,
    updatePropertyDto: UpdatePropertyDto,
    user: User,
  ): Promise<Property> {
    const property = await this.findOne(id);
    this.verifyOwnership(property, user);

    const { images, amenities, rentalUnits, ...propertyData } =
      updatePropertyDto;

    const safePatch = { ...propertyData } as Record<string, unknown>;
    delete safePatch.viewCount;
    delete safePatch.favoriteCount;
    delete safePatch.lastViewedAt;
    if (user.role !== UserRole.ADMIN) {
      delete safePatch.verificationStatus;
    }

    Object.assign(property, safePatch);
    await this.propertyRepository.save(property);

    if (images !== undefined) {
      await this.imageRepository.delete({ propertyId: id });
      if (images.length > 0) {
        const propertyImages = images.map((img) =>
          this.imageRepository.create({
            ...img,
            propertyId: id,
          }),
        );
        await this.imageRepository.save(propertyImages);
      }
    }

    if (amenities !== undefined) {
      await this.amenityRepository.delete({ propertyId: id });
      if (amenities.length > 0) {
        const propertyAmenities = amenities.map((amenity) =>
          this.amenityRepository.create({
            ...amenity,
            propertyId: id,
          }),
        );
        await this.amenityRepository.save(propertyAmenities);
      }
    }

    if (rentalUnits !== undefined) {
      await this.rentalUnitRepository.delete({ propertyId: id });
      if (rentalUnits.length > 0) {
        const propertyUnits = rentalUnits.map((unit) =>
          this.rentalUnitRepository.create({
            ...unit,
            propertyId: id,
          }),
        );
        await this.rentalUnitRepository.save(propertyUnits);
      }
    }

    await this.cacheService.invalidatePropertyDomainCaches(id);
    return this.findOne(id);
  }

  async remove(id: string, user: User): Promise<void> {
    const property = await this.findOne(id);
    this.verifyOwnership(property, user);
    property.status = ListingStatus.ARCHIVED;
    await this.propertyRepository.softRemove(property);
    await this.cacheService.invalidatePropertyDomainCaches(id);
  }

  /**
   * Bulk update, one item at a time through the same ownership-checked
   * `update()` used by the single-property endpoint. Each item succeeds or
   * fails independently so one bad id doesn't block the rest of the batch.
   */
  async bulkUpdate(
    items: { id: string; data: UpdatePropertyDto }[],
    user: User,
  ): Promise<{
    succeeded: Property[];
    failed: { id: string; error: string }[];
  }> {
    const succeeded: Property[] = [];
    const failed: { id: string; error: string }[] = [];

    for (const item of items) {
      try {
        succeeded.push(await this.update(item.id, item.data, user));
      } catch (error) {
        failed.push({
          id: item.id,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return { succeeded, failed };
  }

  /**
   * Bulk delete, one id at a time through the same ownership-checked
   * `remove()` used by the single-property endpoint.
   */
  async bulkRemove(
    ids: string[],
    user: User,
  ): Promise<{ succeeded: string[]; failed: { id: string; error: string }[] }> {
    const succeeded: string[] = [];
    const failed: { id: string; error: string }[] = [];

    for (const id of ids) {
      try {
        await this.remove(id, user);
        succeeded.push(id);
      } catch (error) {
        failed.push({
          id,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return { succeeded, failed };
  }

  async publish(id: string, user: User): Promise<Property> {
    const property = await this.findOne(id);
    this.verifyOwnership(property, user);

    if (property.status === ListingStatus.PUBLISHED) {
      throw new BusinessRuleViolationError('Property is already published');
    }

    if (property.status === ListingStatus.ARCHIVED) {
      throw new BusinessRuleViolationError(
        'Cannot publish an archived property. Please create a new listing.',
      );
    }

    if (
      !property.title ||
      property.price === null ||
      property.price === undefined
    ) {
      throw new BusinessRuleViolationError(
        'Property must have at least a title and price to be published',
      );
    }

    // Perform fraud check before allowing listing to be published
    await this.fraudHooksService.checkListingBeforePublishing(id);

    property.status = ListingStatus.PUBLISHED;
    const saved = await this.propertyRepository.save(property);
    await this.cacheService.invalidatePropertyDomainCaches(id);
    void this.fraudHooksService.onListingPublished(saved.id);
    void this.savedSearchService.notifyMatchingSearches(saved);
    return saved;
  }

  async archive(id: string, user: User): Promise<Property> {
    const property = await this.findOne(id);
    this.verifyOwnership(property, user);
    property.status = ListingStatus.ARCHIVED;
    const saved = await this.propertyRepository.save(property);
    await this.cacheService.invalidatePropertyDomainCaches(id);
    return saved;
  }

  async markAsRented(id: string, user: User): Promise<Property> {
    const property = await this.findOne(id);
    this.verifyOwnership(property, user);
    property.status = ListingStatus.RENTED;
    const saved = await this.propertyRepository.save(property);
    await this.cacheService.invalidatePropertyDomainCaches(id);
    return saved;
  }

  async startWizard(
    landlordId: string,
    data: Record<string, unknown> = {},
  ): Promise<PropertyListingDraft> {
    const draft = this.propertyListingDraftRepository.create({
      landlordId,
      data,
      currentStep: 1,
      completedSteps: [],
    });
    return this.propertyListingDraftRepository.save(draft);
  }

  async updateWizardStep(
    draftId: string,
    landlordId: string,
    body: UpdatePropertyListingWizardStepDto,
  ): Promise<PropertyListingDraft> {
    const draft = await this.requireDraftForLandlord(draftId, landlordId);
    draft.data = { ...draft.data, ...body.data };
    draft.currentStep = body.step;
    const mergedData = { ...draft.data, ...body.data };
    const completed = new Set([
      ...(draft.completedSteps ?? []),
      ...(body.completedSteps ?? []),
    ]);
    draft.data = mergedData;
    draft.currentStep = body.step;
    draft.completedSteps = Array.from(completed).sort((a, b) => a - b);
    return this.propertyListingDraftRepository.save(draft);
  }

  async getWizardDraft(
    draftId: string,
    landlordId: string,
  ): Promise<PropertyListingDraft> {
    return this.requireDraftForLandlord(draftId, landlordId);
  }

  async deleteWizardDraft(draftId: string, landlordId: string): Promise<void> {
    const draft = await this.requireDraftForLandlord(draftId, landlordId);
    await this.propertyListingDraftRepository.remove(draft);
  }

  async publishWizardDraft(
    draftId: string,
    landlordId: string,
  ): Promise<Property> {
    const draft = await this.requireDraftForLandlord(draftId, landlordId);
    const createDto = this.buildCreateDtoFromWizardData(
      draft.data as Record<string, unknown>,
    );
    const property = await this.create(createDto, landlordId);
    const published = await this.publish(property.id, {
      id: landlordId,
      role: UserRole.ADMIN,
    } as User);
    await this.propertyListingDraftRepository.remove(draft);
    return published;
  }

  private async requireDraftForLandlord(
    draftId: string,
    landlordId: string,
  ): Promise<PropertyListingDraft> {
    const draft = await this.propertyListingDraftRepository.findOne({
      where: { id: draftId, landlordId },
    });
    if (!draft) {
      throw new PropertyNotFoundError(draftId);
    }
    return draft;
  }

  private buildCreateDtoFromWizardData(
    data: Record<string, unknown>,
  ): CreatePropertyDto {
    const basic = (data.basicInfo as Record<string, unknown>) || {};
    const pricing = (data.pricing as Record<string, unknown>) || {};
    const title =
      (data.title as string) ||
      (basic.title as string) ||
      (data.name as string) ||
      '';
    const priceRaw =
      data.price ?? pricing.monthlyRent ?? basic.price ?? pricing.rent;
    const price = Number(priceRaw);
    if (!String(title).trim()) {
      throw new ValidationError(
        'Wizard draft must include a title before publishing.',
      );
    }
    if (!Number.isFinite(price) || price < 0) {
      throw new ValidationError(
        'Wizard draft must include a valid price before publishing.',
      );
    }
    const typeRaw = basic.type ?? data.type;
    const type =
      typeRaw !== undefined &&
      typeRaw !== null &&
      Object.values(PropertyType).includes(typeRaw as PropertyType)
        ? (typeRaw as PropertyType)
        : PropertyType.APARTMENT;

    return {
      title: String(title).trim(),
      price,
      description:
        (data.description as string) || (basic.description as string),
      type,
      latitude: (data.latitude as number) ?? (basic.latitude as number),
      longitude: (data.longitude as number) ?? (basic.longitude as number),
      address: (data.address as string) || (basic.address as string),
      city: (data.city as string) || (basic.city as string),
      state: (data.state as string) || (basic.state as string),
      postalCode: (data.postalCode as string) || (basic.postalCode as string),
      country: (data.country as string) || (basic.country as string),
      currency: (data.currency as string) || (pricing.currency as string),
      bedrooms: (data.bedrooms as number) ?? (basic.bedrooms as number),
      bathrooms: (data.bathrooms as number) ?? (basic.bathrooms as number),
      area: (data.area as number) ?? (basic.area as number),
      floor: (data.floor as number) ?? (basic.floor as number),
      isFurnished:
        (data.isFurnished as boolean) ?? (basic.isFurnished as boolean),
      hasParking: (data.hasParking as boolean) ?? (basic.hasParking as boolean),
      petsAllowed:
        (data.petsAllowed as boolean) ?? (basic.petsAllowed as boolean),
      virtualTourUrl:
        (data.virtualTourUrl as string) ??
        (basic.virtualTourUrl as string | undefined),
      videoUrl:
        (data.videoUrl as string) ?? (basic.videoUrl as string | undefined),
      floorPlanUrl:
        (data.floorPlanUrl as string) ??
        (basic.floorPlanUrl as string | undefined),
      energyRating:
        (data.energyRating as string) ??
        (basic.energyRating as string | undefined),
      petPolicy:
        (data.petPolicy as string) ?? (basic.petPolicy as string | undefined),
      parkingSpaces:
        (data.parkingSpaces as number) ??
        (basic.parkingSpaces as number | undefined),
      metadata:
        (data.metadata as Record<string, unknown>) ||
        (basic.metadata as Record<string, unknown>),
      images: data.images as CreatePropertyDto['images'],
      amenities: data.amenities as CreatePropertyDto['amenities'],
      rentalUnits: data.rentalUnits as CreatePropertyDto['rentalUnits'],
    };
  }

  private verifyOwnership(property: Property, user: User): void {
    if (property.ownerId !== user.id && user.role !== UserRole.ADMIN) {
      throw new AuthorizationError(
        'You do not have permission to modify this property',
      );
    }
  }
}
