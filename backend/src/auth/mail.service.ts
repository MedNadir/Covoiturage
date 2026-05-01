import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sgMail from '@sendgrid/mail';
import * as nodemailer from 'nodemailer';
import { AppLoggerService } from '../core/logger/app-logger.service';

@Injectable()
export class MailService {
  constructor(
    private readonly configService: ConfigService,
    private readonly logger: AppLoggerService,
  ) {}

  private isProduction(): boolean {
    return (
      (this.configService.get<string>('NODE_ENV') ?? 'development') ===
      'production'
    );
  }

  private getSmtpConfig():
    | { host: string; port: number; user: string; pass: string; from: string }
    | null {
    const host = this.readEnvValue('SMTP_HOST').value;
    const portRaw = this.readEnvValue('SMTP_PORT').value;
    const user = this.readEnvValue('SMTP_USER').value;
    const pass = this.readEnvValue('SMTP_PASS').value;
    const from = this.readEnvValue('EMAIL_FROM').value;
    const port = Number(portRaw);

    if (!host || !user || !pass || !from || !Number.isFinite(port) || port <= 0) {
      return null;
    }

    return { host, port, user, pass, from };
  }

  private readEnvValue(key: string): { value: string; source: 'config' | 'process' | 'none' } {
    const configValueRaw = this.configService.get<string>(key);
    const configValue = typeof configValueRaw === 'string' ? configValueRaw.trim() : '';
    if (configValue.length > 0) {
      return { value: configValue, source: 'config' };
    }

    const processValueRaw = process.env[key];
    const processValue =
      typeof processValueRaw === 'string' ? processValueRaw.trim() : '';
    if (processValue.length > 0) {
      return { value: processValue, source: 'process' };
    }

    return { value: '', source: 'none' };
  }

  private getSendgridConfig(): { apiKey: string; from: string } | null {
    const apiKeyEntry = this.readEnvValue('SENDGRID_API_KEY');
    const fromEntry = this.readEnvValue('EMAIL_FROM');
    const apiKey = apiKeyEntry.value;
    const from = fromEntry.value;

    this.logger.debug(
      `sendgrid_config_check apiKeyConfigured=${apiKey.length > 0} fromConfigured=${from.length > 0} apiKeySource=${apiKeyEntry.source} fromSource=${fromEntry.source}`,
      MailService.name,
    );

    if (!apiKey || !from) {
      return null;
    }

    return { apiKey, from };
  }

  /**
   * Fail fast in production when no mail provider is configured.
   * This check is called before user lookup to avoid account enumeration leaks.
   */
  assertPasswordResetConfiguredOrThrow(): void {
    if (!this.isProduction()) {
      return;
    }

    if (this.getSendgridConfig() || this.getSmtpConfig()) {
      return;
    }

    this.logger.error(
      'password_reset_email_provider_missing',
      undefined,
      MailService.name,
    );
    throw new InternalServerErrorException(
      'Service email non configure pour le reset password',
    );
  }

  async sendPasswordResetEmail(email: string, resetUrl: string): Promise<void> {
    const sendgrid = this.getSendgridConfig();
    const smtp = this.getSmtpConfig();
    this.logger.debug(
      `mail_provider_resolution sendgridConfigured=${Boolean(sendgrid)} smtpConfigured=${Boolean(smtp)} env=${this.configService.get<string>('NODE_ENV') ?? 'development'}`,
      MailService.name,
    );

    // Dev mode: controlled logging keeps local testing simple without mail setup.
    if (!sendgrid && !smtp) {
      if (this.isProduction()) {
        this.logger.error(
          'password_reset_email_provider_missing',
          undefined,
          MailService.name,
        );
        throw new InternalServerErrorException(
          'Service email non configure pour le reset password',
        );
      }

      this.logger.warn(`password_reset_dev_link email=${email} url=${resetUrl}`);
      return;
    }

    const subject = 'Reinitialisation de votre mot de passe';
    const text = [
      'Vous avez demande la reinitialisation de votre mot de passe.',
      'Utilisez ce lien pour definir un nouveau mot de passe :',
      resetUrl,
      '',
      "Si vous n'etes pas a l'origine de cette demande, ignorez cet email.",
    ].join('\n');

    try {
      if (sendgrid) {
        this.logger.debug('mail_provider_selected provider=sendgrid', MailService.name);
        sgMail.setApiKey(sendgrid.apiKey);
        await sgMail.send({
          from: sendgrid.from,
          to: email,
          subject,
          text,
          html: `
            <p>Vous avez demande la reinitialisation de votre mot de passe.</p>
            <p>Utilisez ce lien pour definir un nouveau mot de passe : <a href="${resetUrl}">${resetUrl}</a></p>
            <p>Si vous n'etes pas a l'origine de cette demande, ignorez cet email.</p>
          `,
        });
      } else {
        this.logger.debug('mail_provider_selected provider=smtp', MailService.name);
        const transporter = nodemailer.createTransport({
          host: smtp!.host,
          port: smtp!.port,
          secure: smtp!.port === 465,
          auth: {
            user: smtp!.user,
            pass: smtp!.pass,
          },
        });

        await transporter.sendMail({
          from: smtp!.from,
          to: email,
          subject,
          text,
        });
      }

      this.logger.logHttp({
        event: 'password_reset_email_sent',
        email,
      });
    } catch (error) {
      this.logger.error(
        `password_reset_email_send_failed:${(error as Error).message}`,
        (error as Error).stack,
        MailService.name,
      );
      throw new InternalServerErrorException(
        "Echec d'envoi de l'email de reinitialisation",
      );
    }
  }
}
