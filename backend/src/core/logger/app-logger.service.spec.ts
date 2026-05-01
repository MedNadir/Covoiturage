import { ConsoleLogger } from '@nestjs/common';
import { AppLoggerService } from './app-logger.service';
import { RequestContextService } from '../request-context/request-context.service';

describe('AppLoggerService', () => {
  it('injects requestId from request context into logs', () => {
    const requestContext = new RequestContextService();
    const logger = new AppLoggerService(requestContext);
    const spy = jest
      .spyOn(ConsoleLogger.prototype, 'log')
      .mockImplementation(() => undefined);

    requestContext.run('req-logger-1', () => {
      logger.log('hello', 'TestContext');
    });

    expect(spy).toHaveBeenCalled();
    const formatted = String(spy.mock.calls[0][0]);
    expect(formatted).toContain('requestId');
    expect(formatted).toContain('req-logger-1');

    spy.mockRestore();
  });

  it('keeps the same requestId across controller -> service -> repository style calls', async () => {
    const requestContext = new RequestContextService();
    const logger = new AppLoggerService(requestContext);
    const spy = jest
      .spyOn(ConsoleLogger.prototype, 'log')
      .mockImplementation(() => undefined);

    const repository = async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      logger.logHttp({ event: 'repository_read' });
    };

    const service = async () => {
      logger.logHttp({ event: 'service_start' });
      await repository();
    };

    const controller = async () => {
      logger.logHttp({ event: 'controller_entry' });
      await service();
    };

    await requestContext.run('req-chain-42', controller);

    const renderedLogs = spy.mock.calls.map((call) => String(call[0]));
    expect(renderedLogs).toHaveLength(3);
    for (const line of renderedLogs) {
      expect(line).toContain('req-chain-42');
    }

    spy.mockRestore();
  });
});
