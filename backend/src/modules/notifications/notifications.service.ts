import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { User } from '../users/entities/user.entity';
import { EmailService } from './email.service';
import { I18nService } from '../i18n/i18n.service';
import { NotificationsRealtimeService } from './notifications-realtime.service';
import { PushNotificationService } from './push-notification.service';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  UserPreferences,
  UserNotificationPreference,
} from '../users/entities/user-notification-preference.entity';
import { ErrorNotificationService } from '../monitoring/error-notification.service';
import { AlertPayload, EscalationTier } from '../monitoring/alert.types';
import { RetryService } from '../../common/services/retry.service';
import { MaxRetriesExceededError } from '../../common/errors/retry-errors';
import { AuditService } from '../audit/audit.service';
import { AuditAction, AuditLevel } from '../audit/entities/audit-log.entity';
import {
  NOTIFICATION_CHANNEL_RETRY_POLICY,
  NotificationChannel,
} from './notification-channel.policy';
import { PaginationUtils } from '../../common/utils';
import { err, ok, Result } from '../../common/utils/result';

/**
 * Renders an unknown thrown value as a human-readable string. Plain objects are
 * JSON-serialized so alert descriptions carry the payload instead of the
 * useless '[object Object]' that default stringification would produce.
 */
function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (error === null || error === undefined) {
    return 'Unknown error';
  }
  if (typeof error === 'object') {
    try {
      return JSON.stringify(error);
    } catch {
      return 'Unserializable error object';
    }
  }
  // Everything object-like is handled above, so only primitives reach here.
  return String(error as string | number | boolean | symbol | bigint);
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserNotificationPreference)
    private readonly preferencesRepository: Repository<UserNotificationPreference>,
    private readonly emailService: EmailService,
    private readonly i18nService: I18nService,
    private readonly realtimeService: NotificationsRealtimeService,
    private readonly pushNotificationService: PushNotificationService,
    @Inject(forwardRef(() => ErrorNotificationService))
    private readonly errorNotificationService: ErrorNotificationService,
    private readonly retryService: RetryService,
    private readonly auditService: AuditService,
  ) {}

  async notify(
    userId: string,
    title: string,
    message: string,
    type: string,
  ): Promise<Notification> {
    const payload = { userId, title, message, type };

    try {
      const delivery = await this.deliverWithRetry(
        'persist',
        payload,
        async () => {
          const notification = this.notificationRepository.create({
            userId,
            title,
            message,
            type,
          });
          return this.notificationRepository.save(notification);
        },
      );
      if (!delivery.ok) {
        throw delivery.error;
      }
      const saved = delivery.value;

      const preferences = await this.getUserPreferences(userId);
      if (this.shouldDeliverRealtime(preferences, type)) {
        // Best-effort: a failed/exhausted realtime emit must not fail the
        // notification as a whole, since it already persisted successfully
        // and the recipient can still see it on next fetch/poll.
        const realtimeDelivery = await this.deliverWithRetry(
          'realtime',
          payload,
          () => {
            this.realtimeService.emitToUser(userId, saved);
            return Promise.resolve();
          },
        );
        if (!realtimeDelivery.ok) {
          this.logger.debug(
            `Realtime notification delivery failed for ${userId}: ${realtimeDelivery.error.message}`,
          );
        }
      }

      if (this.shouldDeliverPush(preferences, type)) {
        // Best-effort for the same reason as realtime delivery above: the
        // notification already persisted, so a failed push send must not
        // fail the notification as a whole.
        const pushDelivery = await this.deliverWithRetry(
          'push',
          payload,
          () =>
            this.pushNotificationService.sendToUser(userId, {
              title,
              body: message,
              url: '/user/notifications',
            }),
        );
        if (!pushDelivery.ok) {
          this.logger.debug(
            `Push notification delivery failed for ${userId}: ${pushDelivery.error.message}`,
          );
        }
      }

      this.logger.log(`Notification sent to user ${userId}: ${title}`);
      return saved;
    } catch (error) {
      this.logger.error(
        `Failed to send notification "${title}" to user ${userId}`,
        error instanceof Error ? error.stack : String(error),
      );
      await this.alertNotificationFailure(userId, title, type, error);
      throw error;
    }
  }

  /**
   * Sends a notification email to a user, localized to their stored
   * {@link User.preferredLanguage} preference. No per-request `lang` signal
   * exists in this background flow, so the stored preference is the only
   * language source (see I18nService.resolveLanguage). Returns silently when
   * the user has no email on file (e.g. wallet-only sign-ups).
   */
  async sendEmailNotification(
    userId: string,
    subject: string,
    template: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'email', 'preferredLanguage'],
    });

    if (!user?.email) {
      this.logger.warn(
        `Skipping notification email for user ${userId}: no email on file`,
      );
      return;
    }

    const language = this.i18nService.resolveLanguage(
      undefined,
      user.preferredLanguage,
    );

    await this.emailService.sendNotificationEmail(
      user.email,
      subject,
      template,
      data,
      language,
    );
  }

  /**
   * Dispatches through the given channel using that channel's configured
   * retry/backoff policy (see notification-channel.policy.ts). When all
   * attempts are exhausted, the original payload is written to the audit
   * trail as a dead-letter record (queryable via the existing /audit
   * endpoints) rather than being silently dropped, and the error is
   * rethrown so the caller can decide whether the overall delivery failed.
   */
  private async deliverWithRetry<T>(
    channel: NotificationChannel,
    payload: Record<string, unknown>,
    fn: () => Promise<T>,
  ): Promise<Result<T, Error>> {
    try {
      const delivered = await this.retryService.execute(
        fn,
        NOTIFICATION_CHANNEL_RETRY_POLICY[channel],
        `NotificationsService:${channel}`,
      );
      return ok(delivered);
    } catch (error) {
      if (error instanceof MaxRetriesExceededError) {
        await this.deadLetter(channel, payload, error);
      }
      return err(
        error instanceof Error ? error : new Error(describeError(error)),
      );
    }
  }

  /**
   * Records an exhausted-retry delivery as a dead-letter audit entry
   * carrying the original payload, so failed sends are inspectable instead
   * of silently lost. This intentionally does not throw on its own
   * failure — losing an alert about a dropped notification must not also
   * take down the request that triggered it.
   */
  private async deadLetter(
    channel: NotificationChannel,
    payload: Record<string, unknown>,
    error: MaxRetriesExceededError,
  ): Promise<void> {
    try {
      await this.auditService.log({
        action: AuditAction.NOTIFICATION_DELIVERY_FAILED,
        entityType: 'Notification',
        entityId:
          typeof payload.userId === 'string' ? payload.userId : undefined,
        performedBy:
          typeof payload.userId === 'string' ? payload.userId : undefined,
        level: AuditLevel.ERROR,
        errorMessage: error.message,
        metadata: {
          channel,
          attempts: error.attempts,
          payload,
        },
      });
    } catch (deadLetterError) {
      this.logger.error(
        `Failed to record dead-lettered ${channel} notification`,
        deadLetterError instanceof Error
          ? deadLetterError.stack
          : String(deadLetterError),
      );
    }
  }

  private async alertNotificationFailure(
    userId: string,
    title: string,
    type: string,
    error: unknown,
  ): Promise<void> {
    const alert: AlertPayload = {
      status: 'firing',
      labels: {
        alertname: 'NotificationDeliveryFailed',
        notificationType: type,
        severity: 'warning',
      },
      annotations: {
        summary: `Notification "${title}" failed to send to user ${userId}`,
        description: describeError(error),
      },
      startsAt: new Date().toISOString(),
      generatorURL: `notifications/${userId}`,
    };

    try {
      await this.errorNotificationService.notifyAlert(
        alert,
        EscalationTier.TEAM,
      );
    } catch (notifyError) {
      this.logger.error(
        'Failed to send notification-failure alert',
        notifyError instanceof Error ? notifyError.stack : String(notifyError),
      );
    }
  }

  async getUserNotifications(
    userId: string,
    filters?: { isRead?: boolean; type?: string },
    page: number = 1,
    limit: number = 20,
  ) {
    PaginationUtils.validatePagination(page, limit);
    const query = this.notificationRepository
      .createQueryBuilder('notification')
      .where('notification.userId = :userId', { userId })
      .orderBy('notification.createdAt', 'DESC');

    if (filters?.isRead !== undefined) {
      query.andWhere('notification.isRead = :isRead', {
        isRead: filters.isRead,
      });
    }

    if (filters?.type) {
      query.andWhere('notification.type = :type', { type: filters.type });
    }

    query.skip(PaginationUtils.calculateOffset(page, limit)).take(limit);

    const [data, total] = await query.getManyAndCount();

    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.notificationRepository.count({
      where: {
        userId,
        isRead: false,
      },
    });
  }

  async markAsRead(
    notificationId: string,
    userId: string,
  ): Promise<Notification> {
    const notification = await this.notificationRepository.findOne({
      where: { id: notificationId, userId },
    });

    if (!notification) {
      throw new Error('Notification not found');
    }

    notification.isRead = true;
    return this.notificationRepository.save(notification);
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.notificationRepository.update(
      { userId, isRead: false },
      { isRead: true },
    );
  }

  async deleteNotification(
    notificationId: string,
    userId: string,
  ): Promise<void> {
    await this.notificationRepository.delete({
      id: notificationId,
      userId,
    });
  }

  async clearAll(userId: string): Promise<void> {
    await this.notificationRepository.delete({
      userId,
    });
  }

  private async getUserPreferences(userId: string): Promise<UserPreferences> {
    const record = await this.preferencesRepository.findOne({
      where: { userId },
    });

    if (!record) {
      return DEFAULT_NOTIFICATION_PREFERENCES;
    }

    const prefs = record.preferences;
    return {
      notifications: {
        email: {
          newPropertyMatches:
            prefs?.notifications?.email?.newPropertyMatches ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.email
              .newPropertyMatches,
          paymentReminders:
            prefs?.notifications?.email?.paymentReminders ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.email
              .paymentReminders,
          maintenanceUpdates:
            prefs?.notifications?.email?.maintenanceUpdates ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.email
              .maintenanceUpdates,
        },
        push: {
          newMessages:
            prefs?.notifications?.push?.newMessages ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.push.newMessages,
          criticalAlerts:
            prefs?.notifications?.push?.criticalAlerts ??
            DEFAULT_NOTIFICATION_PREFERENCES.notifications.push.criticalAlerts,
        },
        inAppSummary:
          prefs?.notifications?.inAppSummary ??
          DEFAULT_NOTIFICATION_PREFERENCES.notifications.inAppSummary,
      },
      appearanceTheme:
        prefs?.appearanceTheme ??
        DEFAULT_NOTIFICATION_PREFERENCES.appearanceTheme,
      language: prefs?.language ?? DEFAULT_NOTIFICATION_PREFERENCES.language,
      currency: prefs?.currency ?? DEFAULT_NOTIFICATION_PREFERENCES.currency,
    };
  }

  private shouldDeliverRealtime(
    preferences: UserPreferences,
    type: string,
  ): boolean {
    if (!preferences.notifications.inAppSummary) {
      return false;
    }

    const normalized = type.toLowerCase();

    if (
      normalized.includes('payment') &&
      !preferences.notifications.email.paymentReminders
    ) {
      return false;
    }

    if (
      (normalized.includes('maintenance') || normalized.includes('property')) &&
      !preferences.notifications.email.maintenanceUpdates
    ) {
      return false;
    }

    if (
      normalized.includes('message') &&
      !preferences.notifications.push.newMessages
    ) {
      return false;
    }

    return true;
  }

  /**
   * "Important events" per #2273: new messages and anything flagged as a
   * critical alert. Everything else is left to the in-app/email channels
   * rather than interrupting the user with a browser push.
   */
  private shouldDeliverPush(
    preferences: UserPreferences,
    type: string,
  ): boolean {
    const normalized = type.toLowerCase();

    if (normalized.includes('message')) {
      return preferences.notifications.push.newMessages;
    }

    if (normalized.includes('critical') || normalized.includes('urgent')) {
      return preferences.notifications.push.criticalAlerts;
    }

    return false;
  }
}
