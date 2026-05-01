import { Injectable } from '@nestjs/common';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';

@Injectable()
export class ReservationNotificationService {
  private static readonly NOTIFICATION_MAX_ATTEMPTS = 2;
  private static readonly RETRY_DELAY_MS = 150;

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly logger: AppLoggerService,
  ) {}

  async notifyDriverReservationRequested(input: {
    passengerId: string;
    tripId: string;
    reservationId: string;
  }): Promise<void> {
    try {
      const [trip, passenger] = await Promise.all([
        this.prisma.trip.findUnique({
          where: { id: input.tripId },
          select: { driverId: true },
        }),
        this.prisma.user.findUnique({
          where: { id: input.passengerId },
          select: { firstName: true, lastName: true, email: true },
        }),
      ]);

      if (!trip?.driverId || !passenger) {
        return;
      }

      const passengerName =
        [passenger.firstName, passenger.lastName]
          .filter(Boolean)
          .join(' ')
          .trim() || passenger.email;

      await this.notifyWithRetry({
        userId: trip.driverId,
        event: 'reservation_requested_driver',
        title: 'Nouvelle demande de reservation',
        message: `${passengerName} a envoye une demande de reservation`,
        actionUrl: `/messages?reservationId=${input.reservationId}`,
      });
    } catch (error) {
      this.logger.warn(
        `reservation_notification_failed:reservation_requested_driver:${input.reservationId}:${(error as Error).message}`,
      );
    }
  }

  async notifyPassengerReservationRequested(
    passengerId: string,
    tripId: string,
    reservationId: string,
  ): Promise<void> {
    try {
      const trip = await this.prisma.trip.findUnique({
        where: { id: tripId },
        select: {
          departureLabel: true,
          destinationLabel: true,
        },
      });

      const route = trip
        ? `${trip.departureLabel} -> ${trip.destinationLabel}`
        : 'ce trajet';

      await this.notifyWithRetry({
        userId: passengerId,
        event: 'reservation_requested_passenger',
        title: 'Demande envoyee',
        message: `Votre demande est envoyee. Vous pouvez contacter le conducteur pour ${route}`,
        actionUrl: `/messages?reservationId=${reservationId}`,
      });
    } catch (error) {
      this.logger.warn(
        `reservation_notification_failed:reservation_requested_passenger:${reservationId}:${(error as Error).message}`,
      );
    }
  }

  async notifyPassengerReservationAccepted(
    passengerId: string,
    tripId: string,
    reservationId: string,
  ): Promise<void> {
    try {
      await this.notifyWithRetry({
        userId: passengerId,
        event: 'reservation_accepted',
        title: 'Reservation acceptee',
        message: 'Votre demande a ete acceptee. Vous pouvez maintenant payer',
        actionUrl: `/dashboard?tripId=${tripId}&reservationId=${reservationId}`,
      });
    } catch (error) {
      this.logger.warn(
        `reservation_notification_failed:reservation_accepted:${reservationId}:${(error as Error).message}`,
      );
    }
  }

  async notifyPassengerReservationDeclined(
    passengerId: string,
    tripId: string,
    reservationId: string,
  ): Promise<void> {
    try {
      await this.notifyWithRetry({
        userId: passengerId,
        event: 'reservation_declined',
        title: 'Reservation refusee',
        message: 'Votre demande a ete refusee',
        actionUrl: `/dashboard?tripId=${tripId}&reservationId=${reservationId}`,
      });
    } catch (error) {
      this.logger.warn(
        `reservation_notification_failed:reservation_declined:${reservationId}:${(error as Error).message}`,
      );
    }
  }

  private async notifyWithRetry(input: {
    userId: string;
    event: string;
    title: string;
    message: string;
    actionUrl: string;
  }): Promise<void> {
    for (
      let attempt = 1;
      attempt <= ReservationNotificationService.NOTIFICATION_MAX_ATTEMPTS;
      attempt += 1
    ) {
      try {
        await this.usersService.createNotificationForUser(input.userId, {
          type: 'booking',
          title: input.title,
          message: input.message,
          actionUrl: input.actionUrl,
        });
        return;
      } catch (error) {
        const retryable = this.isRetryableNotificationError(error);
        this.logger.warn(
          `reservation_notification_attempt_failed:${input.event}:${input.userId}:attempt=${attempt}:retryable=${retryable}:error=${(error as Error).message}`,
        );

        if (
          !retryable ||
          attempt === ReservationNotificationService.NOTIFICATION_MAX_ATTEMPTS
        ) {
          return;
        }

        await this.sleep(ReservationNotificationService.RETRY_DELAY_MS * attempt);
      }
    }
  }

  private isRetryableNotificationError(error: unknown): boolean {
    const prismaCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';

    if (['P1001', 'P1002', 'P1017', 'P2024', 'P2034'].includes(prismaCode)) {
      return true;
    }

    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'object' &&
            error !== null &&
            'message' in error &&
            typeof (error as { message?: unknown }).message === 'string'
          ? (error as { message: string }).message
          : '';

    return /timeout|temporar|network|connection|econnreset|etimedout/i.test(
      message,
    );
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}
