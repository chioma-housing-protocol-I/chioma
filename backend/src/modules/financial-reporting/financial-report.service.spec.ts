import { BadRequestException } from '@nestjs/common';
import { FinancialReportService } from './financial-report.service';
import {
  FinancialReportFormat,
  FinancialReportType,
} from './dto/financial-report.dto';

describe('FinancialReportService', () => {
  const paymentRepository = { find: jest.fn() };
  const subletBookingRepository = { find: jest.fn() };
  const rentAgreementRepository = { find: jest.fn() };

  let service: FinancialReportService;

  const now = new Date();

  beforeEach(() => {
    jest.clearAllMocks();
    service = new FinancialReportService(
      paymentRepository as any,
      subletBookingRepository as any,
      rentAgreementRepository as any,
    );
  });

  describe('resolveRange', () => {
    it('clamps day-based windows to at most 365 days', () => {
      const range = service.resolveRange({ days: 999 });

      expect(range.days).toBe(365);
    });

    it('defaults to a 30 day window', () => {
      const range = service.resolveRange({});

      expect(range.days).toBe(30);
    });

    it('honours explicit start and end dates', () => {
      const range = service.resolveRange({
        startDate: '2026-01-01T00:00:00.000Z',
        endDate: '2026-01-04T00:00:00.000Z',
      });

      expect(range.days).toBe(4);
      expect(range.startDate.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    });

    it('rejects inverted windows', () => {
      expect(() =>
        service.resolveRange({
          startDate: '2026-02-01T00:00:00.000Z',
          endDate: '2026-01-01T00:00:00.000Z',
        }),
      ).toThrow(BadRequestException);
    });
  });

  describe('getRevenueSummary', () => {
    it('aggregates gross, fees, net, refunds and status mix', async () => {
      paymentRepository.find.mockResolvedValue([
        {
          id: 'p1',
          amount: 1000,
          transactionFee: 50,
          netAmount: 950,
          currency: 'NGN',
          status: 'completed',
          refundAmount: 0,
          paymentMethod: 'card',
          createdAt: now,
        },
        {
          id: 'p2',
          amount: 400,
          transactionFee: 0,
          netAmount: null,
          currency: 'NGN',
          status: 'pending',
          refundAmount: 0,
          paymentMethod: 'card',
          createdAt: now,
        },
        {
          id: 'p3',
          amount: 200,
          transactionFee: 0,
          netAmount: null,
          currency: 'NGN',
          status: 'failed',
          refundAmount: 0,
          paymentMethod: 'bank',
          createdAt: now,
        },
        {
          id: 'p4',
          amount: 150,
          transactionFee: 0,
          netAmount: null,
          currency: 'NGN',
          status: 'refunded',
          refundAmount: 150,
          paymentMethod: 'bank',
          createdAt: now,
        },
      ]);

      const range = service.resolveRange({ days: 30 });
      const summary = (await service.getRevenueSummary('user-1', range)) as any;

      expect(summary.summary.totalPayments).toBe(4);
      expect(summary.summary.grossAmount).toBe(1750);
      expect(summary.summary.completedGross).toBe(1000);
      expect(summary.summary.completedFees).toBe(50);
      expect(summary.summary.completedNet).toBe(950);
      expect(summary.summary.pendingAmount).toBe(400);
      expect(summary.summary.failedAmount).toBe(200);
      expect(summary.summary.refundedAmount).toBe(300);
      expect(summary.summary.collectionRate).toBe(25);
      expect(summary.currencies).toEqual([
        { currency: 'NGN', count: 4, grossAmount: 1750 },
      ]);
      expect(summary.trends.completedPaymentTrend).toHaveLength(30);

      expect(paymentRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId: 'user-1' }),
        }),
      );
    });

    it('returns zeroed totals when the user has no payments', async () => {
      paymentRepository.find.mockResolvedValue([]);

      const range = service.resolveRange({ days: 7 });
      const summary = (await service.getRevenueSummary('user-1', range)) as any;

      expect(summary.summary.totalPayments).toBe(0);
      expect(summary.summary.grossAmount).toBe(0);
      expect(summary.summary.collectionRate).toBe(0);
      expect(summary.currencies).toEqual([]);
    });
  });

  describe('getRentCollection', () => {
    it('splits in-window rent payments into collected and outstanding', async () => {
      rentAgreementRepository.find.mockResolvedValue([
        {
          id: 'agreement-1',
          agreementNumber: 'RA-0001',
          propertyId: 'prop-1',
          status: 'active',
          monthlyRent: 500000,
          securityDeposit: 100000,
          totalPaid: 500000,
          payments: [
            {
              amount: 500000,
              status: 'COMPLETED',
              createdAt: now,
            },
            {
              amount: 250000,
              status: 'PENDING',
              createdAt: now,
            },
            {
              amount: 999,
              status: 'COMPLETED',
              createdAt: new Date('2020-01-01T00:00:00.000Z'),
            },
          ],
        },
        {
          id: 'agreement-2',
          agreementNumber: 'RA-0002',
          propertyId: 'prop-2',
          status: 'active',
          monthlyRent: 300000,
          securityDeposit: 60000,
          totalPaid: 0,
          payments: [],
        },
      ]);

      const range = service.resolveRange({ days: 30 });
      const report = (await service.getRentCollection('user-1', range)) as any;

      expect(report.summary.agreements).toBe(2);
      expect(report.summary.collectedAmount).toBe(500000);
      expect(report.summary.outstandingAmount).toBe(250000);
      expect(report.summary.expectedMonthlyRent).toBe(800000);
      expect(report.summary.collectionRate).toBe(66.67);
      expect(report.perAgreement[0].paymentsInWindow).toBe(2);
      expect(report.perAgreement[0].collectedAmount).toBe(500000);
      expect(report.perAgreement[0].outstandingAmount).toBe(250000);
    });

    it('filters agreements by property when a propertyId is supplied', async () => {
      rentAgreementRepository.find.mockResolvedValue([]);

      await service.getRentCollection(
        'user-1',
        service.resolveRange({}),
        'prop-1',
      );

      expect(rentAgreementRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1', propertyId: 'prop-1' },
        }),
      );
    });
  });

  describe('getPlatformFees', () => {
    it('splits sublet booking value across platform, landlord and tenant', async () => {
      subletBookingRepository.find.mockResolvedValue([
        {
          id: 'b1',
          totalAmount: 100000,
          platformFee: 5000,
          landlordEarnings: 90000,
          tenantEarnings: 5000,
          payoutProcessed: true,
          createdAt: now,
        },
        {
          id: 'b2',
          totalAmount: 50000,
          platformFee: 3500,
          landlordEarnings: 45000,
          tenantEarnings: 1500,
          payoutProcessed: false,
          createdAt: now,
        },
      ]);

      const range = service.resolveRange({ days: 30 });
      const fees = (await service.getPlatformFees('user-1', range)) as any;

      expect(fees.summary.bookingCount).toBe(2);
      expect(fees.summary.grossBookingValue).toBe(150000);
      expect(fees.summary.platformFees).toBe(8500);
      expect(fees.summary.landlordEarnings).toBe(135000);
      expect(fees.summary.tenantEarnings).toBe(6500);
      expect(fees.summary.payoutsPending).toBe(1);
      expect(fees.summary.effectiveFeeRate).toBe(5.67);
    });
  });

  describe('generateReport', () => {
    it('composes every section for the comprehensive report type', async () => {
      paymentRepository.find.mockResolvedValue([]);
      rentAgreementRepository.find.mockResolvedValue([]);
      subletBookingRepository.find.mockResolvedValue([]);

      const report = (await service.generateReport('user-1', {
        reportType: FinancialReportType.COMPREHENSIVE,
      })) as any;

      expect(report.reportType).toBe(FinancialReportType.COMPREHENSIVE);
      expect(report.reportId).toContain('financial_comprehensive_');
      expect(Object.keys(report.data)).toEqual([
        'revenue',
        'rentCollection',
        'platformFees',
      ]);
      expect(report.range.days).toBe(30);
    });

    it('renders only the requested section for scoped report types', async () => {
      rentAgreementRepository.find.mockResolvedValue([]);

      const report = (await service.generateReport('user-1', {
        reportType: FinancialReportType.RENT_COLLECTION,
      })) as any;

      expect(report.reportType).toBe(FinancialReportType.RENT_COLLECTION);
      expect(report.data.summary).toBeDefined();
      expect(paymentRepository.find).not.toHaveBeenCalled();
    });
  });

  describe('exportReport', () => {
    beforeEach(() => {
      paymentRepository.find.mockResolvedValue([]);
      rentAgreementRepository.find.mockResolvedValue([]);
      subletBookingRepository.find.mockResolvedValue([]);
    });

    it('exports JSON by default', async () => {
      const file = await service.exportReport('user-1', {});

      expect(file.filename).toMatch(
        /^financial-report-comprehensive-.*\.json$/,
      );
      expect(file.contentType).toContain('application/json');
      expect(typeof file.body).toBe('string');
    });

    it('exports CSV with flattened metric rows', async () => {
      const file = await service.exportReport('user-1', {
        format: FinancialReportFormat.CSV,
      });

      expect(file.filename.endsWith('.csv')).toBe(true);
      expect(file.contentType).toContain('text/csv');
      expect(file.body).toContain('metric,value');
      expect(file.body).toContain('revenue.summary.totalPayments,0');
    });

    it('exports an XLSX workbook buffer', async () => {
      const file = await service.exportReport('user-1', {
        format: FinancialReportFormat.EXCEL,
      });

      expect(file.filename.endsWith('.xlsx')).toBe(true);
      expect(file.contentType).toContain('spreadsheetml.sheet');
      expect(Buffer.isBuffer(file.body)).toBe(true);
    });
  });
});
