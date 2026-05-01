import { Injectable } from '@nestjs/common';
import {
  Counter,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';

@Injectable()
export class MetricsService {
  private static defaultsCollected = false;

  private readonly registry: Registry;
  private readonly httpRequestsTotal: Counter<string>;
  private readonly httpRequestDurationMs: Histogram<string>;
  private readonly stripeWebhookFailuresTotal: Counter<string>;

  constructor() {
    this.registry = new Registry();

    if (!MetricsService.defaultsCollected) {
      collectDefaultMetrics({ register: this.registry });
      MetricsService.defaultsCollected = true;
    }

    this.httpRequestsTotal = new Counter({
      name: 'http_requests_total',
      help: 'Nombre total de requetes HTTP',
      labelNames: ['method', 'path', 'status_code'],
      registers: [this.registry],
    });

    this.httpRequestDurationMs = new Histogram({
      name: 'http_request_duration_ms',
      help: 'Latence des requetes HTTP en millisecondes',
      labelNames: ['method', 'path', 'status_code'],
      buckets: [25, 50, 100, 250, 500, 1000, 2000, 5000],
      registers: [this.registry],
    });

    this.stripeWebhookFailuresTotal = new Counter({
      name: 'stripe_webhook_failures_total',
      help: 'Nombre total d echecs webhook Stripe',
      labelNames: ['reason'],
      registers: [this.registry],
    });
  }

  observeHttpRequest(
    method: string,
    path: string,
    statusCode: number,
    durationMs: number,
  ): void {
    const labels = {
      method: method.toUpperCase(),
      path,
      status_code: String(statusCode),
    };

    this.httpRequestsTotal.inc(labels);
    this.httpRequestDurationMs.observe(labels, durationMs);
  }

  incrementStripeWebhookFailure(reason: string): void {
    this.stripeWebhookFailuresTotal.inc({ reason });
  }

  async renderPrometheus(): Promise<string> {
    return this.registry.metrics();
  }

  getContentType(): string {
    return this.registry.contentType;
  }
}

