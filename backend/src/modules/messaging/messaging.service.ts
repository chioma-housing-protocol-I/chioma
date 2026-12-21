import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { Message } from './entities/message.entity';
import { MessageRead } from './entities/message-read.entity';
import { Participant } from './entities/participant.entity';
import { UnreadCountResponseDto } from './dto/unread-count-response.dto';

/** Public profile of a chat participant. Deliberately excludes email/PII. */
export interface ChatUserView {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
  avatarUrl: string | null;
}

export interface ChatParticipantView {
  id: string;
  userId: string;
  roomId: string;
  joinedAt: string;
  user: ChatUserView | null;
}

export interface ChatMessageView {
  id: string;
  roomId: string;
  senderId: string | null;
  content: string;
  createdAt: string;
  sender: ChatUserView | null;
}

export interface ChatRoomView {
  id: string;
  name: string | null;
  participants: ChatParticipantView[];
  lastMessage: ChatMessageView | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}

const MAX_ROOMS_PER_LIST = 200;

@Injectable()
export class MessagingService {
  constructor(
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
    @InjectRepository(ChatRoom)
    private readonly chatRoomRepository: Repository<ChatRoom>,
    @InjectRepository(Participant)
    private readonly participantRepository: Repository<Participant>,
    @InjectRepository(MessageRead)
    private readonly messageReadRepository: Repository<MessageRead>,
    private readonly dataSource: DataSource,
  ) {}

  // ── Access control ─────────────────────────────────────────────────────────

  async isParticipant(roomId: string, userId: string): Promise<boolean> {
    return this.participantRepository.exists({ where: { roomId, userId } });
  }

  /** Throws 404 for unknown rooms and 403 for rooms the user is not in. */
  async assertParticipant(roomId: string, userId: string): Promise<void> {
    if (await this.isParticipant(roomId, userId)) return;
    const roomExists = await this.chatRoomRepository.exists({
      where: { id: roomId },
    });
    if (!roomExists) throw new NotFoundException('Conversation not found');
    throw new ForbiddenException('You are not part of this conversation');
  }

  async getParticipantUserIds(roomId: string): Promise<string[]> {
    const rows = await this.participantRepository.find({
      where: { roomId },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  // ── Rooms ──────────────────────────────────────────────────────────────────

  async listRoomsForUser(userId: string): Promise<ChatRoomView[]> {
    const memberships = await this.participantRepository.find({
      where: { userId },
      select: { roomId: true },
      take: MAX_ROOMS_PER_LIST,
    });
    const roomIds = memberships.map((m) => m.roomId);
    if (roomIds.length === 0) return [];

    const rooms = await this.chatRoomRepository.find({
      where: { id: In(roomIds) },
      relations: { participants: { user: true } },
    });

    const [lastMessages, unread] = await Promise.all([
      this.getLastMessages(roomIds),
      this.getUnreadByRoom(userId, roomIds),
    ]);

    return rooms
      .map((room) =>
        this.toRoomView(
          room,
          lastMessages.get(room.id) ?? null,
          unread.get(room.id) ?? 0,
        ),
      )
      .sort((a, b) => {
        const at = a.lastMessage?.createdAt ?? a.createdAt;
        const bt = b.lastMessage?.createdAt ?? b.createdAt;
        return bt.localeCompare(at);
      });
  }

  async getRoomForUser(roomId: string, userId: string): Promise<ChatRoomView> {
    await this.assertParticipant(roomId, userId);
    const room = await this.chatRoomRepository.findOneOrFail({
      where: { id: roomId },
      relations: { participants: { user: true } },
    });
    const [lastMessages, unread] = await Promise.all([
      this.getLastMessages([roomId]),
      this.getUnreadByRoom(userId, [roomId]),
    ]);
    return this.toRoomView(
      room,
      lastMessages.get(roomId) ?? null,
      unread.get(roomId) ?? 0,
    );
  }

  /** Returns the existing 1:1 room between two users, or creates it. */
  async findOrCreateDirectRoom(
    userId: string,
    participantId: string,
  ): Promise<ChatRoomView> {
    if (userId === participantId) {
      throw new BadRequestException(
        'You cannot start a conversation with yourself',
      );
    }

    const otherExists = await this.dataSource
      .getRepository(User)
      .exists({ where: { id: participantId } });
    if (!otherExists) throw new NotFoundException('User not found');

    const existing = await this.chatRoomRepository
      .createQueryBuilder('room')
      .innerJoin('room.participants', 'p1', 'p1.user_id = :userId', { userId })
      .innerJoin('room.participants', 'p2', 'p2.user_id = :participantId', {
        participantId,
      })
      .where(
        '(SELECT COUNT(*) FROM chat_participants cp WHERE cp.room_id = room.id) = 2',
      )
      .getOne();

    if (existing) return this.getRoomForUser(existing.id, userId);

    const roomId = await this.dataSource.transaction(async (manager) => {
      const room = await manager.save(manager.create(ChatRoom, { name: null }));
      await manager.save([
        manager.create(Participant, { roomId: room.id, userId }),
        manager.create(Participant, { roomId: room.id, userId: participantId }),
      ]);
      return room.id;
    });

    return this.getRoomForUser(roomId, userId);
  }

  // ── Messages ───────────────────────────────────────────────────────────────

  async getMessagesForRoom(
    roomId: string,
    userId: string,
    page = 1,
    limit = 50,
  ): Promise<ChatMessageView[]> {
    await this.assertParticipant(roomId, userId);

    // Newest page first from the DB, returned oldest → newest for display.
    const rows = await this.messageRepository.find({
      where: { roomId },
      relations: { sender: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return rows.reverse().map((m) => this.toMessageView(m));
  }

  async sendMessage(
    roomId: string,
    senderId: string,
    content: string,
  ): Promise<ChatMessageView> {
    const trimmed = content.trim();
    if (!trimmed) throw new BadRequestException('Message cannot be empty');

    await this.assertParticipant(roomId, senderId);

    const saved = await this.messageRepository.save(
      this.messageRepository.create({ roomId, senderId, content: trimmed }),
    );
    await this.chatRoomRepository.update(roomId, { updatedAt: new Date() });

    // The sender has, by definition, read everything up to their own message.
    await this.upsertReadReceipt(roomId, senderId, saved.createdAt);

    const withSender = await this.messageRepository.findOneOrFail({
      where: { id: saved.id },
      relations: { sender: true },
    });
    return this.toMessageView(withSender);
  }

  /**
   * Bridge for other modules (e.g. inquiries): ensure a 1:1 room exists and
   * post a message from `senderUserId` into it.
   */
  async sendDirectMessage(
    senderUserId: string,
    recipientUserId: string,
    content: string,
  ): Promise<{ room: ChatRoomView; message: ChatMessageView }> {
    const room = await this.findOrCreateDirectRoom(
      senderUserId,
      recipientUserId,
    );
    const message = await this.sendMessage(room.id, senderUserId, content);
    return { room, message };
  }

  // ── Read receipts ──────────────────────────────────────────────────────────

  async markRoomAsRead(roomId: string, userId: string): Promise<void> {
    await this.assertParticipant(roomId, userId);
    const latest = await this.messageRepository.findOne({
      where: { roomId },
      order: { createdAt: 'DESC' },
      select: { id: true, createdAt: true },
    });
    if (!latest) return;
    await this.upsertReadReceipt(roomId, userId, latest.createdAt);
  }

  async getUnreadCount(userId: string): Promise<UnreadCountResponseDto> {
    const memberships = await this.participantRepository.find({
      where: { userId },
      select: { roomId: true },
    });
    const roomIds = memberships.map((m) => m.roomId);
    const unread = await this.getUnreadByRoom(userId, roomIds);
    const rooms = roomIds.map((roomId) => ({
      roomId,
      unreadCount: unread.get(roomId) ?? 0,
    }));
    return {
      totalUnread: rooms.reduce((sum, r) => sum + r.unreadCount, 0),
      rooms,
    };
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  private async upsertReadReceipt(
    roomId: string,
    userId: string,
    readAt: Date,
  ): Promise<void> {
    await this.messageReadRepository.upsert(
      { roomId, userId, readAt },
      { conflictPaths: ['roomId', 'userId'] },
    );
  }

  private async getLastMessages(
    roomIds: string[],
  ): Promise<Map<string, ChatMessageView>> {
    const result = new Map<string, ChatMessageView>();
    if (roomIds.length === 0) return result;

    const latestIds: Array<{ id: string }> = await this.messageRepository
      .createQueryBuilder('m')
      .select('DISTINCT ON (m.room_id) m.id', 'id')
      .where('m.room_id IN (:...roomIds)', { roomIds })
      .orderBy('m.room_id')
      .addOrderBy('m.created_at', 'DESC')
      .getRawMany();
    if (latestIds.length === 0) return result;

    const messages = await this.messageRepository.find({
      where: { id: In(latestIds.map((r) => r.id)) },
      relations: { sender: true },
    });
    for (const m of messages) result.set(m.roomId, this.toMessageView(m));
    return result;
  }

  /** Messages from other users created after the user's read receipt. */
  private async getUnreadByRoom(
    userId: string,
    roomIds: string[],
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    if (roomIds.length === 0) return result;

    const rows: Array<{ room_id: string; count: string }> =
      await this.messageRepository
        .createQueryBuilder('m')
        .select('m.room_id', 'room_id')
        .addSelect('COUNT(*)', 'count')
        .leftJoin(
          MessageRead,
          'r',
          'r.room_id = m.room_id AND r.user_id = :userId',
          { userId },
        )
        .where('m.room_id IN (:...roomIds)', { roomIds })
        .andWhere('(m.sender_id IS NULL OR m.sender_id <> :userId)', {
          userId,
        })
        .andWhere('(r.read_at IS NULL OR m.created_at > r.read_at)')
        .groupBy('m.room_id')
        .getRawMany();

    for (const row of rows) result.set(row.room_id, Number(row.count));
    return result;
  }

  private toUserView(user: User | null | undefined): ChatUserView | null {
    if (!user) return null;
    return {
      id: user.id,
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      role: user.role,
      avatarUrl: user.avatarUrl ?? null,
    };
  }

  toMessageView(message: Message): ChatMessageView {
    return {
      id: message.id,
      roomId: message.roomId,
      senderId: message.senderId,
      content: message.content,
      createdAt: message.createdAt.toISOString(),
      sender: this.toUserView(message.sender),
    };
  }

  private toRoomView(
    room: ChatRoom,
    lastMessage: ChatMessageView | null,
    unreadCount: number,
  ): ChatRoomView {
    return {
      id: room.id,
      name: room.name,
      participants: (room.participants ?? []).map((p) => ({
        id: p.id,
        userId: p.userId,
        roomId: p.roomId,
        joinedAt: p.joinedAt.toISOString(),
        user: this.toUserView(p.user),
      })),
      lastMessage,
      unreadCount,
      createdAt: room.createdAt.toISOString(),
      updatedAt: room.updatedAt.toISOString(),
    };
  }
}
