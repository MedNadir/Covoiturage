import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { IdempotencyRequestStatus, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

type IdempotencyResult<T> = {
  replayed: boolean;
  value: T;
};

type ExecuteParams<T> = {
  scope: string;
  key: string | undefined;
  payload: unknown;
  ttlMs?: number;
  run: () => Promise<T>;
};

const DEFAULT_TTL_MS = 72 * 60 * 60 * 1000;
const STALE_PROCESSING_MS = 60_000;

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async execute<T>(params: ExecuteParams<T>): Promise<IdempotencyResult<T>> {
    const key = (params.key ?? '').trim();
    if (!key) {
      throw new BadRequestException('Idempotency-Key requis');
    }

    const scope = params.scope.trim();
    if (!scope) {
      throw new BadRequestException('Scope idempotence invalide');
    }

    const requestHash = this.hashPayload(params.payload);
    const ttlMs = params.ttlMs ?? DEFAULT_TTL_MS;
    const expiresAt = new Date(Date.now() + ttlMs);

    const lock = await this.acquire(scope, key, requestHash, expiresAt);

    if (lock.record.status === IdempotencyRequestStatus.SUCCEEDED) {
      return {
        replayed: true,
        value: lock.record.responseBody as T,
      };
    }

    if (lock.record.status === IdempotencyRequestStatus.FAILED) {
      this.throwStoredFailure(lock.record.errorCode, lock.record.errorBody);
    }

    if (!lock.owned) {
      throw new ConflictException('Une requete identique est deja en cours');
    }

    try {
      const value = await params.run();
      await this.prisma.idempotencyRequest.update({
        where: { id: lock.record.id },
        data: {
          status: IdempotencyRequestStatus.SUCCEEDED,
          responseCode: 200,
          responseBody: value as Prisma.InputJsonValue,
          errorCode: null,
          errorBody: Prisma.JsonNull,
        },
      });
      return { replayed: false, value };
    } catch (error) {
      const { statusCode, body } = this.serializeFailure(error);
      await this.prisma.idempotencyRequest.update({
        where: { id: lock.record.id },
        data: {
          status: IdempotencyRequestStatus.FAILED,
          errorCode: statusCode,
          errorBody: body as Prisma.InputJsonValue,
        },
      });
      throw error;
    }
  }

  private async acquire(
    scope: string,
    key: string,
    requestHash: string,
    expiresAt: Date,
  ): Promise<{
    owned: boolean;
    record: {
      id: string;
      status: IdempotencyRequestStatus;
      requestHash: string;
      updatedAt: Date;
      responseBody: Prisma.JsonValue | null;
      errorCode: number | null;
      errorBody: Prisma.JsonValue | null;
    };
  }> {
    const inserted = await this.prisma.idempotencyRequest.createMany({
      data: {
        scope,
        key,
        requestHash,
        status: IdempotencyRequestStatus.PROCESSING,
        expiresAt,
      },
      skipDuplicates: true,
    });

    if (inserted.count === 1) {
      const created = await this.prisma.idempotencyRequest.findUniqueOrThrow({
        where: { scope_key: { scope, key } },
        select: {
          id: true,
          status: true,
          requestHash: true,
          updatedAt: true,
          responseBody: true,
          errorCode: true,
          errorBody: true,
        },
      });
      return { owned: true, record: created };
    }

    const existing = await this.prisma.idempotencyRequest.findUnique({
      where: { scope_key: { scope, key } },
      select: {
        id: true,
        status: true,
        requestHash: true,
        updatedAt: true,
        responseBody: true,
        errorCode: true,
        errorBody: true,
      },
    });

    if (!existing) {
      throw new ConflictException('Conflit idempotence, veuillez reessayer');
    }

    if (existing.requestHash !== requestHash) {
      throw new ConflictException(
        'Idempotency-Key deja utilise avec un payload different',
      );
    }

    if (existing.status !== IdempotencyRequestStatus.PROCESSING) {
      return { owned: false, record: existing };
    }

    const isStale = Date.now() - existing.updatedAt.getTime() > STALE_PROCESSING_MS;
    if (!isStale) {
      return { owned: false, record: existing };
    }

    const takeover = await this.prisma.idempotencyRequest.updateMany({
      where: {
        id: existing.id,
        status: IdempotencyRequestStatus.PROCESSING,
        updatedAt: existing.updatedAt,
      },
      data: {
        expiresAt,
      },
    });

    if (takeover.count === 1) {
      const refreshed = await this.prisma.idempotencyRequest.findUniqueOrThrow({
        where: { id: existing.id },
        select: {
          id: true,
          status: true,
          requestHash: true,
          updatedAt: true,
          responseBody: true,
          errorCode: true,
          errorBody: true,
        },
      });
      return { owned: true, record: refreshed };
    }

    const latest = await this.prisma.idempotencyRequest.findUniqueOrThrow({
      where: { id: existing.id },
      select: {
        id: true,
        status: true,
        requestHash: true,
        updatedAt: true,
        responseBody: true,
        errorCode: true,
        errorBody: true,
      },
    });

    return { owned: false, record: latest };
  }

  private hashPayload(payload: unknown): string {
    const normalized = this.stableStringify(payload);
    return createHash('sha256').update(normalized).digest('hex');
  }

  private stableStringify(value: unknown): string {
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value);
    }

    if (Array.isArray(value)) {
      return `[${value.map((entry) => this.stableStringify(entry)).join(',')}]`;
    }

    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const fields = keys.map(
      (key) => `${JSON.stringify(key)}:${this.stableStringify(obj[key])}`,
    );
    return `{${fields.join(',')}}`;
  }

  private serializeFailure(error: unknown): {
    statusCode: number;
    body: Record<string, unknown>;
  } {
    if (error instanceof HttpException) {
      const response = error.getResponse();
      const body =
        typeof response === 'object' && response !== null
          ? (response as Record<string, unknown>)
          : { message: response };
      return {
        statusCode: error.getStatus(),
        body,
      };
    }

    return {
      statusCode: 500,
      body: { message: 'Erreur interne' },
    };
  }

  private throwStoredFailure(
    statusCode: number | null,
    body: Prisma.JsonValue | null,
  ): never {
    const safeStatus = statusCode && statusCode >= 400 ? statusCode : 409;
    const safeBody =
      body && typeof body === 'object'
        ? (body as Record<string, unknown>)
        : { message: 'Requete idempotente en echec' };
    throw new HttpException(safeBody, safeStatus);
  }

  private isPrismaCode(error: unknown, code: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === code
    );
  }
}

