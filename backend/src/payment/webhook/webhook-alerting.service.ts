import { Injectable } from '@nestjs/common';
import { AppLoggerService } from '../../core/logger/app-logger.service';

type WebhookCriticalAlertPayload = {
  eventType: string;
  eventId: string;
  paymentIntentId: string | null;
  reason: string;
};

@Injectable()
export class WebhookAlertingService {
  private readonly lastSentAtByKey = new Map<string, number>();
  private readonly minIntervalMs = 60_000;

  constructor(private readonly logger: AppLoggerService) {}

  emitCriticalDlqAlert(payload: WebhookCriticalAlertPayload): void {
    const key = `${payload.eventType}:${payload.reason}`;
    const now = Date.now();
    const previous = this.lastSentAtByKey.get(key) ?? 0;

    // Anti-spam local: garde un signal fort en logs sans saturer la sortie.
    if (now - previous < this.minIntervalMs) {
      return;
    }
    this.lastSentAtByKey.set(key, now);

    this.logger.error(
      `webhook_dlq_critical_alert event=${payload.eventType} id=${payload.eventId} pi=${payload.paymentIntentId ?? 'null'} reason=${payload.reason}`,
      undefined,
      WebhookAlertingService.name,
    );
  }
}

