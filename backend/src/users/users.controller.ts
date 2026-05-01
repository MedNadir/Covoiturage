import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UsersService } from './users.service';
import { UserStatsService } from './user-stats.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SetDriverModeDto } from './dto/set-driver-mode.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { JwtPayload } from '../common/types/jwt-payload.interface';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { UserStatsDto } from './dto/user-stats.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly userStatsService: UserStatsService,
  ) {}

  @Get('me')
  async getMyProfile(@CurrentUser() user: JwtPayload) {
    return this.usersService.getMyProfile(user.sub);
  }

  @Get('me/stats')
  @HttpCode(HttpStatus.OK)
  async getMyStats(@CurrentUser() user: JwtPayload): Promise<UserStatsDto> {
    return this.userStatsService.getUserStats(user.sub);
  }

  @Patch('me')
  async updateMyProfile(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateMyProfile(user.sub, dto);
  }

  @Patch('me/driver-mode')
  async setMyDriverMode(
    @CurrentUser() user: JwtPayload,
    @Body() dto: SetDriverModeDto,
  ) {
    // Important: on agit uniquement sur l'utilisateur connecte.
    // Aucun id externe n'est accepte ici.
    return this.usersService.setMyDriverMode(user.sub, dto.enabled);
  }

  @Get('me/preferences')
  async getMyPreferences(@CurrentUser() user: JwtPayload) {
    return this.usersService.getMyPreferences(user.sub);
  }

  @Patch('me/preferences')
  async updateMyPreferences(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.usersService.updateMyPreferences(user.sub, dto);
  }

  @Get('me/notifications')
  async getMyNotifications(@CurrentUser() user: JwtPayload) {
    return this.usersService.listMyNotifications(user.sub);
  }

  @Post('me/notifications')
  async createMyNotification(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateNotificationDto,
  ) {
    return this.usersService.addMyNotification(user.sub, dto);
  }

  @Patch('me/notifications/:notificationId/read')
  async markMyNotificationAsRead(
    @CurrentUser() user: JwtPayload,
    @Param('notificationId') notificationId: string,
  ) {
    return this.usersService.markMyNotificationAsRead(user.sub, notificationId);
  }

  @Post('me/notifications/read-all')
  async markAllMyNotificationsAsRead(@CurrentUser() user: JwtPayload) {
    return this.usersService.markAllMyNotificationsAsRead(user.sub);
  }

  @Delete('me/notifications/:notificationId')
  async deleteMyNotification(
    @CurrentUser() user: JwtPayload,
    @Param('notificationId') notificationId: string,
  ) {
    return this.usersService.deleteMyNotification(user.sub, notificationId);
  }

  @Post('me/deactivate')
  async deactivateMyAccount(@CurrentUser() user: JwtPayload) {
    return this.usersService.deactivateMyAccount(user.sub);
  }

  @Delete('me')
  async deleteMyAccount(
    @CurrentUser() user: JwtPayload,
    @Body() dto: DeleteAccountDto,
  ) {
    return this.usersService.deleteMyAccount(user.sub, dto.password);
  }

  @Patch('me/password')
  async changeMyPassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changeMyPassword(user.sub, dto);
  }

  @Post('me/profile-image')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024, // 5MB
      },
    }),
  )
  async uploadProfileImage(
    @CurrentUser() user: JwtPayload,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    return this.usersService.uploadProfileImage(user.sub, file);
  }
}
