import { Test, TestingModule } from '@nestjs/testing';
import { MessagingService } from './messaging.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Message } from './entities/message.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { Participant } from './entities/participant.entity';
import { MessageRead } from './entities/message-read.entity';
import { EncryptionService } from '../../common/services/encryption.service';

const mockRepo = () => ({
  create: jest.fn(),
  save: jest.fn(),
  find: jest.fn(),
  findAndCount: jest.fn(),
});

// A lightweight stand-in for the real AES-256-GCM EncryptionService: wraps
// plaintext with a prefix so tests can assert content really is encrypted
// before it's persisted, and rejects anything without that prefix so
// decrypting a never-encrypted ("legacy") row exercises the real fallback
// path in MessagingService rather than always succeeding.
const mockEncryptionService = () => ({
  encrypt: jest.fn((plain: string) => Promise.resolve(`encrypted:${plain}`)),
  decrypt: jest.fn((cipher: string) =>
    cipher.startsWith('encrypted:')
      ? Promise.resolve(cipher.slice('encrypted:'.length))
      : Promise.reject(new Error('not ciphertext')),
  ),
});

describe('MessagingService', () => {
  let service: MessagingService;
  let messageRepo;
  let encryptionService: ReturnType<typeof mockEncryptionService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessagingService,
        { provide: getRepositoryToken(Message), useFactory: mockRepo },
        { provide: getRepositoryToken(ChatRoom), useFactory: mockRepo },
        { provide: getRepositoryToken(Participant), useFactory: mockRepo },
        { provide: getRepositoryToken(MessageRead), useFactory: mockRepo },
        { provide: EncryptionService, useFactory: mockEncryptionService },
      ],
    }).compile();

    service = module.get<MessagingService>(MessagingService);
    messageRepo = module.get(getRepositoryToken(Message));
    encryptionService = module.get(EncryptionService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should save a message', async () => {
    const data = { content: 'test' };
    messageRepo.create.mockReturnValue(data);
    messageRepo.save.mockResolvedValue(data);
    const result = await service.saveMessage(data);
    expect(result).toEqual(data);
  });

  it('should get history', async () => {
    const messages = [{ content: 'msg1' }, { content: 'msg2' }];
    messageRepo.find.mockResolvedValue(messages);
    const result = await service.getHistory('group1', 1, 2);
    expect(result).toEqual(messages);
  });

  describe('sendDirectMessage', () => {
    it('bridges two users into a room and posts a message', async () => {
      const room = {
        id: 7,
        participants: [{ userId: 1 }, { userId: 2 }],
      };
      jest.spyOn(service, 'findOrCreateRoom').mockResolvedValue(room as any);
      messageRepo.create.mockImplementation((input) => input);
      messageRepo.save.mockImplementation(async (input) => ({
        id: 99,
        ...input,
      }));

      const result = await service.sendDirectMessage('1', '2', 'hi there');

      expect(service.findOrCreateRoom).toHaveBeenCalledWith('1', '2');
      // Content is encrypted before it's ever handed to the repository —
      // never persisted in plaintext (#2284).
      expect(messageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          senderId: 1,
          receiverId: 2,
          content: 'encrypted:hi there',
          chatRoom: room,
          sender: { userId: 1 },
          receiver: { userId: 2 },
        }),
      );
      expect(result.room).toBe(room);
      expect(result.message.id).toBe(99);
      // The caller still gets plaintext back, not the stored ciphertext.
      expect(result.message.content).toBe('hi there');
    });
  });

  describe('message content encryption at rest (#2284)', () => {
    it('encrypts content before persisting and returns plaintext to the caller', async () => {
      messageRepo.create.mockImplementation((input) => input);
      messageRepo.save.mockImplementation((input) =>
        Promise.resolve({ id: 1, ...input }),
      );

      const result = await service.saveMessage({
        content: 'hello there',
        chatGroupId: 'group-1',
      });

      expect(encryptionService.encrypt).toHaveBeenCalledWith('hello there');
      expect(messageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ content: 'encrypted:hello there' }),
      );
      expect(messageRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ content: 'encrypted:hello there' }),
      );
      // The caller (e.g. the gateway, which emits this to connected
      // clients) sees the original plaintext, not what was stored.
      expect(result.content).toBe('hello there');
    });

    it('decrypts stored content when returning message history', async () => {
      messageRepo.find.mockResolvedValue([
        { id: 1, content: 'encrypted:hi' },
        { id: 2, content: 'encrypted:there' },
      ]);

      const result = await service.getHistory('group1', 1, 2);

      expect(result.map((m) => m.content)).toEqual(['hi', 'there']);
    });

    it('falls back to the stored value for a row that is not valid ciphertext (pre-encryption legacy data)', async () => {
      messageRepo.find.mockResolvedValue([
        { id: 1, content: 'plain legacy message' },
      ]);

      const result = await service.getHistory('group1', 1, 2);

      expect(result[0].content).toBe('plain legacy message');
    });

    it('decrypts stored content when listing a room page', async () => {
      messageRepo.findAndCount.mockResolvedValue([
        [{ id: 1, content: 'encrypted:room message' }],
        1,
      ]);

      const result = await service.getMessagesForRoom('7', 1, 50);

      expect(result.data[0].content).toBe('room message');
    });
  });
});
