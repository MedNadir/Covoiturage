import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { resolveAdminPagination } from './admin-pagination.util';
import { AdminPaginationDto } from './dto/admin-pagination.dto';

@Injectable()
export class AdminMessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async listConversations(pagination?: AdminPaginationDto) {
    const page = resolveAdminPagination(pagination);

    const conversations = await this.prisma.conversation.findMany({
      select: {
        id: true,
        reservationId: true,
        tripId: true,
        driverId: true,
        passengerId: true,
        status: true,
        updatedAt: true,
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            senderId: true,
            content: true,
            createdAt: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      skip: page.skip,
      take: page.take,
    });

    return conversations.map((conversation) => ({
      id: conversation.id,
      reservationId: conversation.reservationId,
      tripId: conversation.tripId,
      driverId: conversation.driverId,
      passengerId: conversation.passengerId,
      status: conversation.status,
      lastMessage: conversation.messages[0] ?? null,
      updatedAt: conversation.updatedAt,
    }));
  }

  async getConversationById(conversationId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: {
        id: true,
        reservationId: true,
        tripId: true,
        driverId: true,
        passengerId: true,
        status: true,
        openedAt: true,
        closedAt: true,
        createdAt: true,
        updatedAt: true,
        messages: {
          select: {
            id: true,
            senderId: true,
            content: true,
            type: true,
            readAt: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: 'asc' },
          take: 500,
        },
      },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation introuvable');
    }

    return conversation;
  }
}
