import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { MessagingService } from './messaging.service';
import { Message } from './entities/message.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { Participant } from './entities/participant.entity';
import { MessageRead } from './entities/message-read.entity';

const ROOM = '11111111-1111-4111-8111-111111111111';
const ALICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

type Mocked<T> = { [K in keyof T]?: jest.Mock };

function build() {
  const messages: Mocked<Repository<Message>> = {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
    create: jest.fn((v) => v),
    save: jest.fn(),
  };
  const rooms: Mocked<Repository<ChatRoom>> = {
    exists: jest.fn(),
    update: jest.fn(),
  };
  const participants: Mocked<Repository<Participant>> = {
    exists: jest.fn(),
    find: jest.fn(),
  };
  const reads: Mocked<Repository<MessageRead>> = { upsert: jest.fn() };
  const usersRepo = { exists: jest.fn() };
  const dataSource = {
    getRepository: jest.fn(() => usersRepo),
    transaction: jest.fn(),
  };

  const service = new MessagingService(
    messages as unknown as Repository<Message>,
    rooms as unknown as Repository<ChatRoom>,
    participants as unknown as Repository<Participant>,
    reads as unknown as Repository<MessageRead>,
    dataSource as unknown as DataSource,
  );
  return { service, messages, rooms, participants, reads, usersRepo };
}

describe('MessagingService', () => {
  describe('assertParticipant', () => {
    it('passes for a member', async () => {
      const { service, participants } = build();
      participants.exists!.mockResolvedValue(true);
      await expect(
        service.assertParticipant(ROOM, ALICE),
      ).resolves.toBeUndefined();
    });

    it('404s for an unknown room', async () => {
      const { service, participants, rooms } = build();
      participants.exists!.mockResolvedValue(false);
      rooms.exists!.mockResolvedValue(false);
      await expect(
        service.assertParticipant(ROOM, ALICE),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('403s for a room the user is not in', async () => {
      const { service, participants, rooms } = build();
      participants.exists!.mockResolvedValue(false);
      rooms.exists!.mockResolvedValue(true);
      await expect(
        service.assertParticipant(ROOM, ALICE),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findOrCreateDirectRoom', () => {
    it('refuses a conversation with yourself', async () => {
      const { service } = build();
      await expect(
        service.findOrCreateDirectRoom(ALICE, ALICE),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('404s when the other user does not exist', async () => {
      const { service, usersRepo } = build();
      usersRepo.exists.mockResolvedValue(false);
      await expect(
        service.findOrCreateDirectRoom(ALICE, BOB),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getMessagesForRoom', () => {
    it('never reads messages for a non-member', async () => {
      const { service, participants, rooms, messages } = build();
      participants.exists!.mockResolvedValue(false);
      rooms.exists!.mockResolvedValue(true);
      await expect(
        service.getMessagesForRoom(ROOM, BOB),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(messages.find).not.toHaveBeenCalled();
    });

    it('returns messages oldest → newest', async () => {
      const { service, participants, messages } = build();
      participants.exists!.mockResolvedValue(true);
      const newer = {
        id: 'm2',
        roomId: ROOM,
        senderId: ALICE,
        content: 'second',
        createdAt: new Date('2026-01-02'),
        sender: null,
      };
      const older = {
        ...newer,
        id: 'm1',
        content: 'first',
        createdAt: new Date('2026-01-01'),
      };
      messages.find!.mockResolvedValue([newer, older]);

      const result = await service.getMessagesForRoom(ROOM, ALICE);
      expect(result.map((m) => m.id)).toEqual(['m1', 'm2']);
    });
  });

  describe('sendMessage', () => {
    it('rejects blank content before touching the database', async () => {
      const { service, participants } = build();
      await expect(
        service.sendMessage(ROOM, ALICE, '   '),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(participants.exists).not.toHaveBeenCalled();
    });

    it('refuses to post into a room the sender is not in', async () => {
      const { service, participants, rooms, messages } = build();
      participants.exists!.mockResolvedValue(false);
      rooms.exists!.mockResolvedValue(true);
      await expect(service.sendMessage(ROOM, BOB, 'hi')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(messages.save).not.toHaveBeenCalled();
    });

    it('stores trimmed content as the authenticated sender and marks it read for them', async () => {
      const { service, participants, messages, reads } = build();
      participants.exists!.mockResolvedValue(true);
      const createdAt = new Date('2026-01-03');
      messages.save!.mockResolvedValue({ id: 'm9', createdAt });
      messages.findOneOrFail!.mockResolvedValue({
        id: 'm9',
        roomId: ROOM,
        senderId: ALICE,
        content: 'hello',
        createdAt,
        sender: {
          id: ALICE,
          firstName: 'Alice',
          lastName: 'A',
          role: 'user',
          avatarUrl: null,
          email: 'secret@x.io',
        },
      });

      const result = await service.sendMessage(ROOM, ALICE, '  hello  ');

      expect(messages.create).toHaveBeenCalledWith({
        roomId: ROOM,
        senderId: ALICE,
        content: 'hello',
      });
      expect(reads.upsert).toHaveBeenCalledWith(
        { roomId: ROOM, userId: ALICE, readAt: createdAt },
        { conflictPaths: ['roomId', 'userId'] },
      );
      expect(result.sender).toEqual({
        id: ALICE,
        firstName: 'Alice',
        lastName: 'A',
        role: 'user',
        avatarUrl: null,
      });
      expect(JSON.stringify(result)).not.toContain('secret@x.io');
    });
  });

  describe('markRoomAsRead', () => {
    it('does nothing for an empty room', async () => {
      const { service, participants, messages, reads } = build();
      participants.exists!.mockResolvedValue(true);
      messages.findOne!.mockResolvedValue(null);
      await service.markRoomAsRead(ROOM, ALICE);
      expect(reads.upsert).not.toHaveBeenCalled();
    });
  });

  describe('listRoomsForUser', () => {
    it('returns [] without further queries when the user has no rooms', async () => {
      const { service, participants, rooms } = build();
      participants.find!.mockResolvedValue([]);
      await expect(service.listRoomsForUser(ALICE)).resolves.toEqual([]);
      expect(rooms.exists).not.toHaveBeenCalled();
    });
  });
});
