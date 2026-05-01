import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { MailService } from './mail.service';

const sendMailMock = jest.fn();
const createTransportMock = jest.fn(() => ({
  sendMail: sendMailMock,
}));

jest.mock('nodemailer', () => ({
  createTransport: (...args: unknown[]) => createTransportMock(...args),
}));

describe('MailService', () => {
  const loggerMock = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    logHttp: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    sendMailMock.mockResolvedValue({ messageId: 'mail-1' });
  });

  it('throws explicit error in production when SMTP is not configured', () => {
    const config = {
      get: jest.fn((key: string) => {
        const map: Record<string, string> = {
          NODE_ENV: 'production',
          SMTP_HOST: '',
          SMTP_PORT: '',
          SMTP_USER: '',
          SMTP_PASS: '',
          EMAIL_FROM: '',
        };
        return map[key];
      }),
    } as unknown as ConfigService;

    const service = new MailService(config, loggerMock as unknown as AppLoggerService);

    expect(() => service.assertPasswordResetConfiguredOrThrow()).toThrow(
      InternalServerErrorException,
    );
    expect(loggerMock.error).toHaveBeenCalledWith(
      'password_reset_email_provider_missing',
      undefined,
      'MailService',
    );
  });

  it('logs reset link in non-production when SMTP is not configured', async () => {
    const config = {
      get: jest.fn((key: string) => {
        const map: Record<string, string> = {
          NODE_ENV: 'development',
          SMTP_HOST: '',
          SMTP_PORT: '',
          SMTP_USER: '',
          SMTP_PASS: '',
          EMAIL_FROM: '',
        };
        return map[key];
      }),
    } as unknown as ConfigService;

    const service = new MailService(config, loggerMock as unknown as AppLoggerService);

    await expect(
      service.sendPasswordResetEmail('dev@example.com', 'http://localhost/reset?token=abc'),
    ).resolves.toBeUndefined();

    expect(loggerMock.warn).toHaveBeenCalledWith(
      'password_reset_dev_link email=dev@example.com url=http://localhost/reset?token=abc',
    );
  });

  it('sends password reset email when SMTP is configured', async () => {
    const config = {
      get: jest.fn((key: string) => {
        const map: Record<string, string> = {
          NODE_ENV: 'production',
          SMTP_HOST: 'smtp.example.com',
          SMTP_PORT: '587',
          SMTP_USER: 'smtp-user',
          SMTP_PASS: 'smtp-pass',
          EMAIL_FROM: 'no-reply@example.com',
        };
        return map[key];
      }),
    } as unknown as ConfigService;

    const service = new MailService(config, loggerMock as unknown as AppLoggerService);

    await service.sendPasswordResetEmail(
      'user@example.com',
      'https://frontend.example/reset-password?token=tkn',
    );

    expect(createTransportMock).toHaveBeenCalled();
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'no-reply@example.com',
        to: 'user@example.com',
      }),
    );
    expect(loggerMock.logHttp).toHaveBeenCalledWith({
      event: 'password_reset_email_sent',
      email: 'user@example.com',
    });
  });
});
