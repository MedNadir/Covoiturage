import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { FileStorageService } from './file-storage.service';
import { UploadProfileImageDto } from './dto/upload-profile-image.dto';
import { NotificationsGateway } from './notifications.gateway';
import { ChangePasswordDto } from './dto/change-password.dto';

type UserPreferences = {
  notifications: {
    booking: boolean;
    messages: boolean;
    reminders: boolean;
    promotions: boolean;
  };
  privacy: {
    profilePublic: boolean;
    showPhone: boolean;
    rideHistory: boolean;
  };
};

type UserNotificationType =
  | 'booking'
  | 'message'
  | 'reminder'
  | 'payment'
  | 'system';

type UserNotification = {
  id: string;
  type: UserNotificationType;
  title: string;
  message: string;
  time: string;
  createdAt: string;
  updatedAt: string;
  read: boolean;
  actionUrl?: string;
};

type UserNotificationInput = {
  type: UserNotificationType;
  title: string;
  message: string;
  actionUrl?: string;
};

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fileStorage: FileStorageService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  private withProfileFields<
    T extends {
      isDriverMode: boolean;
      phone: string | null;
      bio: string | null;
    },
  >(user: T) {
    return {
      ...user,
      phone: user.phone ?? '',
      bio: user.bio ?? '',
      isDriver: user.isDriverMode,
    };
  }

  private toPreferences(user: {
    notifBooking: boolean;
    notifMessages: boolean;
    notifReminders: boolean;
    notifPromotions: boolean;
    privacyProfilePublic: boolean;
    privacyShowPhone: boolean;
    privacyRideHistory: boolean;
  }): UserPreferences {
    return {
      notifications: {
        booking: user.notifBooking,
        messages: user.notifMessages,
        reminders: user.notifReminders,
        promotions: user.notifPromotions,
      },
      privacy: {
        profilePublic: user.privacyProfilePublic,
        showPhone: user.privacyShowPhone,
        rideHistory: user.privacyRideHistory,
      },
    };
  }

  private mapNotification(entity: {
    id: string;
    type: string;
    title: string;
    message: string;
    read: boolean;
    actionUrl: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): UserNotification {
    return {
      id: entity.id,
      type: entity.type as UserNotificationType,
      title: entity.title,
      message: entity.message,
      read: entity.read,
      actionUrl: entity.actionUrl ?? undefined,
      time: entity.createdAt.toISOString(),
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
    };
  }

  async getMyProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isActive: true,
        isDriverMode: true,
        phone: true,
        bio: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.withProfileFields(user);
  }

  async updateMyProfile(userId: string, dto: UpdateProfileDto) {
    const data = Object.fromEntries(
      Object.entries({
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        bio: dto.bio,
      }).filter(([, v]) => v !== undefined),
    );

    let user;
    try {
      user = await this.prisma.user.update({
        where: { id: userId },
        data,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
          isDriverMode: true,
          phone: true,
          bio: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2025') {
        throw new NotFoundException('User not found');
      }
      throw error;
    }

    return this.withProfileFields(user);
  }

  async setMyDriverMode(userId: string, enabled: boolean) {
    // On relit l'utilisateur pour connaitre son role actuel.
    // Ca permet de proteger le role ADMIN pendant la bascule.
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });

    if (!existing) {
      throw new NotFoundException('User not found');
    }

    const nextRole =
      existing.role === Role.ADMIN
        ? Role.ADMIN
        : enabled
          ? Role.CONDUCTEUR
          : Role.PASSAGER;

    // isDriverMode pilote le comportement UI.
    // role reste synchronise pour les regles metier/backend.
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        isDriverMode: enabled,
        role: nextRole,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isActive: true,
        isDriverMode: true,
        phone: true,
        bio: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return this.withProfileFields(user);
  }

  async getMyPreferences(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        notifBooking: true,
        notifMessages: true,
        notifReminders: true,
        notifPromotions: true,
        privacyProfilePublic: true,
        privacyShowPhone: true,
        privacyRideHistory: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.toPreferences(user);
  }

  async updateMyPreferences(userId: string, dto: UpdatePreferencesDto) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        notifBooking: dto.notifications?.booking,
        notifMessages: dto.notifications?.messages,
        notifReminders: dto.notifications?.reminders,
        notifPromotions: dto.notifications?.promotions,
        privacyProfilePublic: dto.privacy?.profilePublic,
        privacyShowPhone: dto.privacy?.showPhone,
        privacyRideHistory: dto.privacy?.rideHistory,
      },
      select: {
        notifBooking: true,
        notifMessages: true,
        notifReminders: true,
        notifPromotions: true,
        privacyProfilePublic: true,
        privacyShowPhone: true,
        privacyRideHistory: true,
      },
    });

    return this.toPreferences(updated);
  }

  async listMyNotifications(userId: string) {
    await this.assertUserExists(userId);
    const list = await this.prisma.userNotification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return list.map((item) => this.mapNotification(item));
  }

  async addMyNotification(
    userId: string,
    payload: UserNotificationInput,
  ) {
    await this.assertUserExists(userId);
    const created = await this.prisma.userNotification.create({
      data: {
        userId,
        type: payload.type,
        title: payload.title,
        message: payload.message,
        actionUrl: payload.actionUrl,
      },
    });

    const mapped = this.mapNotification(created);
    try {
      this.notificationsGateway.emitNotification(userId, mapped);
    } catch (error) {
      this.logger.warn(
        `notification_realtime_emit_failed:${userId}:${created.id}:${(error as Error).message}`,
      );
    }
    return mapped;
  }

  async createNotificationForUser(
    userId: string,
    payload: UserNotificationInput,
  ): Promise<void> {
    await this.assertUserExists(userId);
    const created = await this.prisma.userNotification.create({
      data: {
        userId,
        type: payload.type,
        title: payload.title,
        message: payload.message,
        actionUrl: payload.actionUrl,
      },
    });
    try {
      this.notificationsGateway.emitNotification(
        userId,
        this.mapNotification(created),
      );
    } catch (error) {
      this.logger.warn(
        `notification_realtime_emit_failed:${userId}:${created.id}:${(error as Error).message}`,
      );
    }
  }

  async markMyNotificationAsRead(userId: string, notificationId: string) {
    await this.assertUserExists(userId);

    await this.prisma.userNotification.updateMany({
      where: { id: notificationId, userId },
      data: { read: true },
    });

    return { success: true };
  }

  async markAllMyNotificationsAsRead(userId: string) {
    await this.assertUserExists(userId);

    await this.prisma.userNotification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });

    return { success: true };
  }

  async deleteMyNotification(userId: string, notificationId: string) {
    await this.assertUserExists(userId);

    await this.prisma.userNotification.deleteMany({
      where: { id: notificationId, userId },
    });

    return { success: true };
  }

  async deactivateMyAccount(userId: string) {
    await this.assertUserExists(userId);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { isActive: false },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { success: true, message: 'Compte desactive' };
  }

  async deleteMyAccount(userId: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Mot de passe invalide');
    }

    await this.prisma.user.delete({ where: { id: userId } });

    return { success: true, message: 'Compte supprime' };
  }

  async changeMyPassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const currentPasswordValid = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );

    if (!currentPasswordValid) {
      throw new UnauthorizedException('Mot de passe actuel invalide');
    }

    if (dto.confirmPassword && dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException(
        'La confirmation du mot de passe ne correspond pas',
      );
    }

    const isSamePassword = await bcrypt.compare(dto.newPassword, user.passwordHash);
    if (isSamePassword) {
      throw new BadRequestException(
        'Le nouveau mot de passe doit etre different de l ancien',
      );
    }

    const nextPasswordHash = await bcrypt.hash(dto.newPassword, 12);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash: nextPasswordHash },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { success: true, message: 'Mot de passe modifie' };
  }

  /**
   * Upload and save a profile image for the current user
   */
  async uploadProfileImage(
    userId: string,
    file: Express.Multer.File,
  ): Promise<UploadProfileImageDto> {
    // Validate file
    try {
      this.fileStorage.validateImageFile(file);
    } catch (error) {
      throw new BadRequestException(error.message);
    }

    // Get current user to delete old image if exists
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { profileImageUrl: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Delete old image if it exists
    if (user.profileImageUrl) {
      await this.fileStorage.deleteProfileImage(user.profileImageUrl);
    }

    // Save new image
    const profileImageUrl = await this.fileStorage.saveProfileImage(file);

    // Update user with new image URL
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: { profileImageUrl },
      select: { profileImageUrl: true },
    });

    return {
      profileImageUrl: updatedUser.profileImageUrl || '',
    };
  }

  private async assertUserExists(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
  }
}
