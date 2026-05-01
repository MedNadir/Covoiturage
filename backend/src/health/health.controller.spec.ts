import { HealthController } from './health.controller';
import { getThrottlerStorageRef } from '../core/config/config.module';

jest.mock('../core/config/config.module', () => ({
  getThrottlerStorageRef: jest.fn(),
}));

describe('HealthController', () => {
  const getThrottlerStorageRefMock = jest.mocked(getThrottlerStorageRef);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns ok status when throttler storage runs on redis', () => {
    getThrottlerStorageRefMock.mockReturnValue({
      getMode: () => 'redis',
      isFallbackActive: () => false,
    } as any);

    const controller = new HealthController();
    const result = controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.throttlerStorage).toEqual({
      mode: 'redis',
      fallbackActive: false,
    });
  });

  it('returns degraded status when throttler storage is in memory fallback', () => {
    getThrottlerStorageRefMock.mockReturnValue({
      getMode: () => 'memory',
      isFallbackActive: () => true,
    } as any);

    const controller = new HealthController();
    const result = controller.getHealth();

    expect(result.status).toBe('degraded');
    expect(result.throttlerStorage).toEqual({
      mode: 'memory',
      fallbackActive: true,
    });
  });
});