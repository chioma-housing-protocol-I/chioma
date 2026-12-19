import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class AdminRefundDecisionDto {
  @IsIn(['approve', 'reject'])
  action: 'approve' | 'reject';

  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  notes: string;
}
