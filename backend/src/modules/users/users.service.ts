import {
  Injectable,
  Logger,
  BadRequestException,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Not, Repository } from 'typeorm';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { User, UserRole } from './entities/user.entity';
import {
  UpdateUserProfileDto,
  ChangeEmailDto,
  ChangePasswordDto,
} from './dto/update-user.dto';
import { UserRestoreDto } from './dto/user-restore.dto';
import { UpdateConsentDto } from './dto/update-consent.dto';
import {
  AdminUserQueryDto,
  AdminUserSortField,
} from './dto/admin-user-query.dto';
import { KycStatus } from '../kyc/kyc-status.enum';
import { PaginationUtils } from '../../common/utils';
import { err, ok, Result, unwrap } from '../../common/utils/result';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto';
import { AuditService } from '../audit/audit.service';
import { Locked, LockService } from '../../common/lock';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  UserPreferences,
  UserNotificationPreference,
} from './entities/user-notification-preference.entity';
import {
  AuditAction,
  AuditLevel,
  AuditStatus,
} from '../audit/entities/audit-log.entity';
import { EncryptionService } from '../../common/services/encryption.service';
import { Review } from '../reviews/review.entity';
import { GuestReview } from '../reviews/entities/guest-review.entity';
import { HostReview } from '../reviews/entities/host-review.entity';
import { Message } from '../messaging/entities/message.entity';
import { Participant } from '../messaging/entities/participant.entity';
import { MessageRead } from '../messaging/entities/message-read.entity';
import { Payment } from '../payments/entities/payment.entity';
import { PaymentSchedule } from '../payments/entities/payment-schedule.entity';
import { PaymentMethod } from '../payments/entities/payment-method.entity';
import { Kyc } from '../kyc/kyc.entity';
import { PropertyInquiry } from '../inquiries/entities/property-inquiry.entity';
import { SecurityEvent } from '../security/entities/security-event.entity';
import { ApiKey } from '../developer/entities/api-key.entity';

/** Sentinel that replaces the author id on retained records after erasure. */
export const ANONYMIZED_USER_ID = '00000000-0000-0000-0000-000000000000';

const SALT_ROUNDS = 12;

export interface AdminUserView {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone: string | null;
  avatar: string | null;
  isVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PaginatedAdminUsersResult = PaginatedResponseDto<AdminUserView>;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserNotificationPreference)
    private readonly userNotificationPreferenceRepository: Repository<UserNotificationPreference>,
    @InjectRepository(Review)
    private readonly reviewRepository: Repository<Review>,
    @InjectRepository(GuestReview)
    private readonly guestReviewRepository: Repository<GuestReview>,
    @InjectRepository(HostReview)
    private readonly hostReviewRepository: Repository<HostReview>,
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
    @InjectRepository(Participant)
    private readonly participantRepository: Repository<Participant>,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(PaymentSchedule)
    private readonly paymentScheduleRepository: Repository<PaymentSchedule>,
    @InjectRepository(PaymentMethod)
    private readonly paymentMethodRepository: Repository<PaymentMethod>,
    @InjectRepository(Kyc)
    private readonly kycRepository: Repository<Kyc>,
    @InjectRepository(PropertyInquiry)
    private readonly propertyInquiryRepository: Repository<PropertyInquiry>,
    @InjectRepository(SecurityEvent)
    private readonly securityEventRepository: Repository<SecurityEvent>,
    @InjectRepository(ApiKey)
    private readonly apiKeyRepository: Repository<ApiKey>,
    private readonly auditService: AuditService,
    private readonly encryptionService: EncryptionService,
    private readonly lockService: LockService,
    private readonly dataSource: DataSource,
  ) {}

  async getNotificationPreferences(userId: string): Promise<UserPreferences> {
    const existing = await this.userNotificationPreferenceRepository.findOne({
      where: { userId },
    });

    if (!existing) {
      return DEFAULT_NOTIFICATION_PREFERENCES;
    }

    return this.mergePreferences(existing.preferences);
  }

  async updateNotificationPreferences(
    userId: string,
    preferences: UserPreferences,
  ): Promise<UserPreferences> {
    const nextPreferences = this.mergePreferences(preferences);
    let record = await this.userNotificationPreferenceRepository.findOne({
      where: { userId },
    });

    if (!record) {
      record = this.userNotificationPreferenceRepository.create({
        userId,
        preferences: nextPreferences,
      });
    } else {
      record.preferences = nextPreferences;
    }

    await this.userNotificationPreferenceRepository.save(record);
    return nextPreferences;
  }

  async exportUserData(
    userId: string,
    performedBy: string = userId,
  ): Promise<Omit<User, 'password'> & Record<string, unknown>> {
    const user = await this.requireUserById(userId);
    const { password, ...exportData } = user;
    void password;
    await this.auditService.log({
      action: AuditAction.DATA_EXPORT,
      entityType: 'User',
      entityId: user.id,
      performedBy,
      status: AuditStatus.SUCCESS,
      level: AuditLevel.SECURITY,
      metadata: {
        type: 'GDPR_EXPORT',
        ...(performedBy !== userId ? { requestedByAdmin: true } : {}),
      },
    });
    this.logger.log(`GDPR export for user: ${user.id}`);
    return exportData;
  }

  /**
   * Erases a user account per GDPR Art. 17 "right to erasure".
   *
   * Every entity that references the user has a documented disposition:
   *
   * | Entity                  | Disposition                                                      | Rationale                                        |
   * |-------------------------|------------------------------------------------------------------|--------------------------------------------------|
   * | User row                | Anonymize PII fields, randomise password, soft-delete           | Keeps FK targets valid; removes personal data    |
   * | Review (authored)       | Soft-delete (cascade from service)                              | User no longer exists to stand behind the review |
   * | Review (received)       | Anonymize reviewerId → ANONYMIZED_USER_ID, comment nulled       | Rating evidence retained; author identity erased |
   * | GuestReview (as guest)  | Soft-delete                                                     | User-authored content removed                    |
   * | GuestReview (as host)   | Anonymize guestId → ANONYMIZED_USER_ID, comment nulled          | Host's operational record kept; guest erased     |
   * | HostReview (as host)    | Soft-delete                                                     | User-authored content removed                    |
   * | HostReview (as guest)   | Anonymize hostId → ANONYMIZED_USER_ID, comment nulled           | Guest's operational record kept; host erased     |
   * | Message / Participant   | Message senderId → NULL; participant + read rows deleted        | Conversation thread integrity preserved          |
   * | PropertyInquiry         | Anonymize PII fields + fromUserId/toUserId                      | Property record retained; sender identity erased |
   * | Payment                 | Nullify userId (set to NULL)                                    | Financial record retained for legal obligation   |
   * | PaymentSchedule         | Hard-delete (CASCADE already configured on entity)             | No legal hold; owned by user                     |
   * | PaymentMethod           | Hard-delete (CASCADE already configured on entity)             | Access credential; no legal hold                 |
   * | KYC                     | Wipe encryptedKycData; retain documentHash + decision fields    | Raw document erased; audit trail preserved       |
   * | SecurityEvent           | Nullify userId                                                  | Security log retained for fraud/legal analysis   |
   * | ApiKey                  | Hard-delete                                                     | Access credential; no legal hold                 |
   * | AuditLog                | Retain intact                                                   | Immutable compliance record                      |
   * | OAuthAccount / MFA /    | Handled by onDelete: CASCADE in DB schema                       | Access credentials removed automatically         |
   * | UserNotificationPref /  |                                                                  |                                                  |
   * | ProfileMetadata /       |                                                                  |                                                  |
   * | Favorites / AIPrefs /   |                                                                  |                                                  |
   * | StellarAccount          |                                                                  |                                                  |
   *
   * All writes execute inside a single transaction so the operation is
   * atomic: either every table is updated or nothing is committed.
   * The audit entry uses `logInTransaction` so a failed audit write rolls
   * the entire erasure back rather than leaving it silently untracked.
   */
  async gdprDeleteAccount(userId: string): Promise<{ message: string }> {
    const user = await this.requireUserById(userId);

    // ── 1. Prepare anonymized User row ──────────────────────────────────────
    const anonEmail = `deleted_${user.id}@anonymized.local`;
    user.email = anonEmail;
    user.emailCollectedAt = null;
    user.firstName = null;
    user.lastName = null;
    user.phoneNumber = null;
    user.emailHash = this.hashLookupValue(anonEmail);
    user.phoneNumberHash = null;
    user.firstNameEncrypted = null;
    user.lastNameEncrypted = null;
    user.phoneNumberEncrypted = null;
    user.emailEncrypted = null;
    user.password = await bcrypt.hash(
      randomBytes(32).toString('hex'),
      SALT_ROUNDS,
    );
    user.isActive = false;
    user.refreshToken = null;

    await this.dataSource.transaction(async (manager) => {
      // ── 2. User row ───────────────────────────────────────────────────────
      await manager.save(User, user);
      await manager.softDelete(User, userId);

      // ── 3. Reviews authored by this user → soft-delete ───────────────────
      await manager.softDelete(Review, { reviewerId: userId });

      // ── 4. Reviews where this user is the reviewee → anonymize author ─────
      await manager.update(
        Review,
        { revieweeId: userId },
        {
          reviewerId: ANONYMIZED_USER_ID,
          comment: null as unknown as string,
        },
      );

      // ── 5. GuestReviews authored by user (as guest) → soft-delete ─────────
      await manager.softDelete(GuestReview, { guestId: userId });

      // ── 6. GuestReviews received by user (as host) → anonymize guest ──────
      await manager.update(
        GuestReview,
        { hostId: userId },
        {
          guestId: ANONYMIZED_USER_ID,
          comment: '',
        },
      );

      // ── 7. HostReviews authored by user (as host) → soft-delete ──────────
      await manager.softDelete(HostReview, { hostId: userId });

      // ── 8. HostReviews received by user (as guest) → anonymize host ───────
      await manager.update(
        HostReview,
        { guestId: userId },
        {
          hostId: ANONYMIZED_USER_ID,
          comment: '',
        },
      );

      // ── 9. Messages: detach authorship, keep thread integrity ─────────────
      await manager.update(Message, { senderId: userId }, { senderId: null });

      // ── 10. Conversations: remove membership and read receipts ────────────
      await manager.delete(Participant, { userId });
      await manager.delete(MessageRead, { userId });

      // ── 11. PropertyInquiries: anonymize PII + user references ────────────
      await manager.update(
        PropertyInquiry,
        { fromUserId: userId },
        {
          fromUserId: ANONYMIZED_USER_ID,
          senderName: null,
          senderEmail: null,
          senderPhone: null,
        },
      );
      await manager.update(
        PropertyInquiry,
        { toUserId: userId },
        { toUserId: ANONYMIZED_USER_ID },
      );

      // ── 12. Payments: nullify userId (financial record retained) ──────────
      await manager.update(Payment, { userId }, { userId: () => 'NULL' });

      // ── 13. PaymentSchedules: hard-delete (cascade; no legal hold) ────────
      await manager.delete(PaymentSchedule, { userId });

      // ── 14. PaymentMethods: hard-delete (cascade; access credential) ──────
      await manager.delete(PaymentMethod, { userId });

      // ── 15. KYC: wipe raw document data; retain decision metadata ─────────
      await manager.update(
        Kyc,
        { userId },
        {
          encryptedKycData: null,
          documentPurgedAt: new Date(),
        },
      );

      // ── 16. SecurityEvents: nullify userId (log retained) ─────────────────
      await manager.update(SecurityEvent, { userId }, { userId: null });

      // ── 17. ApiKeys: hard-delete (access credentials) ─────────────────────
      await manager.delete(ApiKey, { userId });

      // ── 18. Audit entry — must be last; failure here rolls everything back ─
      await this.auditService.logInTransaction(manager, {
        action: AuditAction.USER_ERASURE_REQUESTED,
        entityType: 'User',
        entityId: userId,
        performedBy: userId,
        status: AuditStatus.SUCCESS,
        level: AuditLevel.SECURITY,
        metadata: {
          type: 'GDPR_ERASURE',
          dispositions: {
            reviews: 'authored soft-deleted; received anonymized',
            guestReviews: 'authored soft-deleted; received anonymized',
            hostReviews: 'authored soft-deleted; received anonymized',
            messages: 'sender detached; memberships removed',
            participants: 'userId anonymized',
            inquiries: 'PII fields nulled; userIds anonymized',
            payments: 'userId nullified (financial record retained)',
            paymentSchedules: 'hard-deleted',
            paymentMethods: 'hard-deleted',
            kyc: 'encryptedKycData wiped; decision metadata retained',
            securityEvents: 'userId nullified (log retained)',
            apiKeys: 'hard-deleted',
            auditLogs: 'retained intact (compliance)',
          },
        },
      });
    });

    this.logger.log(`GDPR erasure completed for user: ${userId}`);
    return { message: 'Account deleted and data anonymized (GDPR)' };
  }

  async updateConsent(
    userId: string,
    consent: UpdateConsentDto,
    context?: {
      ipAddress?: string | undefined;
      userAgent?: string | undefined;
    },
  ): Promise<{ message: string }> {
    const user = await this.requireUserById(userId);
    if (
      consent.dataProcessingAgreementAccepted === true &&
      !consent.dataProcessingAgreementVersion?.trim()
    ) {
      throw new BadRequestException(
        'A data processing agreement version is required for acceptance',
      );
    }

    const oldValues = {
      cookieConsent: user.cookieConsent ?? false,
      cookieConsentUpdatedAt: user.cookieConsentUpdatedAt ?? null,
      emailNotifications: user.emailNotifications,
      smsNotifications: user.smsNotifications,
      marketingOptIn: user.marketingOptIn,
      marketingOptInUpdatedAt: user.marketingOptInUpdatedAt ?? null,
      dataProcessingAgreementAccepted:
        user.dataProcessingAgreementAccepted ?? false,
      dataProcessingAgreementVersion:
        user.dataProcessingAgreementVersion ?? null,
      dataProcessingAgreementAcceptedAt:
        user.dataProcessingAgreementAcceptedAt ?? null,
      dataProcessingAgreementUpdatedAt:
        user.dataProcessingAgreementUpdatedAt ?? null,
    };
    const recordedAt = new Date();

    if (typeof consent.cookieConsent === 'boolean') {
      user.cookieConsent = consent.cookieConsent;
      user.cookieConsentUpdatedAt = recordedAt;
    }
    if (typeof consent.emailNotifications === 'boolean') {
      user.emailNotifications = consent.emailNotifications;
    }
    if (typeof consent.smsNotifications === 'boolean') {
      user.smsNotifications = consent.smsNotifications;
    }
    if (typeof consent.marketingOptIn === 'boolean') {
      user.marketingOptIn = consent.marketingOptIn;
      user.marketingOptInUpdatedAt = recordedAt;
    }
    if (typeof consent.dataProcessingAgreementAccepted === 'boolean') {
      const accepted = consent.dataProcessingAgreementAccepted;
      const agreementVersion = consent.dataProcessingAgreementVersion?.trim();
      if (accepted) {
        user.dataProcessingAgreementAccepted = true;
        user.dataProcessingAgreementVersion = agreementVersion;
        if (
          !oldValues.dataProcessingAgreementAccepted ||
          oldValues.dataProcessingAgreementVersion !== agreementVersion
        ) {
          user.dataProcessingAgreementAcceptedAt = recordedAt;
        }
      } else {
        user.dataProcessingAgreementAccepted = false;
      }
      user.dataProcessingAgreementUpdatedAt = recordedAt;
    }
    await this.userRepository.save(user);

    const newValues = {
      cookieConsent: user.cookieConsent ?? false,
      cookieConsentUpdatedAt: user.cookieConsentUpdatedAt ?? null,
      emailNotifications: user.emailNotifications,
      smsNotifications: user.smsNotifications,
      marketingOptIn: user.marketingOptIn,
      marketingOptInUpdatedAt: user.marketingOptInUpdatedAt ?? null,
      dataProcessingAgreementAccepted:
        user.dataProcessingAgreementAccepted ?? false,
      dataProcessingAgreementVersion:
        user.dataProcessingAgreementVersion ?? null,
      dataProcessingAgreementAcceptedAt:
        user.dataProcessingAgreementAcceptedAt ?? null,
      dataProcessingAgreementUpdatedAt:
        user.dataProcessingAgreementUpdatedAt ?? null,
    };

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: user.id,
      performedBy: user.id,
      oldValues,
      newValues,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      status: AuditStatus.SUCCESS,
      level: AuditLevel.SECURITY,
      metadata: { type: 'GDPR_CONSENT' },
    });
    this.logger.log(`Consent updated for user: ${user.id}`);
    return { message: 'Consent updated' };
  }

  async getPrivacySettings(userId: string): Promise<{
    cookieConsent: boolean;
    cookieConsentUpdatedAt: Date | null;
    emailNotifications: boolean;
    smsNotifications: boolean;
    marketingOptIn: boolean;
    marketingOptInUpdatedAt: Date | null;
    dataProcessingAgreementAccepted: boolean;
    dataProcessingAgreementVersion: string | null;
    dataProcessingAgreementAcceptedAt: Date | null;
    dataProcessingAgreementUpdatedAt: Date | null;
    dataRetention: string;
  }> {
    const user = await this.requireUserById(userId);
    return {
      cookieConsent: user.cookieConsent ?? false,
      cookieConsentUpdatedAt: user.cookieConsentUpdatedAt ?? null,
      emailNotifications: user.emailNotifications,
      smsNotifications: user.smsNotifications,
      marketingOptIn: user.marketingOptIn,
      marketingOptInUpdatedAt: user.marketingOptInUpdatedAt ?? null,
      dataProcessingAgreementAccepted:
        user.dataProcessingAgreementAccepted ?? false,
      dataProcessingAgreementVersion:
        user.dataProcessingAgreementVersion ?? null,
      dataProcessingAgreementAcceptedAt:
        user.dataProcessingAgreementAcceptedAt ?? null,
      dataProcessingAgreementUpdatedAt:
        user.dataProcessingAgreementUpdatedAt ?? null,
      dataRetention: 'standard',
    };
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const emailHash = this.hashLookupValue(normalizedEmail);
    return this.userRepository.findOne({
      where: [{ email: normalizedEmail }, { emailHash }],
    });
  }

  async updateProfile(
    userId: string,
    updateProfileDto: UpdateUserProfileDto,
  ): Promise<User> {
    const user = await this.requireUserById(userId);

    // Encrypt PII fields before saving
    if (updateProfileDto.firstName !== undefined) {
      user.firstName = updateProfileDto.firstName;
      if (updateProfileDto.firstName) {
        user.firstNameEncrypted = Buffer.from(
          await this.encryptionService.encrypt(updateProfileDto.firstName),
        );
      }
    }

    if (updateProfileDto.lastName !== undefined) {
      user.lastName = updateProfileDto.lastName;
      if (updateProfileDto.lastName) {
        user.lastNameEncrypted = Buffer.from(
          await this.encryptionService.encrypt(updateProfileDto.lastName),
        );
      }
    }

    if (updateProfileDto.phoneNumber !== undefined) {
      user.phoneNumber = updateProfileDto.phoneNumber;
      user.phoneNumberHash = updateProfileDto.phoneNumber
        ? this.hashLookupValue(updateProfileDto.phoneNumber)
        : null;
      if (updateProfileDto.phoneNumber) {
        user.phoneNumberEncrypted = Buffer.from(
          await this.encryptionService.encrypt(updateProfileDto.phoneNumber),
        );
      }
    }

    // Durable locale preference used as the i18n fallback for API responses
    // and outbound notification emails when no per-request `lang` is given.
    if (updateProfileDto.preferredLanguage !== undefined) {
      user.preferredLanguage = updateProfileDto.preferredLanguage;
    }

    const updatedUser = await this.userRepository.save(user);

    // Audit log for PII access
    await this.auditService.log({
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: user.id,
      performedBy: userId,
      status: AuditStatus.SUCCESS,
      level: AuditLevel.SECURITY,
      metadata: { type: 'PII_UPDATE', fields: Object.keys(updateProfileDto) },
    });

    this.logger.log(`Profile updated for user: ${user.email}`);
    return updatedUser;
  }

  @Locked({
    key: (userId: string) => `user:change-email:${userId}`,
    ttlMs: 5000,
  })
  async changeEmail(
    userId: string,
    changeEmailDto: ChangeEmailDto,
  ): Promise<{ message: string }> {
    const user = await this.requireUserById(userId);

    const isPasswordValid = await bcrypt.compare(
      changeEmailDto.currentPassword,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid password');
    }

    const normalizedNew = changeEmailDto.newEmail.trim().toLowerCase();
    const existingUser = await this.findByEmail(normalizedNew);
    if (existingUser) {
      throw new BadRequestException('Email already in use');
    }

    const verificationToken = randomBytes(32).toString('hex');

    // Encrypt new email
    const encryptedEmail = await this.encryptionService.encrypt(normalizedNew);

    await this.userRepository.update(userId, {
      email: normalizedNew,
      emailEncrypted: Buffer.from(encryptedEmail),
      emailHash: this.hashLookupValue(normalizedNew),
      emailVerified: false,
      emailCollectedAt: new Date(),
      verificationToken,
    });

    // Audit log for PII access
    await this.auditService.log({
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: user.id,
      performedBy: userId,
      status: AuditStatus.SUCCESS,
      level: AuditLevel.SECURITY,
      metadata: {
        type: 'EMAIL_CHANGE',
        oldEmail: user.email,
        newEmail: normalizedNew,
      },
    });

    this.logger.log(
      `Email changed for user: ${user.id} from ${user.email} to ${normalizedNew}`,
    );

    return { message: 'Email updated. Please verify your new email address.' };
  }

  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.requireUserById(userId);

    const isPasswordValid = await bcrypt.compare(
      changePasswordDto.currentPassword,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (changePasswordDto.currentPassword === changePasswordDto.newPassword) {
      throw new BadRequestException(
        'New password must be different from current password',
      );
    }

    const hashedPassword = await bcrypt.hash(
      changePasswordDto.newPassword,
      SALT_ROUNDS,
    );

    await this.userRepository.update(userId, {
      password: hashedPassword,
      refreshToken: null,
    });

    this.logger.log(`Password changed for user: ${user.email}`);

    return { message: 'Password changed successfully. Please login again.' };
  }

  async deactivateAccount(userId: string): Promise<{ message: string }> {
    const user = await this.requireUserById(userId);

    await this.userRepository.update(userId, {
      isActive: false,
      refreshToken: null,
    });

    this.logger.log(`Account deactivated for user: ${user.email}`);

    return { message: 'Account deactivated successfully' };
  }

  async deleteAccount(userId: string): Promise<{ message: string }> {
    const user = await this.requireUserById(userId);
    await this.userRepository.softDelete(userId);
    this.logger.log(`Account soft-deleted for user: ${user.email}`);
    return { message: 'Account deleted successfully' };
  }

  async restoreAccount(
    userRestoreDto: UserRestoreDto,
  ): Promise<{ message: string }> {
    const { email, password } = userRestoreDto;
    const normalized = email.trim().toLowerCase();

    const user = await this.userRepository.findOne({
      where: [
        { email: normalized },
        { emailHash: this.hashLookupValue(normalized) },
      ],
      withDeleted: true,
    });

    if (!user) throw new NotFoundException('User not found');
    if (!user.deletedAt)
      throw new BadRequestException('Account is not deleted');

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid)
      throw new UnauthorizedException('Invalid credentials');

    await this.userRepository.restore(user.id);
    await this.userRepository.update(user.id, { isActive: true });

    this.logger.log(`Account restored for user: ${user.email}`);

    return { message: 'Account restored successfully. You can now log in.' };
  }

  async findAllForAdmin(
    query: AdminUserQueryDto,
  ): Promise<PaginatedAdminUsersResult> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const qb = this.userRepository.createQueryBuilder('user');

    if (query.role) {
      qb.andWhere('user.role = :role', { role: query.role });
    }

    if (query.isVerified !== undefined) {
      qb.andWhere('user.emailVerified = :isVerified', {
        isVerified: query.isVerified,
      });
    }

    if (query.search) {
      qb.andWhere(
        '(user.email ILIKE :search OR user.firstName ILIKE :search OR user.lastName ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const sortColumns: Record<AdminUserSortField, string> = {
      [AdminUserSortField.CREATED_AT]: 'user.createdAt',
      [AdminUserSortField.EMAIL]: 'user.email',
      [AdminUserSortField.FIRST_NAME]: 'user.firstName',
      [AdminUserSortField.LAST_NAME]: 'user.lastName',
      [AdminUserSortField.ROLE]: 'user.role',
    };
    const sortColumn =
      sortColumns[query.sortBy ?? AdminUserSortField.CREATED_AT];

    qb.orderBy(sortColumn, query.sortOrder ?? 'DESC')
      .skip(PaginationUtils.calculateOffset(page, limit))
      .take(limit);

    const [rows, total] = await qb.getManyAndCount();

    return PaginationUtils.buildPaginationResponse(
      rows.map((user) => this.toAdminUserView(user)),
      total,
      page,
      limit,
    );
  }

  async adminDeactivateAccount(
    userId: string,
    adminId: string,
  ): Promise<{ message: string }> {
    const user = await this.requireUserById(userId);

    await this.userRepository.update(userId, {
      isActive: false,
      refreshToken: null,
    });

    await this.auditService.log({
      action: AuditAction.USER_SUSPENDED,
      entityType: 'User',
      entityId: userId,
      performedBy: adminId,
      status: AuditStatus.SUCCESS,
      level: AuditLevel.SECURITY,
      oldValues: { isActive: user.isActive },
      newValues: { isActive: false },
    });

    this.logger.log(`Account suspended by admin ${adminId}: ${user.email}`);

    return { message: 'User suspended successfully' };
  }

  async adminVerifyAccount(
    userId: string,
    adminId: string,
  ): Promise<{ message: string }> {
    const user = await this.requireUserById(userId);

    await this.userRepository.update(userId, { emailVerified: true });

    await this.auditService.log({
      action: AuditAction.USER_VERIFIED,
      entityType: 'User',
      entityId: userId,
      performedBy: adminId,
      status: AuditStatus.SUCCESS,
      level: AuditLevel.SECURITY,
      oldValues: { emailVerified: user.emailVerified },
      newValues: { emailVerified: true },
    });

    this.logger.log(`Account verified by admin ${adminId}: ${user.email}`);

    return { message: 'User verified successfully' };
  }

  async adminRestoreAccount(
    userId: string,
    adminId: string,
  ): Promise<{ message: string }> {
    const user = await this.requireUserById(userId, true);

    if (user.deletedAt) {
      await this.userRepository.restore(userId);
    }
    await this.userRepository.update(userId, { isActive: true });

    await this.auditService.log({
      action: AuditAction.USER_RESTORED,
      entityType: 'User',
      entityId: userId,
      performedBy: adminId,
      status: AuditStatus.SUCCESS,
      level: AuditLevel.SECURITY,
      oldValues: { isActive: user.isActive, deletedAt: user.deletedAt ?? null },
      newValues: { isActive: true, deletedAt: null },
    });

    this.logger.log(`Account restored by admin ${adminId}: ${user.email}`);

    return { message: 'User restored successfully' };
  }

  async updateUserRole(
    userId: string,
    role: UserRole,
    adminId: string,
  ): Promise<AdminUserView> {
    const user = await this.requireUserById(userId);
    const previousRole = user.role;

    await this.userRepository.update(userId, { role });

    await this.auditService.log({
      action: AuditAction.PERMISSION_CHANGE,
      entityType: 'User',
      entityId: userId,
      performedBy: adminId,
      status: AuditStatus.SUCCESS,
      level: AuditLevel.SECURITY,
      oldValues: { role: previousRole },
      newValues: { role },
    });

    this.logger.log(
      `Role updated by admin ${adminId}: ${user.email} (${previousRole} -> ${role})`,
    );

    return this.toAdminUserView({ ...user, role });
  }

  private toAdminUserView(user: User): AdminUserView {
    return {
      id: user.id,
      email: user.email ?? '',
      name: [user.firstName, user.lastName].filter(Boolean).join(' '),
      role: user.role,
      phone: user.phoneNumber,
      avatar: user.avatarUrl,
      isVerified: user.emailVerified,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }

  async hardDeleteAccount(userId: string): Promise<{ message: string }> {
    const user = await this.requireUserById(userId, true);
    // `softRemove` is TypeORM's soft-delete method (sets deletedAt), the
    // same operation `deleteAccount` already performs. Despite this
    // method's name and its "Delete user account while preserving
    // history (Admin only)" API docs implying a real erasure, calling
    // softRemove here meant no path in this codebase ever actually
    // removed a user's row, which matters for GDPR/CCPA "right to
    // erasure" requests (#2064). `remove` is TypeORM's real delete.
    //
    // This can still fail with a foreign-key violation for a user with
    // payment history (payment.entity.ts's User relation has no
    // onDelete behavior configured), which is the correct outcome here:
    // erasing a user with financial/audit history requires a deliberate
    // anonymization strategy for those related rows, not a silent
    // success that leaves orphaned-looking data. That strategy is a
    // larger, separate piece of work; see this PR's data retention
    // documentation for the disclosed scope.
    await this.userRepository.remove(user);
    this.logger.log(`Account hard-deleted for user: ${user.email}`);
    return { message: 'Account permanently deleted' };
  }

  async getUserActivity(userId: string): Promise<{
    lastLogin: Date | null;
    accountCreated: Date;
    emailVerified: boolean;
    isActive: boolean;
  }> {
    const user = await this.requireUserById(userId);
    return {
      lastLogin: user.lastLoginAt,
      accountCreated: user.createdAt,
      emailVerified: user.emailVerified,
      isActive: user.isActive,
    };
  }

  async setKycStatus(userId: string, status: KycStatus): Promise<void> {
    await this.userRepository.update(userId, { kycStatus: status });
    this.logger.log(`KYC status updated for user ${userId}: ${status}`);
  }

  /**
   * Internal lookup helper. A missing user is an explicit Err; the boundary
   * helper below converts it back into the NotFoundException callers expect.
   */
  private async findById(
    userId: string,
    withDeleted = false,
  ): Promise<Result<User, NotFoundException>> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      withDeleted,
    });
    if (!user) {
      return err(new NotFoundException('User not found'));
    }
    return ok(user);
  }

  private async requireUserById(
    userId: string,
    withDeleted = false,
  ): Promise<User> {
    return unwrap(await this.findById(userId, withDeleted));
  }

  /**
   * Record that the user has completed email onboarding.
   * Idempotent — safe to call multiple times.
   */
  async markEmailCollected(
    userId: string,
  ): Promise<{ emailCollectedAt: Date }> {
    const user = await this.requireUserById(userId);
    if (!user.emailCollectedAt) {
      user.emailCollectedAt = new Date();
      await this.userRepository.save(user);
      this.logger.log(`Email onboarding completed for user: ${userId}`);
    }
    return { emailCollectedAt: user.emailCollectedAt };
  }

  /** Whether the user has completed email onboarding. */
  async getEmailOnboardingStatus(
    userId: string,
  ): Promise<{ emailCollected: boolean; emailCollectedAt: Date | null }> {
    const user = await this.requireUserById(userId);
    return {
      emailCollected: !!user.emailCollectedAt,
      emailCollectedAt: user.emailCollectedAt ?? null,
    };
  }

  async getUserById(userId: string, withDeleted = false): Promise<User> {
    return this.requireUserById(userId, withDeleted);
  }

  /**
   * IDs of active admin/super-admin users, for internal escalation flows
   * (e.g. SLA breach notifications) that need to reach "the admins" rather
   * than a specific user.
   */
  async findAdminIds(): Promise<string[]> {
    const admins = await this.userRepository.find({
      where: [{ role: UserRole.ADMIN }, { role: UserRole.SUPER_ADMIN }],
      select: ['id'],
    });
    return admins.map((admin) => admin.id);
  }

  private hashLookupValue(value: string): string {
    return createHash('sha256')
      .update(value.trim().toLowerCase())
      .digest('hex');
  }

  private mergePreferences(
    preferences: Partial<UserPreferences> | null | undefined,
  ): UserPreferences {
    return {
      notifications: {
        email: {
          newPropertyMatches:
            preferences?.notifications?.email?.newPropertyMatches ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.email
              .newPropertyMatches,
          paymentReminders:
            preferences?.notifications?.email?.paymentReminders ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.email
              .paymentReminders,
          maintenanceUpdates:
            preferences?.notifications?.email?.maintenanceUpdates ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.email
              .maintenanceUpdates,
        },
        push: {
          newMessages:
            preferences?.notifications?.push?.newMessages ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.push.newMessages,
          criticalAlerts:
            preferences?.notifications?.push?.criticalAlerts ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.push.criticalAlerts,
        },
        inAppSummary:
          preferences?.notifications?.inAppSummary ??
          DEFAULT_NOTIFICATION_PREFERENCES.notifications.inAppSummary,
      },
      appearanceTheme:
        preferences?.appearanceTheme ??
        DEFAULT_NOTIFICATION_PREFERENCES.appearanceTheme,
      language:
        preferences?.language ?? DEFAULT_NOTIFICATION_PREFERENCES.language,
      currency:
        preferences?.currency ?? DEFAULT_NOTIFICATION_PREFERENCES.currency,
    };
  }
}
