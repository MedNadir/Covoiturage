import { Role } from '@prisma/client';
import { AdminUsersService } from './admin-users.service';

describe('AdminUsersService', () => {
  function createAuditLogMock() {
    return {
      logUpdateUserStatus: jest.fn(),
      logUpdateUserRole: jest.fn(),
    };
  }

  it('lists users with optional query', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'u1', email: 'a@a.ca' }]);
    const prisma = { user: { findMany } } as any;
    const auditLog = createAuditLogMock();
    const service = new AdminUsersService(prisma, auditLog as any);

    await expect(service.listUsers('alice')).resolves.toEqual([{ id: 'u1', email: 'a@a.ca' }]);
    expect(findMany).toHaveBeenCalled();
  });

  it('updates user status', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1',
          role: Role.PASSAGER,
          isActive: true,
        }),
        update: jest.fn().mockResolvedValue({ id: 'u1', isActive: false }),
      },
      refreshToken: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      $transaction: jest.fn().mockImplementation(async (callback) => callback(tx)),
    } as any;
    const auditLog = createAuditLogMock();
    const service = new AdminUsersService(prisma, auditLog as any);

    await expect(service.updateUserStatus('admin-1', 'u1', false)).resolves.toEqual({
      id: 'u1',
      isActive: false,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(auditLog.logUpdateUserStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-1',
        targetUserId: 'u1',
        previousIsActive: true,
        nextIsActive: false,
      }),
    );
  });

  it('updates user role and driver mode mapping', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1',
          role: Role.PASSAGER,
          isActive: true,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'u1',
          role: Role.CONDUCTEUR,
          isDriverMode: true,
        }),
      },
      refreshToken: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      $transaction: jest.fn().mockImplementation(async (callback) => callback(tx)),
    } as any;
    const auditLog = createAuditLogMock();
    const service = new AdminUsersService(prisma, auditLog as any);

    await expect(service.updateUserRole('admin-1', 'u1', Role.CONDUCTEUR)).resolves.toEqual({
      id: 'u1',
      role: Role.CONDUCTEUR,
      isDriverMode: true,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(auditLog.logUpdateUserRole).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-1',
        targetUserId: 'u1',
        previousRole: Role.PASSAGER,
        nextRole: Role.CONDUCTEUR,
      }),
    );
  });
});
