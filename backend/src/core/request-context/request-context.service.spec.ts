import { RequestContextService } from './request-context.service';

describe('RequestContextService', () => {
  it('keeps the same requestId across async boundaries', async () => {
    const service = new RequestContextService();

    await service.run('req-stable', async () => {
      const first = service.getRequestId();
      await new Promise((resolve) => setTimeout(resolve, 5));
      const second = service.getRequestId();

      expect(first).toBe('req-stable');
      expect(second).toBe('req-stable');
    });
  });

  it('isolates requestIds for concurrent requests', async () => {
    const service = new RequestContextService();

    const [first, second] = await Promise.all([
      service.run('req-a', async () => {
        await new Promise((resolve) => setTimeout(resolve, 15));
        return service.getRequestId();
      }),
      service.run('req-b', async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return service.getRequestId();
      }),
    ]);

    expect(first).toBe('req-a');
    expect(second).toBe('req-b');
    expect(first).not.toBe(second);
  });
});
