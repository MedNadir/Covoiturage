import { ForbiddenException } from '@nestjs/common';
import { MessagesService } from './messages.service';

describe('MessagesService', () => {
  const prisma = {
    conversation: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
    message: {
      findMany: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  } as any;

  const conversationService = {
    ensureConversationForReservation: jest.fn(),
    getConversationForParticipant: jest.fn(),
    assertConversationCanSend: jest.fn(),
  } as any;

  const usersService = {
    createNotificationForUser: jest.fn(),
  } as any;

  const service = new MessagesService(prisma, conversationService, usersService);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('persists a message when conversation is open and user is participant', async () => {
    conversationService.getConversationForParticipant.mockResolvedValue({
      id: 'c1',
      reservationId: 'r1',
      driverId: 'd1',
      passengerId: 'p1',
      status: 'OPEN',
      reservation: { status: 'CONFIRMED' },
    });

    const createdMessage = {
      id: 'm1',
      conversationId: 'c1',
      content: 'Bonjour',
      type: 'TEXT',
      readAt: null,
      createdAt: new Date('2026-04-18T12:00:00.000Z'),
      sender: {
        id: 'p1',
        firstName: 'Paul',
        lastName: 'Martin',
        email: 'paul@test.com',
      },
    };

    prisma.$transaction.mockResolvedValue([createdMessage, {}]);

    const result = await service.sendMessageToConversation('p1', 'c1', ' Bonjour ');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(usersService.createNotificationForUser).toHaveBeenCalledTimes(1);
    expect(result.id).toBe('m1');
    expect(result.content).toBe('Bonjour');
  });

  it('rejects message send for non participant', async () => {
    conversationService.getConversationForParticipant.mockRejectedValue(
      new ForbiddenException('Acces interdit'),
    );

    await expect(
      service.sendMessageToConversation('x1', 'c1', 'test'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('marks received messages as read', async () => {
    conversationService.getConversationForParticipant.mockResolvedValue({
      id: 'c1',
      driverId: 'd1',
      passengerId: 'p1',
    });
    prisma.message.updateMany.mockResolvedValue({ count: 3 });

    const result = await service.markConversationAsRead('p1', 'c1');

    expect(prisma.message.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          conversationId: 'c1',
          senderId: { not: 'p1' },
          readAt: null,
        }),
      }),
    );
    expect(result.updatedCount).toBe(3);
  });
});
