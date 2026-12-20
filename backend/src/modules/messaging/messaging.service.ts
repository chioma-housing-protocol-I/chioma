import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, MoreThan } from 'typeorm';
import { Message } from './entities/message.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { Participant } from './entities/participant.entity';
import { MessageRead } from './entities/message-read.entity';
import { v4 as uuid } from 'uuid';
import { PaginationUtils } from '../../common/utils';
import { UnreadCountResponseDto } from './dto/unread-count-response.dto';
import { EncryptionService } from '../../common/services/encryption.service';

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    @InjectRepository(Message)
    private messageRepository: Repository<Message>,
    @InjectRepository(ChatRoom)
    private chatRoomRepository: Repository<ChatRoom>,
    @InjectRepository(Participant)
    private participantRepository: Repository<Participant>,
    @InjectRepository(MessageRead)
    private messageReadRepository: Repository<MessageRead>,
    private encryptionService: EncryptionService,
  ) {}

  /**
   * Message content is encrypted at rest (AES-256-GCM, the project's shared
   * EncryptionService) so a database dump, backup, or read-replica compromise
   * never exposes conversation content in plaintext (#2284). This is
   * encryption-AT-REST, not true end-to-end encryption: the server still
   * holds the key and can decrypt, same trust model as this codebase's
   * existing MfaService.secretKey / Stellar key encryption. Genuine E2E —
   * where only the sender/receiver ever hold the decryption key and the
   * server never sees plaintext at all — needs client-side key generation
   * and a key-exchange protocol between participants, which is a frontend +
   * protocol design effort out of scope for this change; left as a follow-up.
   */
  private async decryptMessage(message: Message): Promise<Message> {
    try {
      message.content = await this.encryptionService.decrypt(message.content);
    } catch {
      // Not ciphertext we can decrypt — most likely a pre-encryption legacy
      // row. Leave content as-is rather than failing the whole read.
      this.logger.warn(
        `Message ${message.id} content was not valid ciphertext; returning as stored`,
      );
    }
    return message;
  }

  private async decryptMessages(messages: Message[]): Promise<Message[]> {
    return Promise.all(messages.map((m) => this.decryptMessage(m)));
  }

  // ── Legacy ───────────────────────────────────────────────────────────────

  async saveMessage(data: any): Promise<Message> {
    if (Array.isArray(data)) {
      throw new Error(
        'saveMessage expects a single message object, not an array',
      );
    }
    const plainContent: string = data.content;
    const encryptedContent = await this.encryptionService.encrypt(plainContent);
    const message = this.messageRepository.create({
      ...data,
      content: encryptedContent,
    });
    const saved = (await this.messageRepository.save(
      message,
    )) as unknown as Message;
    // Return the plaintext to the caller (e.g. the gateway emits this
    // straight to connected clients) rather than round-tripping a decrypt.
    saved.content = plainContent;
    return saved;
  }

  async getHistory(
    chatGroupId: string,
    page = 1,
    limit = 20,
  ): Promise<Message[]> {
    const messages = await this.messageRepository.find({
      where: { chatRoom: { chatGroupId } },
      order: { timestamp: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
      relations: ['sender', 'receiver'],
    });
    return this.decryptMessages(messages);
  }

  // ── Rooms ─────────────────────────────────────────────────────────────────

  async getRoomsForUser(userId: string, page = 1, limit = 20) {
    PaginationUtils.validatePagination(page, limit);

    // Resolve the paginated room ids first via a join-free query, then load
    // full relations for just that page — a direct skip/take on a query with
    // a one-to-many `messages` join would paginate joined rows, not rooms.
    const membershipQuery = this.chatRoomRepository
      .createQueryBuilder('room')
      .innerJoin('room.participants', 'p', 'p.userId = :userId', { userId });

    const total = await membershipQuery.getCount();

    const idRows = await membershipQuery
      .clone()
      .select('room.id', 'id')
      .orderBy('room.id', 'DESC')
      .skip(PaginationUtils.calculateOffset(page, limit))
      .take(limit)
      .getRawMany<{ id: number }>();
    const roomIds = idRows.map((r) => r.id);

    const rooms = roomIds.length
      ? await this.chatRoomRepository.find({
          where: { id: In(roomIds) },
          relations: ['participants', 'messages'],
          order: { id: 'DESC' },
        })
      : [];

    const data = await Promise.all(
      rooms.map(async (room) => {
        room.messages = await this.decryptMessages(room.messages ?? []);
        return room;
      }),
    );

    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async findOrCreateRoom(
    userId: string,
    participantId: string,
  ): Promise<ChatRoom> {
    // Look for an existing DM room between these two users
    const existing = await this.chatRoomRepository
      .createQueryBuilder('room')
      .innerJoin('room.participants', 'p1', 'p1.userId = :userId', { userId })
      .innerJoin('room.participants', 'p2', 'p2.userId = :participantId', {
        participantId,
      })
      .leftJoinAndSelect('room.participants', 'participants')
      .getOne();

    if (existing) return existing;

    // Create new room
    const room = this.chatRoomRepository.create({ chatGroupId: uuid() });
    const savedRoom = await this.chatRoomRepository.save(room);

    const p1 = this.participantRepository.create({
      userId: parseInt(userId, 10),
      chatRoom: savedRoom,
    });
    const p2 = this.participantRepository.create({
      userId: parseInt(participantId, 10),
      chatRoom: savedRoom,
    });
    await this.participantRepository.save([p1, p2]);

    return this.chatRoomRepository.findOne({
      where: { id: savedRoom.id },
      relations: ['participants'],
    }) as Promise<ChatRoom>;
  }

  /**
   * Bridge helper for other modules (e.g. inquiries): ensure a DM room exists
   * between two users and post a message from `senderUserId` into it. Returns
   * the room and the persisted message so callers can link the two parties'
   * conversation into the in-app messaging system instead of pushing them to
   * reply off-platform.
   */
  async sendDirectMessage(
    senderUserId: string,
    recipientUserId: string,
    content: string,
  ): Promise<{ room: ChatRoom; message: Message }> {
    const room = await this.findOrCreateRoom(senderUserId, recipientUserId);

    const senderNumericId = parseInt(senderUserId, 10);
    const recipientNumericId = parseInt(recipientUserId, 10);

    const encryptedContent = await this.encryptionService.encrypt(content);
    const sender = room.participants?.find((p) => p.userId === senderNumericId);
    const receiver = room.participants?.find(
      (p) => p.userId === recipientNumericId,
    );
    const message = this.messageRepository.create({
      senderId: senderNumericId,
      receiverId: recipientNumericId,
      content: encryptedContent,
      chatRoom: room,
      ...(sender !== undefined && { sender }),
      ...(receiver !== undefined && { receiver }),
    });

    const saved = await this.messageRepository.save(message);
    saved.content = content;
    return { room, message: saved };
  }

  // ── Messages ──────────────────────────────────────────────────────────────

  async getMessagesForRoom(roomId: string, page = 1, limit = 50) {
    PaginationUtils.validatePagination(page, limit);

    const [rawData, total] = await this.messageRepository.findAndCount({
      where: { chatRoom: { id: parseInt(roomId, 10) } },
      order: { timestamp: 'ASC' },
      skip: PaginationUtils.calculateOffset(page, limit),
      take: limit,
      relations: ['sender'],
    });
    const data = await this.decryptMessages(rawData);

    return PaginationUtils.buildPaginationResponse(data, total, page, limit);
  }

  async markRoomAsRead(roomId: string, userId: string): Promise<void> {
    const roomIdNum = parseInt(roomId, 10);
    const userIdNum = parseInt(userId, 10);

    // Verify room exists and user is a participant
    const room = await this.chatRoomRepository.findOne({
      where: { id: roomIdNum },
      relations: ['participants'],
    });

    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }

    const isParticipant = room.participants.some((p) => p.userId === userIdNum);
    if (!isParticipant) {
      throw new Error(`User ${userId} is not a participant in room ${roomId}`);
    }

    // Get the latest message timestamp in this room
    const latestMessage = await this.messageRepository.findOne({
      where: { chatRoom: { id: roomIdNum } },
      order: { timestamp: 'DESC' },
    });

    // If no messages exist, there's nothing to mark as read
    if (!latestMessage) {
      return;
    }

    // Upsert the read receipt
    const existingReceipt = await this.messageReadRepository.findOne({
      where: {
        userId: userIdNum,
        chatRoomId: roomIdNum,
      },
    });

    if (existingReceipt) {
      existingReceipt.readAt = latestMessage.timestamp;
      existingReceipt.updatedAt = new Date();
      await this.messageReadRepository.save(existingReceipt);
    } else {
      const receipt = this.messageReadRepository.create({
        userId: userIdNum,
        chatRoomId: roomIdNum,
        readAt: latestMessage.timestamp,
      });
      await this.messageReadRepository.save(receipt);
    }
  }

  async getUnreadCount(userId: string): Promise<UnreadCountResponseDto> {
    const userIdNum = parseInt(userId, 10);

    // Get all rooms the user is part of
    const rooms = await this.chatRoomRepository
      .createQueryBuilder('room')
      .innerJoin('room.participants', 'p', 'p.userId = :userId', {
        userId: userIdNum,
      })
      .getMany();

    const roomUnreadCounts = await Promise.all(
      rooms.map(async (room) => {
        // Get the read receipt for this room
        const receipt = await this.messageReadRepository.findOne({
          where: {
            userId: userIdNum,
            chatRoomId: room.id,
          },
        });

        let unreadCount = 0;

        if (receipt) {
          // Count messages newer than the read receipt
          unreadCount = await this.messageRepository.count({
            where: {
              chatRoom: { id: room.id },
              timestamp: MoreThan(receipt.readAt),
            },
          });
        } else {
          // No receipt means all messages are unread
          unreadCount = await this.messageRepository.count({
            where: {
              chatRoom: { id: room.id },
            },
          });
        }

        return {
          roomId: room.id,
          chatGroupId: room.chatGroupId,
          unreadCount,
        };
      }),
    );

    const totalUnread = roomUnreadCounts.reduce(
      (sum, room) => sum + room.unreadCount,
      0,
    );

    return {
      totalUnread,
      rooms: roomUnreadCounts,
    };
  }
}
