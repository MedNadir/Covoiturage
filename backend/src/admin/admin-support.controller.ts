import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminRoleGuard } from './admin-role.guard';
import { AdminNotificationsService } from './admin-notifications.service';
import { AdminMessagesService } from './admin-messages.service';
import { AdminPaginationDto } from './dto/admin-pagination.dto';

function parseReadFilter(value?: string): boolean | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  return undefined;
}

@Controller('admin')
@UseGuards(AdminRoleGuard)
export class AdminSupportController {
  constructor(
    private readonly adminNotificationsService: AdminNotificationsService,
    private readonly adminMessagesService: AdminMessagesService,
  ) {}

  @Get('notifications')
  listNotifications(
    @Query('type') type?: string,
    @Query('read') read?: string,
    @Query('userId') userId?: string,
  ) {
    return this.adminNotificationsService.listNotifications({
      type,
      read: parseReadFilter(read),
      userId,
    });
  }

  @Get('notifications/:id')
  getNotificationById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) notificationId: string,
  ) {
    return this.adminNotificationsService.getNotificationById(notificationId);
  }

  @Get('messages/conversations')
  listConversations(@Query() pagination: AdminPaginationDto) {
    return this.adminMessagesService.listConversations(pagination);
  }

  @Get('messages/conversations/:id')
  getConversationById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) conversationId: string,
  ) {
    return this.adminMessagesService.getConversationById(conversationId);
  }
}
