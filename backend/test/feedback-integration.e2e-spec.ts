/**
 * Integration tests: feedback submission and admin triage (#2278).
 * Covers the public submission endpoint and the admin list/detail/status
 * endpoints, including guard enforcement (auth + roles) on the admin
 * surface and validation on the public one.
 */
process.env.NODE_ENV = 'test';

import { Test, TestingModule } from '@nestjs/testing';
import {
  INestApplication,
  ValidationPipe,
  ExecutionContext,
} from '@nestjs/common';
import * as request from 'supertest';
import { FeedbackController } from '../src/modules/feedback/feedback.controller';
import { AdminFeedbackController } from '../src/modules/feedback/admin-feedback.controller';
import { FeedbackService } from '../src/modules/feedback/feedback.service';
import { RateLimitGuard } from '../src/modules/rate-limiting';
import { JwtAuthGuard } from '../src/modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../src/modules/auth/guards/roles.guard';
import { IpAccessControlGuard } from '../src/modules/auth/guards/ip-access-control.guard';
import { AuditLogInterceptor } from '../src/modules/audit/interceptors/audit-log.interceptor';
import { UserRole } from '../src/modules/users/entities/user.entity';
import {
  FeedbackStatus,
  FeedbackType,
} from '../src/modules/feedback/entities/feedback.entity';

// ─── Mocks ──────────────────────────────────────────────────────────────────

const mockFeedbackService = {
  submit: jest.fn(),
  findAllForAdmin: jest.fn(),
  findOneForAdmin: jest.fn(),
  updateStatus: jest.fn(),
};

const mockAuditInterceptor = {
  intercept: (_ctx: ExecutionContext, next: any) => next.handle(),
};

let currentAdminUser: { id: string; role: UserRole } | null = {
  id: 'admin-1',
  role: UserRole.ADMIN,
};

class AllowGuard {
  canActivate(context: ExecutionContext) {
    if (!currentAdminUser) return false;
    const req = context.switchToHttp().getRequest();
    req.user = currentAdminUser;
    return true;
  }
}

class RolesCheckGuard {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    return (
      req.user?.role === UserRole.ADMIN ||
      req.user?.role === UserRole.SUPER_ADMIN
    );
  }
}

describe('Feedback Integration', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [FeedbackController, AdminFeedbackController],
      providers: [{ provide: FeedbackService, useValue: mockFeedbackService }],
    })
      .overrideGuard(RateLimitGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(JwtAuthGuard)
      .useClass(AllowGuard)
      .overrideGuard(RolesGuard)
      .useClass(RolesCheckGuard)
      .overrideGuard(IpAccessControlGuard)
      .useValue({ canActivate: () => true })
      .overrideInterceptor(AuditLogInterceptor)
      .useValue(mockAuditInterceptor)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    currentAdminUser = { id: 'admin-1', role: UserRole.ADMIN };
  });

  describe('POST /feedback', () => {
    it('submits feedback and returns the created id', async () => {
      mockFeedbackService.submit.mockResolvedValue({ id: 'fb-1' });

      const res = await request(app.getHttpServer())
        .post('/feedback')
        .send({ message: 'Please add webhook support for agreements.' })
        .expect(201);

      expect(res.body).toEqual({ id: 'fb-1' });
      expect(mockFeedbackService.submit).toHaveBeenCalledWith(
        { message: 'Please add webhook support for agreements.' },
        undefined,
      );
    });

    it('rejects a message shorter than the minimum length', async () => {
      await request(app.getHttpServer())
        .post('/feedback')
        .send({ message: 'short' })
        .expect(400);

      expect(mockFeedbackService.submit).not.toHaveBeenCalled();
    });

    it('rejects an invalid feedback type', async () => {
      await request(app.getHttpServer())
        .post('/feedback')
        .send({
          message: 'A valid length message for testing.',
          type: 'not-a-real-type',
        })
        .expect(400);
    });

    it('rejects an invalid email format when provided', async () => {
      await request(app.getHttpServer())
        .post('/feedback')
        .send({
          message: 'A valid length message for testing.',
          email: 'not-an-email',
        })
        .expect(400);
    });

    it('accepts an optional valid type and email', async () => {
      mockFeedbackService.submit.mockResolvedValue({ id: 'fb-2' });

      await request(app.getHttpServer())
        .post('/feedback')
        .send({
          message: 'A valid length message for testing.',
          type: FeedbackType.BUG,
          email: 'reporter@example.com',
        })
        .expect(201);

      expect(mockFeedbackService.submit).toHaveBeenCalledWith(
        {
          message: 'A valid length message for testing.',
          type: FeedbackType.BUG,
          email: 'reporter@example.com',
        },
        undefined,
      );
    });
  });

  describe('GET /admin/feedback', () => {
    it('rejects an unauthenticated request', async () => {
      currentAdminUser = null;

      await request(app.getHttpServer()).get('/admin/feedback').expect(403);

      expect(mockFeedbackService.findAllForAdmin).not.toHaveBeenCalled();
    });

    it('rejects a non-admin user', async () => {
      currentAdminUser = { id: 'user-1', role: UserRole.USER };

      await request(app.getHttpServer()).get('/admin/feedback').expect(403);

      expect(mockFeedbackService.findAllForAdmin).not.toHaveBeenCalled();
    });

    it('returns paginated feedback for an admin', async () => {
      mockFeedbackService.findAllForAdmin.mockResolvedValue({
        data: [{ id: 'fb-1', status: FeedbackStatus.NEW }],
        total: 1,
        page: 1,
        limit: 20,
      });

      const res = await request(app.getHttpServer())
        .get('/admin/feedback')
        .query({ status: FeedbackStatus.NEW, page: 1, limit: 20 })
        .expect(200);

      expect(res.body.data).toHaveLength(1);
      expect(mockFeedbackService.findAllForAdmin).toHaveBeenCalledWith(
        expect.objectContaining({
          status: FeedbackStatus.NEW,
          page: 1,
          limit: 20,
        }),
      );
    });

    it('rejects a limit above the allowed maximum', async () => {
      await request(app.getHttpServer())
        .get('/admin/feedback')
        .query({ limit: 500 })
        .expect(400);
    });
  });

  describe('GET /admin/feedback/:id', () => {
    it('returns feedback detail for a valid id', async () => {
      mockFeedbackService.findOneForAdmin.mockResolvedValue({
        id: '11111111-1111-4111-8111-111111111111',
        message: 'Great app!',
      });

      await request(app.getHttpServer())
        .get('/admin/feedback/11111111-1111-4111-8111-111111111111')
        .expect(200);
    });

    it('rejects a non-UUID id', async () => {
      await request(app.getHttpServer())
        .get('/admin/feedback/not-a-uuid')
        .expect(400);

      expect(mockFeedbackService.findOneForAdmin).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /admin/feedback/:id', () => {
    it('updates triage status for a valid id and status', async () => {
      mockFeedbackService.updateStatus.mockResolvedValue({
        id: '11111111-1111-4111-8111-111111111111',
        status: FeedbackStatus.ACTIONED,
      });

      const res = await request(app.getHttpServer())
        .patch('/admin/feedback/11111111-1111-4111-8111-111111111111')
        .send({ status: FeedbackStatus.ACTIONED })
        .expect(200);

      expect(res.body.status).toBe(FeedbackStatus.ACTIONED);
      expect(mockFeedbackService.updateStatus).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        FeedbackStatus.ACTIONED,
        'admin-1',
      );
    });

    it('rejects an invalid status value', async () => {
      await request(app.getHttpServer())
        .patch('/admin/feedback/11111111-1111-4111-8111-111111111111')
        .send({ status: 'not-a-real-status' })
        .expect(400);

      expect(mockFeedbackService.updateStatus).not.toHaveBeenCalled();
    });
  });
});
