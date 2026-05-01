import { NotFoundException } from '@nestjs/common';
import { AdminNotificationsService } from './admin-notifications.service';

describe('AdminNotificationsService', () => {
  it('lists notifications with optional filters', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'n1' }]);
    const prisma = { userNotification: { findMany } } as any;
    const service = new AdminNotificationsService(prisma);

    await expect(
      service.listNotifications({ type: 'message', read: false, userId: 'user-1' }),
    ).resolves.toEqual([{ id: 'n1' }]);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: 'message',
          read: false,
          userId: 'user-1',
        },
      }),
    );
  });

  it('returns notification by id', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 'n1' });
    const prisma = { userNotification: { findUnique } } as any;
    const service = new AdminNotificationsService(prisma);

    await expect(service.getNotificationById('n1')).resolves.toEqual({ id: 'n1' });
  });

  it('throws when notification is missing', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const prisma = { userNotification: { findUnique } } as any;
    const service = new AdminNotificationsService(prisma);

    await expect(service.getNotificationById('n1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
