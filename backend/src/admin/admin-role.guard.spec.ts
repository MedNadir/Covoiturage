import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AdminRoleGuard } from './admin-role.guard';

function createContext(userId: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user: { sub: userId } }),
    }),
  } as unknown as ExecutionContext;
}

describe('AdminRoleGuard', () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
  };
  const guard = new AdminRoleGuard(prisma as any);

  beforeEach(() => {
    prisma.user.findUnique.mockReset();
  });

  it('allows active ADMIN role from database', async () => {
    prisma.user.findUnique.mockResolvedValue({
      role: Role.ADMIN,
      isActive: true,
    });

    await expect(guard.canActivate(createContext('admin-id'))).resolves.toBe(
      true,
    );
  });

  it('rejects inactive or non-admin users', async () => {
    prisma.user.findUnique.mockResolvedValue({
      role: Role.ADMIN,
      isActive: false,
    });

    await expect(guard.canActivate(createContext('admin-id'))).rejects.toThrow(
      ForbiddenException,
    );
  });
});
