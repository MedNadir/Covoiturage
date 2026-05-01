import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Conversation,
  ConversationStatus,
  ReservationStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const MESSAGING_ALLOWED_RESERVATION_STATUSES = new Set<ReservationStatus>([
  ReservationStatus.ACCEPTED_PAYMENT_PENDING,
  ReservationStatus.CONFIRMED,
]);

const MESSAGING_BLOCKED_MESSAGE =
  'La messagerie sera disponible apres acceptation du chauffeur.';

/**
 * ConversationService
 *
 * Rôle :
 *   Gère le cycle de vie des conversations entre passager et conducteur.
 *
 * Règle métier clé :
 *   La messagerie n'est ouverte qu'après acceptation du conducteur (statut
 *   ACCEPTED_PAYMENT_PENDING ou CONFIRMED). Avant ça, on renvoie un
 *   message bloquant pour ne pas exposer un canal de contact direct
 *   tant que la mise en relation n'est pas effective.
 *
 * Sécurité :
 *   - Toute lecture/écriture vérifie que l'utilisateur fait partie de la
 *     conversation (passenger OU driver de la réservation liée).
 */
@Injectable()
export class ConversationService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureConversationForReservation(userId: string, reservationId: string) {
    const reservation = await this.getReservationForParticipant(userId, reservationId);
    this.assertReservationAllowsMessaging(reservation.status);

    return this.prisma.conversation.upsert({
      where: { reservationId },
      update: {
        status: ConversationStatus.OPEN,
        closedAt: null,
      },
      create: {
        reservationId,
        tripId: reservation.tripId,
        driverId: reservation.trip.driverId,
        passengerId: reservation.passengerId,
        status: ConversationStatus.OPEN,
        openedAt: new Date(),
      },
      include: {
        trip: {
          select: {
            id: true,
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
      },
    });
  }

  async getConversationForParticipant(userId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        reservation: {
          select: {
            id: true,
            status: true,
          },
        },
        trip: {
          select: {
            id: true,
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
      },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation introuvable');
    }

    if (conversation.driverId !== userId && conversation.passengerId !== userId) {
      throw new ForbiddenException('Acces interdit a cette conversation');
    }

    this.assertReservationAllowsMessaging(conversation.reservation.status);

    return conversation;
  }

  assertConversationCanSend(conversation: Conversation & {
    reservation: { status: ReservationStatus };
  }): void {
    if (conversation.status !== ConversationStatus.OPEN) {
      throw new BadRequestException('La conversation est fermee');
    }

    this.assertReservationAllowsMessaging(conversation.reservation.status);
  }

  async getReservationForParticipant(userId: string, reservationId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        trip: {
          select: {
            id: true,
            driverId: true,
            departureLabel: true,
            destinationLabel: true,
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
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reservation introuvable');
    }

    if (reservation.passengerId !== userId && reservation.trip.driverId !== userId) {
      throw new ForbiddenException('Acces interdit a cette conversation');
    }

    return reservation;
  }

  assertReservationAllowsMessaging(status: ReservationStatus): void {
    if (!MESSAGING_ALLOWED_RESERVATION_STATUSES.has(status)) {
      throw new BadRequestException(MESSAGING_BLOCKED_MESSAGE);
    }
  }
}
