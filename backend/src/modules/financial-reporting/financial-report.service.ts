import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { Payment, PaymentStatus } from '../payments/entities/payment.entity';
import { SubletBooking } from '../subletting/entities/sublet-booking.entity';
import { RentAgreement } from '../rent/entities/rent-contract.entity';
import { PaymentStatus as RentPaymentStatus } from '../rent/entities/payment.entity';
import {
  FinancialReportFormat,
  FinancialReportQueryDto,
  FinancialReportType,
} from './dto/financial-report.dto';
import { Row, toCsv } from '../analytics/utils/csv-serializer';
import { toXlsx } from '../analytics/utils/excel-serializer';

export interface FinancialReportRange {
  startDate: Date;
  endDate: Date;
  days: number;
}

export interface FinancialReportFile {
  filename: string;
  contentType: string;
  body: string | Buffer;
}

/**
 * Financial reporting service (#2335).
 *
 * Aggregates the money flows the platform already records — payments
 * (`payments`), rent obligations (`rent_agreements` + `rent_payments`) and
 * sublet bookings (`sublet_bookings`) — into scoped financial reports that
 * can be rendered as JSON or downloaded as CSV/XLSX.
 *
 * Every query is scoped to the requesting user's own rows: payments by
 * `userId`, rent agreements by `userId`, sublet bookings by `landlordId`.
 */
@Injectable()
export class FinancialReportService {
  private readonly logger = new Logger(FinancialReportService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(SubletBooking)
    private readonly subletBookingRepository: Repository<SubletBooking>,
    @InjectRepository(RentAgreement)
    private readonly rentAgreementRepository: Repository<RentAgreement>,
  ) {}

  /** Resolve the reporting window from days or explicit start/end dates. */
  resolveRange(query: FinancialReportQueryDto): FinancialReportRange {
    const endDate = query.endDate ? new Date(query.endDate) : new Date();

    if (Number.isNaN(endDate.getTime())) {
      throw new BadRequestException('endDate must be a valid ISO-8601 date');
    }

    let startDate: Date | undefined = query.startDate
      ? new Date(query.startDate)
      : undefined;

    if (query.startDate && startDate && Number.isNaN(startDate.getTime())) {
      throw new BadRequestException('startDate must be a valid ISO-8601 date');
    }

    if (!startDate) {
      const days = this.normalizeDays(query.days);
      startDate = new Date(endDate);
      startDate.setDate(endDate.getDate() - (days - 1));
    }

    if (startDate > endDate) {
      throw new BadRequestException('startDate must precede endDate');
    }

    const days = Math.max(
      1,
      Math.floor((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1,
    );

    return { startDate, endDate, days };
  }

  /** Payment revenue, fees, refunds and status mix for the window. */
  async getRevenueSummary(
    userId: string,
    range: FinancialReportRange,
  ): Promise<Record<string, unknown>> {
    const payments = await this.paymentRepository.find({
      where: {
        userId,
        createdAt: Between(range.startDate, range.endDate),
      },
      select: [
        'id',
        'amount',
        'transactionFee',
        'netAmount',
        'currency',
        'status',
        'refundAmount',
        'paymentMethod',
        'createdAt',
      ],
      order: { createdAt: 'ASC' },
    });

    const completed = payments.filter(
      (payment) => payment.status === PaymentStatus.COMPLETED,
    );
    const pending = payments.filter(
      (payment) => payment.status === PaymentStatus.PENDING,
    );
    const failed = payments.filter(
      (payment) => payment.status === PaymentStatus.FAILED,
    );

    const grossAmount = this.sum(payments, (payment) => payment.amount);
    const completedGross = this.sum(completed, (payment) => payment.amount);
    const completedFees = this.sum(
      completed,
      (payment) => payment.transactionFee,
    );
    const completedNet = this.sum(
      completed,
      (payment) =>
        payment.netAmount ??
        this.toNumber(payment.amount) - this.toNumber(payment.transactionFee),
    );
    const refundedAmount =
      this.sum(payments, (payment) => payment.refundAmount) +
      this.sum(
        payments.filter((payment) => payment.status === PaymentStatus.REFUNDED),
        (payment) => payment.amount,
      );

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: range.startDate.toISOString(),
        endDate: range.endDate.toISOString(),
        days: range.days,
      },
      summary: {
        totalPayments: payments.length,
        grossAmount,
        completedPayments: completed.length,
        completedGross,
        completedFees,
        completedNet,
        pendingPayments: pending.length,
        pendingAmount: this.sum(pending, (payment) => payment.amount),
        failedPayments: failed.length,
        failedAmount: this.sum(failed, (payment) => payment.amount),
        refundedAmount,
        averageCompletedPayment: this.money(
          completedGross / Math.max(completed.length, 1),
        ),
        collectionRate: this.toPercent(completed.length, payments.length),
      },
      currencies: this.breakdownByCurrency(payments),
      trends: {
        completedPaymentTrend: this.buildCompletedPaymentTrend(
          completed,
          range,
        ),
        statusDistribution: this.buildStatusDistribution(payments),
        methodDistribution: this.buildMethodDistribution(payments),
      },
    };
  }

  /** Rent collection performance across the user's rent agreements. */
  async getRentCollection(
    userId: string,
    range: FinancialReportRange,
    propertyId?: string,
  ): Promise<Record<string, unknown>> {
    const agreements = await this.rentAgreementRepository.find({
      where: propertyId ? { userId, propertyId } : { userId },
      relations: ['payments'],
      order: { createdAt: 'ASC' },
    });

    const perAgreement = agreements.map((agreement) => {
      const inWindow = (agreement.payments ?? []).filter(
        (payment) =>
          payment.createdAt >= range.startDate &&
          payment.createdAt <= range.endDate,
      );
      const settled = inWindow.filter(
        (payment) => payment.status === RentPaymentStatus.COMPLETED,
      );
      const outstanding = inWindow.filter(
        (payment) => payment.status !== RentPaymentStatus.COMPLETED,
      );

      return {
        agreementId: agreement.id,
        agreementNumber: agreement.agreementNumber,
        propertyId: agreement.propertyId,
        status: agreement.status,
        monthlyRent: this.toNumber(agreement.monthlyRent),
        securityDeposit: this.toNumber(agreement.securityDeposit),
        totalPaidToDate: this.toNumber(agreement.totalPaid),
        paymentsInWindow: inWindow.length,
        collectedAmount: this.sum(settled, (payment) => payment.amount),
        outstandingAmount: this.sum(outstanding, (payment) => payment.amount),
      };
    });

    const collectedAmount = perAgreement.reduce(
      (sum, entry) => sum + entry.collectedAmount,
      0,
    );
    const outstandingAmount = perAgreement.reduce(
      (sum, entry) => sum + entry.outstandingAmount,
      0,
    );
    const expectedMonthlyRent = perAgreement.reduce(
      (sum, entry) => sum + entry.monthlyRent,
      0,
    );

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: range.startDate.toISOString(),
        endDate: range.endDate.toISOString(),
        days: range.days,
      },
      summary: {
        agreements: agreements.length,
        collectedAmount,
        outstandingAmount,
        expectedMonthlyRent,
        collectionRate: this.toPercent(
          collectedAmount,
          collectedAmount + outstandingAmount,
        ),
      },
      perAgreement,
    };
  }

  /** Sublet booking value split between platform, landlord and tenant. */
  async getPlatformFees(
    userId: string,
    range: FinancialReportRange,
  ): Promise<Record<string, unknown>> {
    const bookings = await this.subletBookingRepository.find({
      where: {
        landlordId: userId,
        createdAt: Between(range.startDate, range.endDate),
      },
      select: [
        'id',
        'totalAmount',
        'tenantEarnings',
        'landlordEarnings',
        'platformFee',
        'payoutProcessed',
        'createdAt',
      ],
      order: { createdAt: 'ASC' },
    });

    const grossBookingValue = this.sum(
      bookings,
      (booking) => booking.totalAmount,
    );
    const platformFees = this.sum(bookings, (booking) => booking.platformFee);

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: range.startDate.toISOString(),
        endDate: range.endDate.toISOString(),
        days: range.days,
      },
      summary: {
        bookingCount: bookings.length,
        grossBookingValue,
        platformFees,
        landlordEarnings: this.sum(
          bookings,
          (booking) => booking.landlordEarnings,
        ),
        tenantEarnings: this.sum(bookings, (booking) => booking.tenantEarnings),
        payoutsProcessed: bookings.filter((booking) => booking.payoutProcessed)
          .length,
        payoutsPending: bookings.filter((booking) => !booking.payoutProcessed)
          .length,
        effectiveFeeRate: this.toPercent(platformFees, grossBookingValue),
      },
    };
  }

  /** Assemble the requested report with an envelope describing it. */
  async generateReport(userId: string, query: FinancialReportQueryDto) {
    const reportType = query.reportType ?? FinancialReportType.COMPREHENSIVE;
    const format = query.format ?? FinancialReportFormat.JSON;
    const range = this.resolveRange(query);

    const data = await this.collectReportData(
      userId,
      reportType,
      range,
      query.propertyId,
    );

    this.logger.log(
      `Generated financial report [type=${reportType} user=${userId}]`,
    );

    return {
      reportId: `financial_${reportType}_${Date.now()}`,
      generatedAt: new Date().toISOString(),
      reportType,
      format,
      range: {
        startDate: range.startDate.toISOString(),
        endDate: range.endDate.toISOString(),
        days: range.days,
      },
      data,
    };
  }

  /** Render the requested report as a downloadable JSON/CSV/XLSX file. */
  async exportReport(
    userId: string,
    query: FinancialReportQueryDto,
  ): Promise<FinancialReportFile> {
    const reportType = query.reportType ?? FinancialReportType.COMPREHENSIVE;
    const format = query.format ?? FinancialReportFormat.JSON;
    const range = this.resolveRange(query);
    const data = await this.collectReportData(
      userId,
      reportType,
      range,
      query.propertyId,
    );
    const stamp = new Date().toISOString().slice(0, 10);
    const basename = `financial-report-${reportType}-${stamp}`;

    switch (format) {
      case FinancialReportFormat.CSV:
        return {
          filename: `${basename}.csv`,
          contentType: 'text/csv; charset=utf-8',
          body: toCsv(this.flatten(data)),
        };
      case FinancialReportFormat.EXCEL:
        return {
          filename: `${basename}.xlsx`,
          contentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          body: toXlsx(this.flatten(data), 'Financial Report'),
        };
      default:
        return {
          filename: `${basename}.json`,
          contentType: 'application/json; charset=utf-8',
          body: JSON.stringify(data, null, 2),
        };
    }
  }

  private async collectReportData(
    userId: string,
    reportType: FinancialReportType,
    range: FinancialReportRange,
    propertyId?: string,
  ): Promise<unknown> {
    switch (reportType) {
      case FinancialReportType.REVENUE_SUMMARY:
        return this.getRevenueSummary(userId, range);
      case FinancialReportType.RENT_COLLECTION:
        return this.getRentCollection(userId, range, propertyId);
      case FinancialReportType.PLATFORM_FEES:
        return this.getPlatformFees(userId, range);
      default:
        return {
          revenue: await this.getRevenueSummary(userId, range),
          rentCollection: await this.getRentCollection(
            userId,
            range,
            propertyId,
          ),
          platformFees: await this.getPlatformFees(userId, range),
        };
    }
  }

  /** Flatten nested report data into metric/value rows for CSV/XLSX. */
  flatten(data: unknown, prefix = '', rows: Row[] = []): Row[] {
    if (data !== null && typeof data === 'object' && !(data instanceof Date)) {
      Object.entries(data as Record<string, unknown>).forEach(([key, value]) =>
        this.flatten(value, prefix ? `${prefix}.${key}` : key, rows),
      );
    } else {
      rows.push({ metric: prefix, value: data });
    }
    return rows;
  }

  private normalizeDays(days?: number): number {
    if (days === undefined || days === null || !Number.isFinite(days)) {
      return 30;
    }
    return Math.min(365, Math.max(1, Math.floor(days)));
  }

  private toNumber(value: unknown): number {
    return Number(value ?? 0);
  }

  private money(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
  }

  private sum<T>(items: T[], pick: (item: T) => unknown): number {
    return this.money(
      items.reduce((total, item) => total + this.toNumber(pick(item)), 0),
    );
  }

  private toPercent(part: number, whole: number): number {
    if (whole === 0) {
      return 0;
    }
    return Number(((part / whole) * 100).toFixed(2));
  }

  private breakdownByCurrency(
    payments: Payment[],
  ): Array<{ currency: string; count: number; grossAmount: number }> {
    const totals = new Map<string, { count: number; grossAmount: number }>();
    payments.forEach((payment) => {
      const currency = payment.currency || 'UNKNOWN';
      const current = totals.get(currency) ?? { count: 0, grossAmount: 0 };
      current.count += 1;
      current.grossAmount += this.toNumber(payment.amount);
      totals.set(currency, current);
    });
    return Array.from(totals.entries()).map(([currency, entry]) => ({
      currency,
      count: entry.count,
      grossAmount: this.money(entry.grossAmount),
    }));
  }

  private buildCompletedPaymentTrend(
    completed: Payment[],
    range: FinancialReportRange,
  ) {
    const buckets = new Map<string, { count: number; amount: number }>();
    for (
      let day = new Date(range.startDate);
      day <= range.endDate;
      day.setDate(day.getDate() + 1)
    ) {
      buckets.set(day.toISOString().slice(0, 10), { count: 0, amount: 0 });
    }
    completed.forEach((payment) => {
      const key = payment.createdAt.toISOString().slice(0, 10);
      const current = buckets.get(key) ?? { count: 0, amount: 0 };
      current.count += 1;
      current.amount += this.toNumber(payment.amount);
      buckets.set(key, current);
    });
    return Array.from(buckets.entries()).map(([date, { count, amount }]) => ({
      date,
      count,
      amount: this.money(amount),
    }));
  }

  private buildStatusDistribution(payments: Payment[]) {
    const counts = new Map<string, number>();
    payments.forEach((payment) => {
      const status = payment.status || 'unknown';
      counts.set(status, (counts.get(status) ?? 0) + 1);
    });
    return Array.from(counts.entries()).map(([status, count]) => ({
      status,
      count,
      percentage: this.toPercent(count, payments.length),
    }));
  }

  private buildMethodDistribution(payments: Payment[]) {
    const counts = new Map<string, number>();
    payments.forEach((payment) => {
      const method = payment.paymentMethod || 'unknown';
      counts.set(method, (counts.get(method) ?? 0) + 1);
    });
    return Array.from(counts.entries()).map(([method, count]) => ({
      method,
      count,
      percentage: this.toPercent(count, payments.length),
    }));
  }
}
