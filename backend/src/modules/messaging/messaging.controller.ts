import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { MessagingService } from './messaging.service';
import { MessagingGateway } from './messaging.gateway';
import { CreateRoomDto } from './dto/create-room.dto';
import { PaginationQueryDto } from './dto/pagination.dto';
import { RoomIdParamsDto } from './dto/room-id-params.dto';
import { SendMessageBodyDto } from './dto/send-message.dto';
import { UnreadCountResponseDto } from './dto/unread-count-response.dto';

/**
 * In-app messaging. Every route acts as the authenticated user; callers can
 * never pass someone else's id, and room routes require membership.
 */
@ApiTags('Messaging')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('messaging')
export class MessagingController {
  constructor(
    private readonly messagingService: MessagingService,
    private readonly messagingGateway: MessagingGateway,
  ) {}

  @Get('rooms')
  @ApiOperation({ summary: "List the current user's conversations" })
  @ApiResponse({ status: 200, description: 'Conversations, newest first' })
  getRooms(@CurrentUser() user: User) {
    return this.messagingService.listRoomsForUser(user.id);
  }

  @Post('rooms')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Open (or reuse) a 1:1 conversation' })
  @ApiResponse({ status: 201, description: 'Conversation' })
  createRoom(@CurrentUser() user: User, @Body() body: CreateRoomDto) {
    return this.messagingService.findOrCreateDirectRoom(
      user.id,
      body.participantId,
    );
  }

  @Get('rooms/:roomId/messages')
  @ApiOperation({ summary: 'Messages in a conversation, oldest first' })
  @ApiResponse({ status: 200, description: 'Messages' })
  getMessages(
    @CurrentUser() user: User,
    @Param() params: RoomIdParamsDto,
    @Query() pagination: PaginationQueryDto,
  ) {
    return this.messagingService.getMessagesForRoom(
      params.roomId,
      user.id,
      pagination.page ?? 1,
      pagination.limit ?? 50,
    );
  }

  @Post('rooms/:roomId/messages')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Send a message (REST fallback for when the socket is down)',
  })
  @ApiResponse({ status: 201, description: 'The stored message' })
  async sendMessage(
    @CurrentUser() user: User,
    @Param() params: RoomIdParamsDto,
    @Body() body: SendMessageBodyDto,
  ) {
    const message = await this.messagingService.sendMessage(
      params.roomId,
      user.id,
      body.content,
    );
    await this.messagingGateway.broadcastMessage(message);
    return message;
  }

  @Patch('rooms/:roomId/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark a conversation as read' })
  async markRoomAsRead(
    @CurrentUser() user: User,
    @Param() params: RoomIdParamsDto,
  ) {
    await this.messagingService.markRoomAsRead(params.roomId, user.id);
  }

  @Get('unread')
  @ApiOperation({ summary: 'Unread message counts for the current user' })
  @ApiResponse({ status: 200, type: UnreadCountResponseDto })
  getUnreadCount(@CurrentUser() user: User) {
    return this.messagingService.getUnreadCount(user.id);
  }
}
