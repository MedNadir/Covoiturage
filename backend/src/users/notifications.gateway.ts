import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Inject, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type Redis from 'ioredis';
import { verify } from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import type { JwtPayload } from '../common/types/jwt-payload.interface';
import { REDIS } from '../redis/redis.module';

type RealtimeNotification = {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  actionUrl?: string;
  time: string;
  createdAt: string;
  updatedAt: string;
};

function readCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx < 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key !== name) continue;
    return decodeURIComponent(pair.slice(idx + 1).trim());
  }
  return null;
}

@SkipThrottle()
@WebSocketGateway({
  namespace: '/notifications',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class NotificationsGateway implements OnGatewayConnection {
  private readonly isProd: boolean;
  private redisWarningLogged = false;
  private static readonly logger = new Logger('NotificationsGateway');

  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly configService: ConfigService,
    @Inject(REDIS) private readonly redis?: Redis,
  ) {
    this.isProd =
      (this.configService.get<string>('NODE_ENV') ?? 'development') ===
      'production';
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const payload = await this.authenticate(client);
      client.join(this.toUserRoom(payload.sub));
      client.data.userId = payload.sub;
    } catch {
      client.disconnect(true);
    }
  }

  emitNotification(userId: string, notification: RealtimeNotification): void {
    this.server.to(this.toUserRoom(userId)).emit('notification:new', notification);
  }

  private toUserRoom(userId: string): string {
    return `user:${userId}`;
  }

  private async authenticate(client: Socket): Promise<JwtPayload> {
    const cookieHeader =
      typeof client.handshake.headers.cookie === 'string'
        ? client.handshake.headers.cookie
        : undefined;

    const accessToken = readCookie(cookieHeader, 'access_token');
    if (!accessToken) {
      throw new Error('Missing access token');
    }

    if (!this.redis) {
      if (this.isProd) {
        this.logRedisDegradedOnce('redis_client_missing');
        throw new Error('Session indisponible');
      }
    } else {
      let revoked: string | null = null;
      try {
        revoked = await Promise.race([
          this.redis.get(`bl:jwt:${accessToken}`),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
        ]);
      } catch (error) {
        if (this.isProd) {
          this.logRedisDegradedOnce((error as Error).message);
          throw new Error('Session indisponible');
        }
      }
      if (revoked) {
        throw new Error('Revoked access token');
      }
    }

    const payload = verify(
      accessToken,
      this.configService.getOrThrow<string>('JWT_SECRET'),
    ) as JwtPayload;

    if (!payload?.sub) {
      throw new Error('Invalid token payload');
    }

    return payload;
  }

  private logRedisDegradedOnce(reason: string): void {
    if (this.redisWarningLogged) {
      return;
    }
    this.redisWarningLogged = true;
    NotificationsGateway.logger.warn(
      `ws_jwt_blacklist_redis_unavailable:${reason}`,
    );
  }
}
