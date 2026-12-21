import { WsException } from '@nestjs/websockets';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { Server, Socket } from 'socket.io';
import { MessagingGateway } from './messaging.gateway';
import { MessagingService } from './messaging.service';
import { WebSocketSessionService } from './websocket-session.service';
import { User } from '../users/entities/user.entity';

const ROOM = '11111111-1111-4111-8111-111111111111';
const ALICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function makeSocket(overrides: Partial<Record<string, unknown>> = {}) {
  const toEmit = jest.fn();
  return {
    id: 'sock-1',
    handshake: { auth: {}, headers: {} },
    data: {},
    rooms: new Set<string>(),
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
    emit: jest.fn(),
    disconnect: jest.fn(),
    to: jest.fn(() => ({ emit: toEmit })),
    toEmit,
    ...overrides,
  };
}

function build() {
  const messaging = {
    isParticipant: jest.fn(),
    sendMessage: jest.fn(),
    markRoomAsRead: jest.fn(),
    getParticipantUserIds: jest.fn(),
  };
  const sessions = {
    createSession: jest.fn().mockResolvedValue({ id: 'sess-1' }),
    deleteSession: jest.fn().mockResolvedValue(undefined),
    validateSession: jest.fn().mockResolvedValue(true),
    updateActivity: jest.fn().mockResolvedValue(undefined),
  };
  const jwt = { verifyAsync: jest.fn() };
  const config = { getOrThrow: jest.fn(() => 'test-secret') };
  const users = { findOne: jest.fn() };

  const gateway = new MessagingGateway(
    messaging as unknown as MessagingService,
    sessions as unknown as WebSocketSessionService,
    jwt as unknown as JwtService,
    config as unknown as ConfigService,
    users as unknown as Repository<User>,
  );
  const serverEmit = jest.fn();
  const serverTo = jest.fn(() => ({ emit: serverEmit }));
  gateway.server = { to: serverTo } as unknown as Server;

  return { gateway, messaging, sessions, jwt, users, serverTo, serverEmit };
}

function authed(socket: ReturnType<typeof makeSocket>, userId = ALICE) {
  socket.data = { userId, sessionId: 'sess-1' };
  return socket;
}

describe('MessagingGateway', () => {
  describe('handleConnection', () => {
    it('disconnects a socket with no token', async () => {
      const { gateway, sessions } = build();
      const socket = makeSocket();
      await gateway.handleConnection(socket as unknown as Socket);
      expect(socket.disconnect).toHaveBeenCalledWith(true);
      expect(sessions.createSession).not.toHaveBeenCalled();
    });

    it('ignores a userId in the query string (no impersonation)', async () => {
      const { gateway, jwt } = build();
      const socket = makeSocket({
        handshake: { auth: {}, headers: {}, query: { userId: BOB } },
      });
      await gateway.handleConnection(socket as unknown as Socket);
      expect(jwt.verifyAsync).not.toHaveBeenCalled();
      expect(socket.disconnect).toHaveBeenCalled();
    });

    it('disconnects when the token fails verification', async () => {
      const { gateway, jwt } = build();
      jwt.verifyAsync.mockRejectedValue(new Error('invalid signature'));
      const socket = makeSocket({
        handshake: { auth: { token: 'bad' }, headers: {} },
      });
      await gateway.handleConnection(socket as unknown as Socket);
      expect(socket.disconnect).toHaveBeenCalledWith(true);
    });

    it('rejects refresh tokens', async () => {
      const { gateway, jwt } = build();
      jwt.verifyAsync.mockResolvedValue({ sub: ALICE, type: 'refresh' });
      const socket = makeSocket({
        handshake: { auth: { token: 't' }, headers: {} },
      });
      await gateway.handleConnection(socket as unknown as Socket);
      expect(socket.disconnect).toHaveBeenCalledWith(true);
    });

    it('rejects inactive users', async () => {
      const { gateway, jwt, users } = build();
      jwt.verifyAsync.mockResolvedValue({ sub: ALICE, type: 'access' });
      users.findOne.mockResolvedValue({ id: ALICE, isActive: false });
      const socket = makeSocket({
        handshake: { auth: { token: 't' }, headers: {} },
      });
      await gateway.handleConnection(socket as unknown as Socket);
      expect(socket.disconnect).toHaveBeenCalledWith(true);
    });

    it('binds the socket to the token subject and joins their channel', async () => {
      const { gateway, jwt, users } = build();
      jwt.verifyAsync.mockResolvedValue({ sub: ALICE, type: 'access' });
      users.findOne.mockResolvedValue({ id: ALICE, isActive: true });
      const socket = makeSocket({
        handshake: { auth: { token: 't' }, headers: {} },
      });
      await gateway.handleConnection(socket as unknown as Socket);
      expect(socket.data).toEqual({ userId: ALICE, sessionId: 'sess-1' });
      expect(socket.join).toHaveBeenCalledWith(`user:${ALICE}`);
      expect(socket.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('joinRoom', () => {
    it('refuses rooms the user is not in', async () => {
      const { gateway, messaging } = build();
      messaging.isParticipant.mockResolvedValue(false);
      const socket = authed(makeSocket());
      await expect(
        gateway.handleJoinRoom({ roomId: ROOM }, socket as unknown as Socket),
      ).rejects.toBeInstanceOf(WsException);
      expect(socket.join).not.toHaveBeenCalled();
    });

    it('rejects malformed room ids', async () => {
      const { gateway } = build();
      const socket = authed(makeSocket());
      await expect(
        gateway.handleJoinRoom(
          { roomId: '1 OR 1=1' },
          socket as unknown as Socket,
        ),
      ).rejects.toBeInstanceOf(WsException);
    });

    it('joins the room channel for members', async () => {
      const { gateway, messaging } = build();
      messaging.isParticipant.mockResolvedValue(true);
      const socket = authed(makeSocket());
      await gateway.handleJoinRoom(
        { roomId: ROOM },
        socket as unknown as Socket,
      );
      expect(socket.join).toHaveBeenCalledWith(`room:${ROOM}`);
    });

    it('requires an authenticated session', async () => {
      const { gateway } = build();
      const socket = makeSocket();
      await expect(
        gateway.handleJoinRoom({ roomId: ROOM }, socket as unknown as Socket),
      ).rejects.toBeInstanceOf(WsException);
    });
  });

  describe('typing', () => {
    it('is dropped unless the socket joined the room', async () => {
      const { gateway } = build();
      const socket = authed(makeSocket());
      await gateway.handleTyping(
        { roomId: ROOM, isTyping: true },
        socket as unknown as Socket,
      );
      expect(socket.to).not.toHaveBeenCalled();
    });

    it('relays to the room with the authenticated user id', async () => {
      const { gateway } = build();
      const socket = authed(makeSocket());
      socket.rooms.add(`room:${ROOM}`);
      await gateway.handleTyping(
        { roomId: ROOM, isTyping: true },
        socket as unknown as Socket,
      );
      expect(socket.to).toHaveBeenCalledWith(`room:${ROOM}`);
      expect(socket.toEmit).toHaveBeenCalledWith('typing', {
        roomId: ROOM,
        userId: ALICE,
        isTyping: true,
      });
    });
  });

  describe('sendMessage', () => {
    it('sends as the socket user, acks, and fans out to every participant', async () => {
      const { gateway, messaging, serverTo, serverEmit } = build();
      const message = {
        id: 'm1',
        roomId: ROOM,
        senderId: ALICE,
        content: 'hi',
      };
      messaging.sendMessage.mockResolvedValue(message);
      messaging.getParticipantUserIds.mockResolvedValue([ALICE, BOB]);
      const socket = authed(makeSocket());

      const ack = await gateway.handleSendMessage(
        { roomId: ROOM, content: 'hi', clientId: 'c1' },
        socket as unknown as Socket,
      );

      expect(messaging.sendMessage).toHaveBeenCalledWith(ROOM, ALICE, 'hi');
      expect(ack).toEqual({ message });
      expect(serverTo).toHaveBeenCalledWith([`user:${ALICE}`, `user:${BOB}`]);
      expect(serverEmit).toHaveBeenCalledWith('message', {
        ...message,
        clientId: 'c1',
      });
    });

    it('acks an error instead of throwing when the send is refused', async () => {
      const { gateway, messaging, serverTo } = build();
      messaging.sendMessage.mockRejectedValue(
        new Error('You are not part of this conversation'),
      );
      const socket = authed(makeSocket(), BOB);

      const ack = await gateway.handleSendMessage(
        { roomId: ROOM, content: 'hi' },
        socket as unknown as Socket,
      );

      expect(ack).toEqual({ error: 'You are not part of this conversation' });
      expect(serverTo).not.toHaveBeenCalled();
    });
  });
});
