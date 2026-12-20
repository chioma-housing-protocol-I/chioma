import { IsString, IsNotEmpty } from 'class-validator';

export class UnsubscribeFromPushDto {
  @IsString()
  @IsNotEmpty()
  endpoint: string;
}
