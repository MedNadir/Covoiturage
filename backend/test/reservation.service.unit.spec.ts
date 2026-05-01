import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { ReservationService } from '../src/reservation/reservation.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TripService } from '../src/trip/trip.service';

describe('ReservationService (unit)', () => {
  let service: ReservationService;
  let prisma: any;
  let tripService: { updateSeatsAfterReservation: jest.Mock };

  beforeEach(async () => {
    prisma = {
      trip: { findUnique: jest.fn(), update: jest.fn() },
      reservation: {
        aggregate: jest.fn(),
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn(async (fn) => fn(prisma)),
    };
    tripService = {
      updateSeatsAfterReservation: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservationService,
        { provide: PrismaService, useValue: prisma },
        { provide: TripService, useValue: tripService },
      ],
    }).compile();

    service = module.get<ReservationService>(ReservationService);
  });

  it('creates reservation as PENDING', async () => {
    prisma.trip.findUnique.mockResolvedValue({
      id: 'trip1',
      status: 'ACTIVE',
      driverId: 'driver1',
      availableSeats: 3,
      totalSeats: 3,
    });
    prisma.reservation.create.mockResolvedValue({
      id: 'r1',
      status: 'PENDING',
    });

    const result = await service.createReservation('passenger1', 'trip1', 1);

    expect(result).toEqual({ id: 'r1', status: 'PENDING' });
    expect(prisma.reservation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PENDING' }),
      }),
    );
  });

  it('accepts pending reservation and updates bookedSeats', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r1',
      tripId: 'trip1',
      seatsReserved: 1,
      status: 'PENDING',
      trip: {
        id: 'trip1',
        status: 'ACTIVE',
        driverId: 'driver1',
        availableSeats: 3,
        totalSeats: 3,
        bookedSeats: 0,
      },
    });
    prisma.reservation.update.mockResolvedValue({
      id: 'r1',
      status: 'ACCEPTED',
    });

    const result = await service.acceptReservation('r1', 'driver1');

    expect(result).toEqual({ id: 'r1', status: 'ACCEPTED' });
    expect(tripService.updateSeatsAfterReservation).toHaveBeenCalledWith(
      'trip1',
      prisma,
    );
  });

  it('rejects acceptance when not enough seats', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r1',
      tripId: 'trip1',
      seatsReserved: 2,
      status: 'PENDING',
      trip: {
        id: 'trip1',
        status: 'ACTIVE',
        driverId: 'driver1',
        availableSeats: 0,
        totalSeats: 2,
        bookedSeats: 2,
      },
    });

    await expect(
      service.acceptReservation('r1', 'driver1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tripService.updateSeatsAfterReservation).not.toHaveBeenCalled();
  });
});
