import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { FileStorageService } from './file-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '@prisma/client';
import { NotificationsGateway } from './notifications.gateway';

describe('UsersService', () => {
  let service: UsersService;
  let prismaMock: any;

  beforeEach(async () => {
    prismaMock = {
      $transaction: jest.fn(async (operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      refreshToken: {
        updateMany: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prismaMock },
        {
          provide: FileStorageService,
          useValue: {
            saveProfileImage: jest.fn(),
            deleteProfileImage: jest.fn(),
            validateImageFile: jest.fn(),
          },
        },
        {
          provide: NotificationsGateway,
          useValue: {
            emitNotification: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getMyProfile', () => {
    it('should return user profile from db', async () => {
      const mockUser = {
        id: 'test-id',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        role: 'PASSAGER',
        isActive: true,
        isDriverMode: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      prismaMock.user.findUnique.mockResolvedValue(mockUser);

      const result = await service.getMyProfile('test-id');

      expect(result.id).toBe('test-id');
      expect(result.email).toBe('test@example.com');
      expect(result.isDriver).toBe(false);
    });
  });

  describe('setMyDriverMode', () => {
    it('should activate driver mode and set role CONDUCTEUR for non-admin user', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u1',
        role: Role.PASSAGER,
      });
      prismaMock.user.update.mockResolvedValue({
        id: 'u1',
        email: 'u1@example.com',
        firstName: 'U',
        lastName: 'One',
        role: Role.CONDUCTEUR,
        isActive: true,
        isDriverMode: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.setMyDriverMode('u1', true);

      expect(prismaMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          data: expect.objectContaining({
            isDriverMode: true,
            role: Role.CONDUCTEUR,
          }),
        }),
      );
      expect(result.isDriver).toBe(true);
    });

    it('should keep role ADMIN when deactivating driver mode', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'admin-id',
        role: Role.ADMIN,
      });
      prismaMock.user.update.mockResolvedValue({
        id: 'admin-id',
        email: 'admin@example.com',
        firstName: 'Admin',
        lastName: 'Root',
        role: Role.ADMIN,
        isActive: true,
        isDriverMode: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.setMyDriverMode('admin-id', false);

      expect(prismaMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            isDriverMode: false,
            role: Role.ADMIN,
          }),
        }),
      );
      expect(result.role).toBe(Role.ADMIN);
      expect(result.isDriver).toBe(false);
    });
  });

  describe('updateMyProfile', () => {
    it('should update only provided fields', async () => {
      prismaMock.user.update.mockResolvedValue({
        id: 'u1',
        email: 'u1@example.com',
        firstName: 'Alice',
        lastName: 'One',
        role: Role.PASSAGER,
        isActive: true,
        isDriverMode: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.updateMyProfile('u1', {
        firstName: 'Alice',
        lastName: undefined,
      });

      expect(prismaMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          data: { firstName: 'Alice' },
        }),
      );
      expect(result.firstName).toBe('Alice');
      expect(result.isDriver).toBe(false);
    });

    it('should throw NotFoundException when prisma reports missing user', async () => {
      prismaMock.user.update.mockRejectedValue({ code: 'P2025' });

      await expect(
        service.updateMyProfile('missing-user', { firstName: 'Test' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('changeMyPassword', () => {
    it('should update password and revoke active refresh tokens', async () => {
      const oldPasswordHash = await bcrypt.hash('AncienMotdepasse123', 12);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u1',
        passwordHash: oldPasswordHash,
      });
      prismaMock.user.update.mockResolvedValue({ id: 'u1' });
      prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 2 });

      const result = await service.changeMyPassword('u1', {
        currentPassword: 'AncienMotdepasse123',
        newPassword: 'NouveauMotdepasse123',
        confirmPassword: 'NouveauMotdepasse123',
      });

      expect(result).toEqual({ success: true, message: 'Mot de passe modifie' });
      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
      expect(prismaMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'u1' } }),
      );
      expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1', revokedAt: null } }),
      );
    });

    it('should reject when current password is invalid', async () => {
      const oldPasswordHash = await bcrypt.hash('AncienMotdepasse123', 12);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u1',
        passwordHash: oldPasswordHash,
      });

      await expect(
        service.changeMyPassword('u1', {
          currentPassword: 'MauvaisMotdepasse123',
          newPassword: 'NouveauMotdepasse123',
          confirmPassword: 'NouveauMotdepasse123',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should reject when new password equals current password', async () => {
      const oldPasswordHash = await bcrypt.hash('AncienMotdepasse123', 12);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u1',
        passwordHash: oldPasswordHash,
      });

      await expect(
        service.changeMyPassword('u1', {
          currentPassword: 'AncienMotdepasse123',
          newPassword: 'AncienMotdepasse123',
          confirmPassword: 'AncienMotdepasse123',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should reject when confirmation does not match', async () => {
      const oldPasswordHash = await bcrypt.hash('AncienMotdepasse123', 12);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u1',
        passwordHash: oldPasswordHash,
      });

      await expect(
        service.changeMyPassword('u1', {
          currentPassword: 'AncienMotdepasse123',
          newPassword: 'NouveauMotdepasse123',
          confirmPassword: 'DifferentMotdepasse123',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
