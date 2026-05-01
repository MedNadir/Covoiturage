import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { SendMessageDto } from './dto/send-message.dto';
import { MessagesService } from './messages.service';

@Controller('messages')
@SkipThrottle()
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get('conversations')
  @HttpCode(HttpStatus.OK)
  listConversations(@Req() req: { user: { sub: string } }) {
    return this.messagesService.listConversationsForUser(req.user.sub);
  }

  @Get('reservations/:reservationId')
  @HttpCode(HttpStatus.OK)
  getOrCreateConversationByReservation(
    @Param('reservationId', new ParseUUIDPipe({ version: '4' })) reservationId: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.messagesService.getOrCreateConversationByReservation(
      req.user.sub,
      reservationId,
    );
  }

  @Get('conversations/:conversationId/messages')
  @HttpCode(HttpStatus.OK)
  listConversationMessages(
    @Param('conversationId', new ParseUUIDPipe({ version: '4' }))
    conversationId: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.messagesService.listConversationMessages(
      req.user.sub,
      conversationId,
    );
  }

  @Post('conversations/:conversationId/messages')
  @HttpCode(HttpStatus.CREATED)
  sendMessageInConversation(
    @Param('conversationId', new ParseUUIDPipe({ version: '4' }))
    conversationId: string,
    @Req() req: { user: { sub: string } },
    @Body() dto: SendMessageDto,
  ) {
    return this.messagesService.sendMessageToConversation(
      req.user.sub,
      conversationId,
      dto.content,
    );
  }

  @Patch('conversations/:conversationId/read')
  @HttpCode(HttpStatus.OK)
  markConversationAsRead(
    @Param('conversationId', new ParseUUIDPipe({ version: '4' }))
    conversationId: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.messagesService.markConversationAsRead(
      req.user.sub,
      conversationId,
    );
  }

  // Legacy frontend compatibility
  @Get('threads')
  @HttpCode(HttpStatus.OK)
  listThreads(@Req() req: { user: { sub: string } }) {
    return this.messagesService.listThreadsForUser(req.user.sub);
  }

  @Get(':reservationId')
  @HttpCode(HttpStatus.OK)
  getConversationLegacy(
    @Param('reservationId', new ParseUUIDPipe({ version: '4' })) reservationId: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.messagesService.getConversationForReservation(
      req.user.sub,
      reservationId,
    );
  }

  @Post(':reservationId')
  @HttpCode(HttpStatus.CREATED)
  sendMessageLegacy(
    @Param('reservationId', new ParseUUIDPipe({ version: '4' })) reservationId: string,
    @Req() req: { user: { sub: string } },
    @Body() dto: SendMessageDto,
  ) {
    return this.messagesService.sendMessage(
      req.user.sub,
      reservationId,
      dto.content,
    );
  }
}
