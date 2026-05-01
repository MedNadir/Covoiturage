import { Module } from '@nestjs/common';
import { NotificationsGateway } from './notifications.gateway';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { UserStatsService } from './user-stats.service';
import { FileStorageService } from './file-storage.service';

@Module({
  controllers: [UsersController],
  providers: [
    UsersService,
    UserStatsService,
    FileStorageService,
    NotificationsGateway,
  ],
  exports: [UsersService],
})
export class UsersModule {}
