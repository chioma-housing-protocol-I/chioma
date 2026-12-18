import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from '../payments/entities/payment.entity';
import { SubletBooking } from '../subletting/entities/sublet-booking.entity';
import { RentAgreement } from '../rent/entities/rent-contract.entity';
import { FinancialReportController } from './financial-report.controller';
import { FinancialReportService } from './financial-report.service';

@Module({
  imports: [TypeOrmModule.forFeature([Payment, SubletBooking, RentAgreement])],
  controllers: [FinancialReportController],
  providers: [FinancialReportService],
  exports: [FinancialReportService],
})
export class FinancialReportingModule {}
