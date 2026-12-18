import { FinancialReportController } from './financial-report.controller';
import {
  FinancialReportFormat,
  FinancialReportType,
} from './dto/financial-report.dto';

describe('FinancialReportController', () => {
  const reportService = {
    generateReport: jest.fn(),
    exportReport: jest.fn(),
    resolveRange: jest.fn(),
    getRevenueSummary: jest.fn(),
    getRentCollection: jest.fn(),
    getPlatformFees: jest.fn(),
  };

  let controller: FinancialReportController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new FinancialReportController(reportService as any);
  });

  it('delegates summary generation to the report service', async () => {
    reportService.generateReport.mockResolvedValue({ reportId: 'r1' });

    const result = await controller.getReport({ id: 'user-1' } as any, {
      reportType: FinancialReportType.REVENUE_SUMMARY,
    });

    expect(result).toEqual({ reportId: 'r1' });
    expect(reportService.generateReport).toHaveBeenCalledWith('user-1', {
      reportType: FinancialReportType.REVENUE_SUMMARY,
    });
  });

  it('streams the exported file with download headers', async () => {
    reportService.exportReport.mockResolvedValue({
      filename: 'financial-report.csv',
      contentType: 'text/csv; charset=utf-8',
      body: 'metric,value',
    });

    const headers: Record<string, string> = {};
    let sent: unknown;
    const res = {
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
      send: (body: unknown) => {
        sent = body;
      },
    } as any;

    await controller.exportReport(
      { id: 'user-2' } as any,
      { format: FinancialReportFormat.CSV },
      res,
    );

    expect(reportService.exportReport).toHaveBeenCalledWith('user-2', {
      format: FinancialReportFormat.CSV,
    });
    expect(headers['Content-Type']).toBe('text/csv; charset=utf-8');
    expect(headers['Content-Disposition']).toBe(
      'attachment; filename="financial-report.csv"',
    );
    expect(sent).toBe('metric,value');
  });

  it('resolves the window before returning scoped sections', async () => {
    reportService.resolveRange.mockReturnValue({
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-01-02T00:00:00.000Z'),
      days: 2,
    });
    reportService.getRevenueSummary.mockResolvedValue({ summary: {} });
    reportService.getRentCollection.mockResolvedValue({ summary: {} });
    reportService.getPlatformFees.mockResolvedValue({ summary: {} });

    const query = { days: 2 };

    await controller.getRevenueSummary({ id: 'user-3' } as any, query);
    await controller.getRentCollection({ id: 'user-3' } as any, query);
    await controller.getPlatformFees({ id: 'user-3' } as any, query);

    expect(reportService.getRevenueSummary).toHaveBeenCalledTimes(1);
    expect(reportService.getRentCollection).toHaveBeenCalledTimes(1);
    expect(reportService.getPlatformFees).toHaveBeenCalledTimes(1);
  });
});
