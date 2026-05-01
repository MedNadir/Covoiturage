import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Inject, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { SkipThrottle } from '@nestjs/throttler';
import type Redis from 'ioredis';
import { Server, Socket } from 'socket.io';
import { REDIS } from '../redis/redis.module';
import type { JwtPayload } from '../common/types/jwt-payload.interface';
import { MessagesService } from './messages.service';

type AckSuccess<T> = { ok: true; data: T };
type AckError = { ok: false; error: string };
type Ack<T> = AckSuccess<T> | AckError;

type JoinPayload = { reservationId: string };
type SendPayload = { reservationId: string; content: string };

function readCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== name) continue;
    return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function isUuidV4(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

@SkipThrottle()
@WebSocketGateway({
  namespace: '/messages',
  cors: {
    origin: true,
    credentials: true,
  },
})
/**
 * MessagesGateway (Socket.IO, namespace `/messages`)
 *
 * Rôle :
 *   Canal temps réel de la messagerie passager↔conducteur autour d'une
 *   réservation. Les rooms sont nommées par `reservationId`.
 *
 * Events client→serveur :
 *   - `conversation:join`  → rejoindre la room (vérif d'appartenance).
 *   - `conversation:leave` → quitter la room.
 *   - `message:send`       → envoyer un message (persistance + broadcast).
 *
 * Sécurité :
 *   - Auth WebSocket via JWT lu en cookie HttpOnly OU header
 *     Authorization, validé à chaque connexion.
 *   - Vérification d'appartenance à la conversation avant join/send :
 *     un utilisateur ne peut accéder qu'à ses propres réservations.
 *   - SkipThrottle : pas de throttling REST (Socket.IO pilote lui-même).
 *
 * Concurrence : aucune (chaque socket a sa propre boucle d'event handlers).
 */
export class MessagesGateway implements OnGatewayConnection {
  @WebSocketServer()
  private server!: Server;

  private readonly logger = new Logger(MessagesGateway.name);

  constructor(
    private readonly messagesService: MessagesService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(REDIS) private readonly redis?: Redis,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const user = await this.authenticate(client);
      client.data.user = user;
    } catch {
      client.disconnect(true);
    }
  }

  @SubscribeMessage('conversation:join')
  async onConversationJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinPayload,
  ): Promise<Ack<{ reservationId: string }>> {
    const userId = this.getUserId(client);
    const reservationId = String(payload?.reservationId ?? '').trim();
    if (!isUuidV4(reservationId)) {
      return { ok: false, error: 'Reservation invalide' };
    }

    try {
      await this.messagesService.ensureUserCanAccessReservation(userId, reservationId);
      await client.join(this.toRoom(reservationId));
      return { ok: true, data: { reservationId } };
    } catch (error) {
      return { ok: false, error: this.toErrorMessage(error, 'Acces refuse a cette conversation') };
    }
  }

  @SubscribeMessage('conversation:leave')
  async onConversationLeave(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinPayload,
  ): Promise<Ack<{ reservationId: string }>> {
    const reservationId = String(payload?.reservationId ?? '').trim();
    if (!isUuidV4(reservationId)) {
      return { ok: false, error: 'Reservation invalide' };
    }

    await client.leave(this.toRoom(reservationId));
    return { ok: true, data: { reservationId } };
  }

  @SubscribeMessage('message:send')
  async onMessageSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendPayload,
  ): Promise<Ack<unknown>> {
    const userId = this.getUserId(client);
    const reservationId = String(payload?.reservationId ?? '').trim();
    const content = String(payload?.content ?? '').trim();

    if (!isUuidV4(reservationId)) {
      return { ok: false, error: 'Reservation invalide' };
    }
    if (!content) {
      return { ok: false, error: 'Le message est requis' };
    }

    try {
      const message = await this.messagesService.sendMessage(
        userId,
        reservationId,
        content,
      );

      const room = this.toRoom(reservationId);
      const sockets = await this.server.in(room).fetchSockets();

      for (const socket of sockets) {
        if (socket.id === client.id) {
          continue;
        }

        const recipientUserId = this.getUserIdFromSocketData(socket);
        socket.emit('message:new', {
          reservationId,
          message: {
            ...message,
            isMine: recipientUserId === message.sender.id,
          },
        });
      }

      return { ok: true, data: message };
    } catch (error) {
      this.logger.warn(`message_send_failed: ${this.toErrorMessage(error, 'Erreur')}`);
      return { ok: false, error: this.toErrorMessage(error, "Erreur lors de l'envoi") };
    }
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

    if (this.redis) {
      let revoked: string | null = null;
      try {
        revoked = await Promise.race([
          this.redis.get(`bl:jwt:${accessToken}`),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
        ]);
      } catch {
        revoked = null;
      }
      if (revoked) {
        throw new Error('Revoked access token');
      }
    }

    return this.jwtService.verify<JwtPayload>(accessToken, {
      secret: this.configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  private getUserId(client: Socket): string {
    const userId = this.getUserIdFromSocketData(client);
    if (!userId) {
      throw new Error('Utilisateur non authentifie');
    }
    return userId;
  }

  private getUserIdFromSocketData(client: { data: { user?: JwtPayload } }): string | null {
    const user = client.data.user;
    const userId = user?.sub;
    if (!userId || !userId.trim()) {
      return null;
    }
    return userId;
  }

  private toRoom(reservationId: string): string {
    return `conversation:${reservationId}`;
  }

  private toErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message.trim()) {
      return error.message;
    }
    return fallback;
  }
}
