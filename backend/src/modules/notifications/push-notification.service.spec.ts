import * as webpush from 'web-push';
import { PushNotificationService } from './push-notification.service';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

describe('PushNotificationService', () => {
  const subscriptionRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((data: unknown) => data),
    delete: jest.fn(),
    find: jest.fn(),
  };

  const makeService = (config: Record<string, string | undefined>) => {
    const configService = {
      get: jest.fn((key: string) => config[key]),
    };
    return new PushNotificationService(
      configService as any,
      subscriptionRepo as any,
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('when VAPID keys are not configured', () => {
    it('does not call setVapidDetails and sendToUser is a no-op', async () => {
      const service = makeService({});

      await service.sendToUser('user-1', { title: 't', body: 'b' });

      expect(webpush.setVapidDetails).not.toHaveBeenCalled();
      expect(webpush.sendNotification).not.toHaveBeenCalled();
      expect(subscriptionRepo.find).not.toHaveBeenCalled();
    });

    it('getVapidPublicKey returns null', () => {
      const service = makeService({});
      expect(service.getVapidPublicKey()).toBeNull();
    });
  });

  describe('when VAPID keys are configured', () => {
    const config = {
      VAPID_PUBLIC_KEY: 'public-key',
      VAPID_PRIVATE_KEY: 'private-key',
      VAPID_SUBJECT: 'mailto:ops@example.com',
    };

    it('calls setVapidDetails once on construction', () => {
      makeService(config);
      expect(webpush.setVapidDetails).toHaveBeenCalledWith(
        'mailto:ops@example.com',
        'public-key',
        'private-key',
      );
    });

    it('sends to every subscription for the user', async () => {
      const service = makeService(config);
      subscriptionRepo.find.mockResolvedValue([
        {
          id: 'sub-1',
          userId: 'user-1',
          endpoint: 'e1',
          p256dh: 'p1',
          auth: 'a1',
        },
        {
          id: 'sub-2',
          userId: 'user-1',
          endpoint: 'e2',
          p256dh: 'p2',
          auth: 'a2',
        },
      ]);
      (webpush.sendNotification as jest.Mock).mockResolvedValue(undefined);

      await service.sendToUser('user-1', { title: 't', body: 'b' });

      expect(webpush.sendNotification).toHaveBeenCalledTimes(2);
    });

    it('removes the subscription on a 410 Gone response, without throwing', async () => {
      const service = makeService(config);
      subscriptionRepo.find.mockResolvedValue([
        {
          id: 'sub-1',
          userId: 'user-1',
          endpoint: 'e1',
          p256dh: 'p1',
          auth: 'a1',
        },
      ]);
      (webpush.sendNotification as jest.Mock).mockRejectedValue({
        statusCode: 410,
      });

      await expect(
        service.sendToUser('user-1', { title: 't', body: 'b' }),
      ).resolves.toBeUndefined();

      expect(subscriptionRepo.delete).toHaveBeenCalledWith({ id: 'sub-1' });
    });

    it('does not remove the subscription on a transient failure', async () => {
      const service = makeService(config);
      subscriptionRepo.find.mockResolvedValue([
        {
          id: 'sub-1',
          userId: 'user-1',
          endpoint: 'e1',
          p256dh: 'p1',
          auth: 'a1',
        },
      ]);
      (webpush.sendNotification as jest.Mock).mockRejectedValue({
        statusCode: 500,
      });

      await expect(
        service.sendToUser('user-1', { title: 't', body: 'b' }),
      ).resolves.toBeUndefined();

      expect(subscriptionRepo.delete).not.toHaveBeenCalled();
    });

    it('getVapidPublicKey returns the configured key', () => {
      const service = makeService(config);
      expect(service.getVapidPublicKey()).toBe('public-key');
    });

    describe('subscribe', () => {
      it('creates a new subscription when the endpoint is unknown', async () => {
        const service = makeService(config);
        subscriptionRepo.findOne.mockResolvedValue(null);

        await service.subscribe('user-1', {
          endpoint: 'e1',
          keys: { p256dh: 'p1', auth: 'a1' },
        });

        expect(subscriptionRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: 'user-1',
            endpoint: 'e1',
            p256dh: 'p1',
            auth: 'a1',
          }),
        );
        expect(subscriptionRepo.save).toHaveBeenCalled();
      });

      it('updates the existing row when the endpoint already has a subscription', async () => {
        const service = makeService(config);
        const existing = {
          id: 'sub-1',
          userId: 'old-user',
          endpoint: 'e1',
          p256dh: 'old',
          auth: 'old',
        };
        subscriptionRepo.findOne.mockResolvedValue(existing);

        await service.subscribe('user-1', {
          endpoint: 'e1',
          keys: { p256dh: 'p1', auth: 'a1' },
        });

        expect(subscriptionRepo.create).not.toHaveBeenCalled();
        expect(subscriptionRepo.save).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'sub-1',
            userId: 'user-1',
            p256dh: 'p1',
            auth: 'a1',
          }),
        );
      });
    });

    it('unsubscribe deletes by userId and endpoint', async () => {
      const service = makeService(config);

      await service.unsubscribe('user-1', 'e1');

      expect(subscriptionRepo.delete).toHaveBeenCalledWith({
        userId: 'user-1',
        endpoint: 'e1',
      });
    });
  });
});
