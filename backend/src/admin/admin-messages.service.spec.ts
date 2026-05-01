import { NotFoundException } from '@nestjs/common';
import { AdminMessagesService } from './admin-messages.service';

describe('AdminMessagesService', () => {
  it('lists conversations with last message projection', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: 'c1',
        reservationId: 'r1',
        tripId: 't1',
        driverId: 'd1',
        passengerId: 'p1',
        status: 'OPEN',
        updatedAt: '2026-01-01T00:00:00.000Z',
        messages: [{ id: 'm1' }],
      },
    ]);

    const prisma = { conversation: { findMany } } as any;
    const service = new AdminMessagesService(prisma);

    await expect(service.listConversations()).resolves.toEqual([
      {
        id: 'c1',
        reservationId: 'r1',
        tripId: 't1',
        driverId: 'd1',
        passengerId: 'p1',
        status: 'OPEN',
        updatedAt: '2026-01-01T00:00:00.000Z',
        lastMessage: { id: 'm1' },
      },
    ]);
  });

  it('returns conversation details', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 'c1', messages: [] });
    const prisma = { conversation: { findUnique } } as any;
    const service = new AdminMessagesService(prisma);

    await expect(service.getConversationById('c1')).resolves.toEqual({
      id: 'c1',
      messages: [],
    });
  });

  it('throws when conversation is missing', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const prisma = { conversation: { findUnique } } as any;
    const service = new AdminMessagesService(prisma);

    await expect(service.getConversationById('c1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
