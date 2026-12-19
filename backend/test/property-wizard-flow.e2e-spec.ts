/**
 * HTTP-level E2E test for the property-listing wizard flow (#2279):
 * start -> save a step -> publish, through real HTTP requests against the
 * actual controller.
 *
 * Existing coverage gap this fills: `property-wizard.integration.spec.ts`
 * and `property-wizard.service.spec.ts` both exercise
 * `PropertyWizardService` directly (no HTTP layer, no guards, no DTO
 * validation pipe), and `test/property-listing.e2e-spec.ts` - despite its
 * filename - never mounts a controller or makes an HTTP request either; it
 * only calls a mocked service directly. Nothing in the repo today drives
 * the wizard flow through actual `supertest` HTTP requests. This test does,
 * with `PropertyWizardService` mocked (so no database is needed) but
 * `JwtAuthGuard`/`RolesGuard` overridden rather than mocked away entirely,
 * so the route/guard wiring itself is exercised.
 */
import { Test, TestingModule } from '@nestjs/testing';
import {
  INestApplication,
  ValidationPipe,
  ExecutionContext,
} from '@nestjs/common';
import * as request from 'supertest';
import { PropertyWizardController } from '../src/modules/properties/property-wizard.controller';
import { PropertyWizardService } from '../src/modules/properties/property-wizard.service';
import { JwtAuthGuard } from '../src/modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../src/modules/auth/guards/roles.guard';
import { UserRole } from '../src/modules/users/entities/user.entity';

const mockUser = { id: 'admin-user-1', role: UserRole.ADMIN };

const mockWizardService = {
  start: jest.fn(),
  findDraft: jest.fn(),
  updateStep: jest.fn(),
  removeDraft: jest.fn(),
  publish: jest.fn(),
};

class AllowAuthenticatedGuard {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    req.user = mockUser;
    return true;
  }
}

class AllowAllRolesGuard {
  canActivate() {
    return true;
  }
}

describe('Property listing wizard flow (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [PropertyWizardController],
      providers: [
        { provide: PropertyWizardService, useValue: mockWizardService },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(AllowAuthenticatedGuard)
      .overrideGuard(RolesGuard)
      .useClass(AllowAllRolesGuard)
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

  beforeEach(() => jest.clearAllMocks());

  it('starts a draft, saves a step, then publishes it - all through real HTTP requests', async () => {
    const draftId = '11111111-1111-1111-1111-111111111111';

    mockWizardService.start.mockResolvedValue({
      id: draftId,
      landlordId: mockUser.id,
      completedSteps: [],
      data: {},
    });

    const startRes = await request(app.getHttpServer())
      .post('/property-listings/wizard/start')
      .expect(201);
    expect(startRes.body.id).toBe(draftId);
    expect(mockWizardService.start).toHaveBeenCalledWith(mockUser.id);

    mockWizardService.updateStep.mockResolvedValue({
      id: draftId,
      completedSteps: [1],
      data: { propertyType: 'apartment' },
    });

    const stepRes = await request(app.getHttpServer())
      .patch(`/property-listings/wizard/${draftId}/step`)
      .send({ step: 1, data: { propertyType: 'apartment' } })
      .expect(200);
    expect(stepRes.body.completedSteps).toEqual([1]);
    expect(mockWizardService.updateStep).toHaveBeenCalledWith(
      draftId,
      mockUser.id,
      1,
      { propertyType: 'apartment' },
    );

    mockWizardService.publish.mockResolvedValue({
      propertyListingId: 'property-123',
    });

    const publishRes = await request(app.getHttpServer())
      .post(`/property-listings/wizard/${draftId}/publish`)
      .expect(201);
    expect(publishRes.body.propertyListingId).toBe('property-123');
    expect(mockWizardService.publish).toHaveBeenCalledWith(
      draftId,
      mockUser.id,
    );
  });

  it('rejects a malformed draft id with a 400 before reaching the service', async () => {
    await request(app.getHttpServer())
      .get('/property-listings/wizard/not-a-uuid/draft')
      .expect(400);

    expect(mockWizardService.findDraft).not.toHaveBeenCalled();
  });

  it('propagates a NotFoundException from the service as a 404', async () => {
    const { NotFoundException } = await import('@nestjs/common');
    mockWizardService.findDraft.mockRejectedValue(
      new NotFoundException('Draft not found'),
    );

    await request(app.getHttpServer())
      .get(
        '/property-listings/wizard/11111111-1111-1111-1111-111111111111/draft',
      )
      .expect(404);
  });
});
