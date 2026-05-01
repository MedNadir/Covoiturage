import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { ConversationService } from './conversation.service';
import { MessagesController } from './messages.controller';
import { MessagesGateway } from './messages.gateway';
import { MessagesService } from './messages.service';

@Module({
  imports: [PrismaModule, UsersModule, AuthModule],
  controllers: [MessagesController],
  providers: [MessagesService, ConversationService, MessagesGateway],
})
export class MessagesModule {}
