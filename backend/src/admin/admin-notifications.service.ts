import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

type ListNotificationFilters = {
  type?: string;
  read?: boolean;
  userId?: string;
};

@Injectable()
export class AdminNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listNotifications(filters: ListNotificationFilters) {
    return this.prisma.userNotification.findMany({
      where: {
        type: filters.type?.trim() || undefined,
        read: filters.read,
        userId: filters.userId?.trim() || undefined,
      },
      select: {
        id: true,
        userId: true,
        type: true,
        title: true,
        message: true,
        read: true,
        actionUrl: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async getNotificationById(notificationId: string) {
    const notification = await this.prisma.userNotification.findUnique({
      where: { id: notificationId },
      select: {
        id: true,
        userId: true,
        type: true,
        title: true,
        message: true,
        read: true,
        actionUrl: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!notification) {
      throw new NotFoundException('Notification introuvable');
    }

    return notification;
  }
}
