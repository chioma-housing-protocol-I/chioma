import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { PushNotificationService } from './push-notification.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { Notification } from './entities/notification.entity';
import { SubscribeToPushDto } from './dto/subscribe-to-push.dto';
import { UnsubscribeFromPushDto } from './dto/unsubscribe-from-push.dto';

interface RequestWithUser extends Request {
  user: {
    id: string;
  };
}

@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiTags('Notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly pushNotificationService: PushNotificationService,
  ) {}

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @ApiOperation({ summary: 'Get the VAPID public key for browser push' })
  @Get('push/vapid-public-key')
  getVapidPublicKey() {
    return { publicKey: this.pushNotificationService.getVapidPublicKey() };
  }

  @ApiResponse({ status: 201, description: 'Subscribed' })
  @ApiOperation({ summary: 'Subscribe this browser to push notifications' })
  @Post('push/subscribe')
  async subscribeToPush(
    @Body() dto: SubscribeToPushDto,
    @Request() req: RequestWithUser,
  ) {
    await this.pushNotificationService.subscribe(req.user.id, dto);
    return { subscribed: true };
  }

  @ApiResponse({ status: 200, description: 'Unsubscribed' })
  @ApiOperation({ summary: 'Unsubscribe this browser from push notifications' })
  @Delete('push/subscribe')
  async unsubscribeFromPush(
    @Body() dto: UnsubscribeFromPushDto,
    @Request() req: RequestWithUser,
  ) {
    await this.pushNotificationService.unsubscribe(req.user.id, dto.endpoint);
    return { subscribed: false };
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @ApiOperation({ summary: 'Get notifications' })
  @Get()
  @ApiPaginatedResponse(Notification)
  async getNotifications(
    @Request() req: RequestWithUser,
    @Query('page') page: string = '1',
    @Query('limit') limit: string = '20',
    @Query('isRead') isRead?: string,
    @Query('type') type?: string,
  ) {
    const userId = req.user.id;
    const filters: { isRead?: boolean; type?: string } = {};

    if (isRead !== undefined) {
      filters.isRead = isRead === 'true';
    }
    if (type) {
      filters.type = type;
    }

    const pageNumber = Math.max(1, parseInt(page, 10));
    const limitNumber = Math.max(1, parseInt(limit, 10));

    return this.notificationsService.getUserNotifications(
      userId,
      filters,
      pageNumber,
      limitNumber,
    );
  }

  @ApiResponse({ status: 200, description: 'Retrieved' })
  @ApiOperation({ summary: 'Get unread count' })
  @Get('unread/count')
  async getUnreadCount(@Request() req: RequestWithUser) {
    const userId = req.user.id;
    const count = await this.notificationsService.getUnreadCount(userId);
    return { count };
  }

  @ApiResponse({ status: 200, description: 'Updated' })
  @ApiOperation({ summary: 'Mark as read' })
  @Patch(':id/read')
  async markAsRead(@Param('id') id: string, @Request() req: RequestWithUser) {
    const userId = req.user.id;
    return this.notificationsService.markAsRead(id, userId);
  }

  @ApiResponse({ status: 200, description: 'Updated' })
  @ApiOperation({ summary: 'Mark all as read' })
  @Patch('read-all')
  async markAllAsRead(@Request() req: RequestWithUser) {
    const userId = req.user.id;
    return this.notificationsService.markAllAsRead(userId);
  }

  @ApiResponse({ status: 200, description: 'Deleted' })
  @ApiOperation({ summary: 'Delete notification' })
  @Delete(':id')
  async deleteNotification(
    @Param('id') id: string,
    @Request() req: RequestWithUser,
  ) {
    const userId = req.user.id;
    return this.notificationsService.deleteNotification(id, userId);
  }

  @ApiResponse({ status: 200, description: 'Deleted' })
  @ApiOperation({ summary: 'Clear all' })
  @Delete('clear-all')
  async clearAll(@Request() req: RequestWithUser) {
    const userId = req.user.id;
    return this.notificationsService.clearAll(userId);
  }
}
