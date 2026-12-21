import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/** The caller is always the authenticated user; only the other party is sent. */
export class CreateRoomDto {
  @ApiProperty({
    description: "The other participant's user id",
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  participantId: string;
}
