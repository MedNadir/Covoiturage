import { Inject, Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type Redis from 'ioredis';
import { Server, Socket } from 'socket.io';
import { REDIS } from '../redis/redis.module';

type JwtSocketPayload = {
  sub?: string;
};

const WS_REDIS_TIMEOUT_MS = 300;
const WS_BRUTE_FORCE_WINDOW_MS = 60_000;
const WS_BRUTE_FORCE_MAX_ATTEMPTS = 15;

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly failedAuthByIp = new Map<
    string,
    { count: number; resetAt: number }
  >();

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(REDIS) private readonly redis: Redis | undefined,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const ip = this.getClientIp(client);

    if (this.isIpBlocked(ip)) {
      client.disconnect();
      return;
    }

    try {
      const token =
        typeof client.handshake.auth?.token === 'string'
          ? client.handshake.auth.token
          : null;

      if (!token) {
        this.registerFailedAuth(ip);
        client.disconnect();
        return;
      }

      const isBlacklisted = await this.getBlacklistState(token);
      if (isBlacklisted) {
        this.registerFailedAuth(ip);
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify<JwtSocketPayload>(token, {
        secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      });

      if (!payload.sub) {
        this.registerFailedAuth(ip);
        client.disconnect();
        return;
      }

      client.data.userId = payload.sub;
      client.join(payload.sub);
      this.clearFailedAuth(ip);
    } catch {
      this.registerFailedAuth(ip);
      client.disconnect();
    }
  }

  async emitToUser(
    userId: string,
    event: string,
    payload: unknown,
  ): Promise<void> {
    if (!this.server || !userId?.trim() || !event?.trim()) {
      return;
    }

    this.server.to(userId).emit(event, payload);
  }

  private async getBlacklistState(token: string): Promise<boolean> {
    if (!this.redis) {
      return false;
    }

    const isBlacklisted = await Promise.race([
      this.redis.get(`bl:jwt:${token}`),
      new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('redis_timeout')), WS_REDIS_TIMEOUT_MS),
      ),
    ]).catch((error) => {
      this.logger.warn(
        `ws_blacklist_check_failed:${(error as Error).message}`,
      );
      return null;
    });

    return Boolean(isBlacklisted);
  }

  private getClientIp(client: Socket): string {
    const forwardedFor = client.handshake.headers['x-forwarded-for'];
    if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
      return forwardedFor.split(',')[0].trim();
    }

    return client.handshake.address ?? 'unknown';
  }

  private isIpBlocked(ip: string): boolean {
    const now = Date.now();
    const state = this.failedAuthByIp.get(ip);
    if (!state) {
      return false;
    }

    if (state.resetAt <= now) {
      this.failedAuthByIp.delete(ip);
      return false;
    }

    return state.count >= WS_BRUTE_FORCE_MAX_ATTEMPTS;
  }

  private registerFailedAuth(ip: string): void {
    const now = Date.now();
    const current = this.failedAuthByIp.get(ip);

    if (!current || current.resetAt <= now) {
      this.failedAuthByIp.set(ip, {
        count: 1,
        resetAt: now + WS_BRUTE_FORCE_WINDOW_MS,
      });
      return;
    }

    current.count += 1;
    this.failedAuthByIp.set(ip, current);
  }

  private clearFailedAuth(ip: string): void {
    this.failedAuthByIp.delete(ip);
  }
}
