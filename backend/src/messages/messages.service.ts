import { Injectable } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { ConversationService } from './conversation.service';

function toDisplayName(user: {
  firstName: string | null;
  lastName: string | null;
  email: string;
}): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email;
}

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversationService: ConversationService,
    private readonly usersService: UsersService,
  ) {}

  async listConversationsForUser(userId: string) {
    const conversations = await this.prisma.conversation.findMany({
      where: {
        reservation: {
          status: {
            in: [
              ReservationStatus.ACCEPTED_PAYMENT_PENDING,
              ReservationStatus.CONFIRMED,
            ],
          },
        },
        OR: [{ driverId: userId }, { passengerId: userId }],
      },
      include: {
        trip: {
          select: {
            departureLabel: true,
            destinationLabel: true,
          },
        },
        driver: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            profileImageUrl: true,
          },
        },
        passenger: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            profileImageUrl: true,
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            content: true,
            createdAt: true,
            senderId: true,
            type: true,
            readAt: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    return conversations.map((conversation) => {
      const isDriver = conversation.driverId === userId;
      const other = isDriver ? conversation.passenger : conversation.driver;
      const lastMessage = conversation.messages[0] ?? null;

      return {
        id: conversation.id,
        reservationId: conversation.reservationId,
        tripId: conversation.tripId,
        tripLabel: `${conversation.trip.departureLabel} -> ${conversation.trip.destinationLabel}`,
        status: conversation.status,
        otherParticipant: {
          id: other.id,
          name: toDisplayName(other),
          email: other.email,
          image: other.profileImageUrl || null,
        },
        lastMessage: lastMessage
          ? {
              id: lastMessage.id,
              content: lastMessage.content,
              type: lastMessage.type,
              createdAt: lastMessage.createdAt.toISOString(),
              readAt: lastMessage.readAt?.toISOString() ?? null,
              isMine: lastMessage.senderId === userId,
            }
          : null,
        updatedAt: conversation.updatedAt.toISOString(),
      };
    });
  }

  async getOrCreateConversationByReservation(userId: string, reservationId: string) {
    const conversation = await this.conversationService.ensureConversationForReservation(
      userId,
      reservationId,
    );

    const isDriver = conversation.driverId === userId;
    const other = isDriver ? conversation.passenger : conversation.driver;

    return {
      id: conversation.id,
      reservationId: conversation.reservationId,
      tripId: conversation.tripId,
      tripLabel: `${conversation.trip.departureLabel} -> ${conversation.trip.destinationLabel}`,
      status: conversation.status,
      otherParticipant: {
        id: other.id,
        name: toDisplayName(other),
        email: other.email,
        image: other.profileImageUrl || null,
      },
      openedAt: conversation.openedAt.toISOString(),
      closedAt: conversation.closedAt?.toISOString() ?? null,
      updatedAt: conversation.updatedAt.toISOString(),
    };
  }

  async listConversationMessages(userId: string, conversationId: string) {
    await this.conversationService.getConversationForParticipant(userId, conversationId);

    const messages = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
      take: 500,
    });

    return messages.map((message) => ({
      id: message.id,
      conversationId: message.conversationId,
      content: message.content,
      type: message.type,
      readAt: message.readAt?.toISOString() ?? null,
      createdAt: message.createdAt.toISOString(),
      sender: {
        id: message.sender.id,
        name: toDisplayName(message.sender),
        email: message.sender.email,
      },
      isMine: message.senderId === userId,
    }));
  }

  async sendMessageToConversation(
    userId: string,
    conversationId: string,
    content: string,
  ) {
    const conversation = await this.conversationService.getConversationForParticipant(
      userId,
      conversationId,
    );
    this.conversationService.assertConversationCanSend(conversation);

    const trimmedContent = content.trim();

    const [created] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: {
          conversationId,
          senderId: userId,
          content: trimmedContent,
          type: 'TEXT',
        },
        include: {
          sender: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      }),
      this.prisma.conversation.update({
        where: { id: conversationId },
        data: {
          updatedAt: new Date(),
        },
      }),
    ]);

    const receiverId =
      conversation.driverId === userId
        ? conversation.passengerId
        : conversation.driverId;

    const senderName = toDisplayName(created.sender);

    await this.usersService.createNotificationForUser(receiverId, {
      type: 'message',
      title: 'Nouveau message',
      message: `${senderName} vous a envoye un message`,
      actionUrl: `/messages?reservationId=${conversation.reservationId}`,
    });

    return {
      id: created.id,
      conversationId: created.conversationId,
      content: created.content,
      type: created.type,
      readAt: created.readAt?.toISOString() ?? null,
      createdAt: created.createdAt.toISOString(),
      sender: {
        id: created.sender.id,
        name: senderName,
        email: created.sender.email,
      },
      isMine: true,
    };
  }

  async markConversationAsRead(userId: string, conversationId: string) {
    await this.conversationService.getConversationForParticipant(userId, conversationId);

    const result = await this.prisma.message.updateMany({
      where: {
        conversationId,
        senderId: { not: userId },
        readAt: null,
      },
      data: {
        readAt: new Date(),
      },
    });

    return {
      conversationId,
      updatedCount: result.count,
    };
  }

  // Legacy frontend compatibility
  async listThreadsForUser(userId: string) {
    const conversations = await this.listConversationsForUser(userId);
    return conversations.map((conversation) => ({
      reservationId: conversation.reservationId,
      tripId: conversation.tripId,
      tripLabel: conversation.tripLabel,
      otherUser: conversation.otherParticipant,
      lastMessage: conversation.lastMessage
        ? {
            id: conversation.lastMessage.id,
            content: conversation.lastMessage.content,
            createdAt: conversation.lastMessage.createdAt,
            isMine: conversation.lastMessage.isMine,
          }
        : null,
    }));
  }

  async getConversationForReservation(userId: string, reservationId: string) {
    const conversation = await this.conversationService.ensureConversationForReservation(
      userId,
      reservationId,
    );
    const messages = await this.listConversationMessages(userId, conversation.id);

    const isDriver = conversation.driverId === userId;
    const other = isDriver ? conversation.passenger : conversation.driver;

    return {
      reservationId: conversation.reservationId,
      tripId: conversation.tripId,
      tripLabel: `${conversation.trip.departureLabel} -> ${conversation.trip.destinationLabel}`,
      otherUser: {
        id: other.id,
        name: toDisplayName(other),
        email: other.email,
      },
      messages: messages.map((message) => ({
        id: message.id,
        content: message.content,
        createdAt: message.createdAt,
        sender: message.sender,
        isMine: message.isMine,
      })),
    };
  }

  async sendMessage(userId: string, reservationId: string, content: string) {
    const conversation = await this.conversationService.ensureConversationForReservation(
      userId,
      reservationId,
    );

    const created = await this.sendMessageToConversation(userId, conversation.id, content);

    return {
      id: created.id,
      content: created.content,
      createdAt: created.createdAt,
      sender: created.sender,
      isMine: true,
    };
  }

  async ensureUserCanAccessReservation(userId: string, reservationId: string): Promise<void> {
    await this.conversationService.ensureConversationForReservation(userId, reservationId);
  }
}
