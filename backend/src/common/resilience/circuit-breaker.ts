import { Logger } from '@nestjs/common';

/**
 * Circuit-breaker minimal sans dependance externe.
 * Etats: closed -> open (apres N echecs) -> half-open (apres cooldown) -> closed.
 * Usage: const cb = new CircuitBreaker('stripe'); await cb.exec(() => stripe.call());
 */
export type CircuitBreakerOptions = {
  failureThreshold?: number; // ouvre apres N echecs consecutifs
  cooldownMs?: number; // delai avant tentative half-open
};

export class CircuitBreakerOpenError extends Error {
  constructor(name: string) {
    super(`circuit_open:${name}`);
    this.name = 'CircuitBreakerOpenError';
  }
}

type State = 'closed' | 'open' | 'half-open';

export class CircuitBreaker {
  private readonly logger: Logger;
  private state: State = 'closed';
  private failures = 0;
  private nextAttemptAt = 0;
  private readonly threshold: number;
  private readonly cooldownMs: number;

  constructor(
    private readonly name: string,
    opts: CircuitBreakerOptions = {},
  ) {
    this.threshold = opts.failureThreshold ?? 5;
    this.cooldownMs = opts.cooldownMs ?? 30_000;
    this.logger = new Logger(`CircuitBreaker:${name}`);
  }

  getState(): State {
    return this.state;
  }

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'open') {
      if (Date.now() < this.nextAttemptAt) {
        throw new CircuitBreakerOpenError(this.name);
      }
      this.state = 'half-open';
      this.logger.warn(`circuit_half_open name=${this.name}`);
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure(err);
      throw err;
    }
  }

  private onSuccess(): void {
    if (this.state !== 'closed') {
      this.logger.log(`circuit_closed name=${this.name}`);
    }
    this.state = 'closed';
    this.failures = 0;
  }

  private onFailure(err: unknown): void {
    this.failures += 1;
    if (
      this.state === 'half-open' ||
      this.failures >= this.threshold
    ) {
      this.state = 'open';
      this.nextAttemptAt = Date.now() + this.cooldownMs;
      this.logger.error(
        `circuit_open name=${this.name} failures=${this.failures} reason=${(err as Error).message}`,
      );
    }
  }
}
