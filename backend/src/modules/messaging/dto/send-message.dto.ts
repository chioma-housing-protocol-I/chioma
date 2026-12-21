import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

/** Upper bound on a single message's content length. */
export const MESSAGE_CONTENT_MAX_LENGTH = 4000;

/** REST body for POST /messaging/rooms/:roomId/messages. */
export class SendMessageBodyDto {
  @ApiProperty({ maxLength: MESSAGE_CONTENT_MAX_LENGTH })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(MESSAGE_CONTENT_MAX_LENGTH)
  content: string;
}

/** Socket payload for the `sendMessage` event. */
export class SendMessageDto extends SendMessageBodyDto {
  @ApiProperty()
  @IsUUID()
  roomId: string;

  @ApiPropertyOptional({
    description: 'Client-generated id echoed back to reconcile optimistic UI',
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  clientId?: string;
}
