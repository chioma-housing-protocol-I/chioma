import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateRoomDto } from './create-room.dto';
import { RoomIdParamsDto } from './room-id-params.dto';
import { PaginationQueryDto, MESSAGING_LIST_MAX_LIMIT } from './pagination.dto';
import {
  SendMessageBodyDto,
  SendMessageDto,
  MESSAGE_CONTENT_MAX_LENGTH,
} from './send-message.dto';

const UUID = '123e4567-e89b-12d3-a456-426614174000';

async function errorsFor<T extends object>(
  cls: new () => T,
  input: unknown,
): Promise<number> {
  const dto = plainToInstance(cls, input);
  const errors = await validate(dto as object);
  return errors.length;
}

describe('CreateRoomDto', () => {
  it('accepts a UUID participantId', async () => {
    expect(await errorsFor(CreateRoomDto, { participantId: UUID })).toBe(0);
  });

  it('rejects numeric or missing ids', async () => {
    expect(
      await errorsFor(CreateRoomDto, { participantId: '2' }),
    ).toBeGreaterThan(0);
    expect(await errorsFor(CreateRoomDto, {})).toBeGreaterThan(0);
  });
});

describe('RoomIdParamsDto', () => {
  it('accepts a UUID', async () => {
    expect(await errorsFor(RoomIdParamsDto, { roomId: UUID })).toBe(0);
  });

  it('rejects anything else', async () => {
    expect(await errorsFor(RoomIdParamsDto, { roomId: '1' })).toBeGreaterThan(
      0,
    );
  });
});

describe('PaginationQueryDto', () => {
  it('accepts valid page/limit and coerces them to numbers', async () => {
    const dto = plainToInstance(PaginationQueryDto, { page: '2', limit: '10' });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(10);
  });

  it('allows omitting page/limit entirely', async () => {
    expect(await errorsFor(PaginationQueryDto, {})).toBe(0);
  });

  it('rejects a limit above the configured maximum', async () => {
    expect(
      await errorsFor(PaginationQueryDto, {
        limit: MESSAGING_LIST_MAX_LIMIT + 1,
      }),
    ).toBeGreaterThan(0);
  });

  it('rejects a page below 1', async () => {
    expect(await errorsFor(PaginationQueryDto, { page: 0 })).toBeGreaterThan(0);
  });
});

describe('SendMessageBodyDto', () => {
  it('trims content and accepts a normal message', async () => {
    const dto = plainToInstance(SendMessageBodyDto, { content: '  hi  ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.content).toBe('hi');
  });

  it('rejects whitespace-only content', async () => {
    expect(
      await errorsFor(SendMessageBodyDto, { content: '   ' }),
    ).toBeGreaterThan(0);
  });

  it('rejects content over the max length', async () => {
    expect(
      await errorsFor(SendMessageBodyDto, {
        content: 'x'.repeat(MESSAGE_CONTENT_MAX_LENGTH + 1),
      }),
    ).toBeGreaterThan(0);
  });
});

describe('SendMessageDto', () => {
  it('requires a UUID roomId', async () => {
    expect(
      await errorsFor(SendMessageDto, { roomId: UUID, content: 'hi' }),
    ).toBe(0);
    expect(
      await errorsFor(SendMessageDto, { roomId: 'x', content: 'hi' }),
    ).toBeGreaterThan(0);
  });

  it('bounds the optional clientId', async () => {
    expect(
      await errorsFor(SendMessageDto, {
        roomId: UUID,
        content: 'hi',
        clientId: 'c'.repeat(65),
      }),
    ).toBeGreaterThan(0);
  });
});
