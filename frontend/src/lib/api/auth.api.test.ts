import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('authApi.login', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.restoreAllMocks());

  it('appelle POST /auth/login avec le payload', async () => {
    const apiRequest = vi
      .fn()
      .mockResolvedValue({ user: { id: 'u1', email: 'a@b.c' }, message: 'ok' });
    vi.doMock('./client', () => ({ apiRequest }));

    const { authApi } = await import('./auth.api');
    const out = await authApi.login({ email: 'a@b.c', password: 'pw' });

    expect(apiRequest).toHaveBeenCalledWith('/auth/login', {
      method: 'POST',
      body: { email: 'a@b.c', password: 'pw' },
    });
    expect(out).toBeTruthy();
  });

  it('appelle POST /auth/refresh sans payload', async () => {
    const apiRequest = vi.fn().mockResolvedValue({ success: true });
    vi.doMock('./client', () => ({ apiRequest }));

    const { authApi } = await import('./auth.api');
    await authApi.refresh();

    expect(apiRequest).toHaveBeenCalledWith('/auth/refresh', { method: 'POST' });
  });
});
