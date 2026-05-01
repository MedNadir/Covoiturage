import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { UserStatsService } from './user-stats.service';
import { SetDriverModeDto } from './dto/set-driver-mode.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

describe('UsersController', () => {
  let controller: UsersController;

  const usersServiceMock = {
    getMyProfile: jest.fn(),
    updateMyProfile: jest.fn(),
    setMyDriverMode: jest.fn(),
    changeMyPassword: jest.fn(),
  };
  const userStatsServiceMock = {
    getUserStats: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: UsersService, useValue: usersServiceMock },
        { provide: UserStatsService, useValue: userStatsServiceMock },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should load profile for current user id', async () => {
    usersServiceMock.getMyProfile.mockResolvedValue({ id: 'user-123' });
    const currentUser = { sub: 'user-123' } as any;

    await controller.getMyProfile(currentUser);

    expect(usersServiceMock.getMyProfile).toHaveBeenCalledWith('user-123');
  });

  it('should update profile for current user id', async () => {
    usersServiceMock.updateMyProfile.mockResolvedValue({ id: 'user-123' });
    const currentUser = { sub: 'user-123' } as any;
    const dto = { firstName: 'Alice', lastName: 'Doe' };

    await controller.updateMyProfile(currentUser, dto);

    expect(usersServiceMock.updateMyProfile).toHaveBeenCalledWith(
      'user-123',
      dto,
    );
  });

  it('should set driver mode for current user id', async () => {
    usersServiceMock.setMyDriverMode.mockResolvedValue({ isDriver: true });
    const currentUser = { sub: 'user-123' } as any;
    const dto: SetDriverModeDto = { enabled: true };

    await controller.setMyDriverMode(currentUser, dto);

    expect(usersServiceMock.setMyDriverMode).toHaveBeenCalledWith(
      'user-123',
      true,
    );
  });

  it('should change password for current user id', async () => {
    usersServiceMock.changeMyPassword.mockResolvedValue({ success: true });
    const currentUser = { sub: 'user-123' } as any;
    const dto: ChangePasswordDto = {
      currentPassword: 'AncienMotdepasse123',
      newPassword: 'NouveauMotdepasse123',
      confirmPassword: 'NouveauMotdepasse123',
    };

    await controller.changeMyPassword(currentUser, dto);

    expect(usersServiceMock.changeMyPassword).toHaveBeenCalledWith(
      'user-123',
      dto,
    );
  });
});
