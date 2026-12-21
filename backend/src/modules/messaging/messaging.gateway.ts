import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Logger, UsePipes, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Server, Socket } from 'socket.io';
import { User } from '../users/entities/user.entity';
import { ChatMessageView, MessagingService } from './messaging.service';
import { WebSocketSessionService } from './websocket-session.service';
import { SendMessageDto } from './dto/send-message.dto';

interface AccessTokenPayload {
  sub: string;
  type?: string;
}

interface SocketData {
  userId?: string;
  sessionId?: string;
}

const userChannel = (userId: string) => `user:${userId}`;
const roomChannel = (roomId: string) => `room:${roomId}`;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Same allow-list as the REST API (CORS_ORIGINS / FRONTEND_URL). */
function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const allowed = (
    process.env.CORS_ORIGINS ??
    process.env.FRONTEND_URL ??
    'http://localhost:3000'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return allowed.some((entry) => {
    if (!entry.startsWith('*.')) return entry === origin;
    try {
      return new URL(origin).hostname.endsWith(`.${entry.slice(2)}`);
    } catch {
      return false;
    }
  });
}

/**
 * Real-time messaging over socket.io (namespace `/messaging`).
 *
 * Protocol (mirrors frontend/components/messaging/useMessaging.ts):
 *  - connect with `auth: { token: <JWT access token> }`
 *  - `joinRoom` / `leaveRoom` `{ roomId }`  (membership enforced)
 *  - `sendMessage` `{ roomId, content, clientId? }` → ack `{ message }`
 *  - `typing` `{ roomId, isTyping }`
 *  - server emits `message` (with `clientId` echo), `typing`, `readReceipt`
 */
@WebSocketGateway({
  namespace: '/messaging',
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => callback(null, isAllowedOrigin(origin)),
    credentials: true,
  },
})
export class MessagingGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(MessagingGateway.name);

  constructor(
    private readonly messagingService: MessagingService,
    private readonly sessionService: WebSocketSessionService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async handleConnection(socket: Socket): Promise<void> {
    try {
      const userId = await this.authenticate(socket);
      const session = await this.sessionService.createSession(
        userId,
        socket.id,
      );
      const data = socket.data as SocketData;
      data.userId = userId;
      data.sessionId = session.id;
      await socket.join(userChannel(userId));
    } catch (err) {
      this.logger.warn(
        `Rejected socket ${socket.id}: ${(err as Error).message}`,
      );
      socket.emit('error', { message: 'Unauthorized' });
      socket.disconnect(true);
    }
  }

  async handleDisconnect(socket: Socket): Promise<void> {
    const { sessionId } = socket.data as SocketData;
    if (sessionId) {
      await this.sessionService.deleteSession(sessionId).catch(() => undefined);
    }
  }

  @SubscribeMessage('joinRoom')
  async handleJoinRoom(
    @MessageBody() data: { roomId?: string },
    @ConnectedSocket() socket: Socket,
  ) {
    const userId = await this.requireSession(socket);
    const roomId = this.requireRoomId(data?.roomId);
    if (!(await this.messagingService.isParticipant(roomId, userId))) {
      throw new WsException('You are not part of this conversation');
    }
    await socket.join(roomChannel(roomId));
    return { ok: true };
  }

  @SubscribeMessage('leaveRoom')
  async handleLeaveRoom(
    @MessageBody() data: { roomId?: string },
    @ConnectedSocket() socket: Socket,
  ) {
    const roomId = this.requireRoomId(data?.roomId);
    await socket.leave(roomChannel(roomId));
    return { ok: true };
  }

  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @SubscribeMessage('sendMessage')
  async handleSendMessage(
    @MessageBody() data: SendMessageDto,
    @ConnectedSocket() socket: Socket,
  ): Promise<{ message?: ChatMessageView; error?: string }> {
    try {
      const userId = await this.requireSession(socket);
      const message = await this.messagingService.sendMessage(
        data.roomId,
        userId,
        data.content,
      );
      await this.broadcastMessage(message, data.clientId);
      return { message };
    } catch (err) {
      return { error: (err as Error).message || 'Message could not be sent' };
    }
  }

  @SubscribeMessage('typing')
  async handleTyping(
    @MessageBody() data: { roomId?: string; isTyping?: boolean },
    @ConnectedSocket() socket: Socket,
  ) {
    const userId = await this.requireSession(socket);
    const roomId = this.requireRoomId(data?.roomId);
    // Only sockets that passed the joinRoom membership check may broadcast.
    if (!socket.rooms.has(roomChannel(roomId))) return;
    socket.to(roomChannel(roomId)).emit('typing', {
      roomId,
      userId,
      isTyping: Boolean(data?.isTyping),
    });
  }

  @SubscribeMessage('markRead')
  async handleMarkRead(
    @MessageBody() data: { roomId?: string },
    @ConnectedSocket() socket: Socket,
  ) {
    const userId = await this.requireSession(socket);
    const roomId = this.requireRoomId(data?.roomId);
    await this.messagingService.markRoomAsRead(roomId, userId);
    this.server.to(roomChannel(roomId)).emit('readReceipt', {
      roomId,
      userId,
      readAt: new Date().toISOString(),
    });
    return { ok: true };
  }

  @SubscribeMessage('session:ping')
  async handlePing(@ConnectedSocket() socket: Socket) {
    await this.requireSession(socket);
    return { status: 'ok' };
  }

  /**
   * Deliver a stored message to every participant's personal channel, so it
   * reaches them whether or not they have the conversation open.
   */
  async broadcastMessage(
    message: ChatMessageView,
    clientId?: string,
  ): Promise<void> {
    if (!this.server) return;
    const participants = await this.messagingService.getParticipantUserIds(
      message.roomId,
    );
    if (participants.length === 0) return;
    this.server
      .to(participants.map(userChannel))
      .emit('message', clientId ? { ...message, clientId } : message);
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  private async authenticate(socket: Socket): Promise<string> {
    const auth = socket.handshake.auth as { token?: unknown } | undefined;
    const header = socket.handshake.headers?.authorization;
    const token =
      typeof auth?.token === 'string'
        ? auth.token
        : typeof header === 'string' && header.startsWith('Bearer ')
          ? header.slice(7)
          : null;
    if (!token) throw new Error('Missing access token');

    const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(
      token,
      { secret: this.configService.getOrThrow<string>('JWT_SECRET') },
    );
    if (payload.type && payload.type !== 'access') {
      throw new Error('Invalid token type');
    }

    const user = await this.userRepository.findOne({
      where: { id: payload.sub },
      select: { id: true, isActive: true },
    });
    if (!user || user.isActive === false) {
      throw new Error('User not found or inactive');
    }
    return user.id;
  }

  private async requireSession(socket: Socket): Promise<string> {
    const { userId, sessionId } = socket.data as SocketData;
    if (!userId || !sessionId) throw new WsException('Unauthorized');
    const valid = await this.sessionService.validateSession(sessionId);
    if (!valid) {
      socket.emit('session:expired');
      socket.disconnect(true);
      throw new WsException('Session expired');
    }
    await this.sessionService.updateActivity(sessionId);
    return userId;
  }

  private requireRoomId(roomId: unknown): string {
    if (typeof roomId !== 'string' || !UUID_RE.test(roomId)) {
      throw new WsException('Invalid roomId');
    }
    return roomId;
  }
}
