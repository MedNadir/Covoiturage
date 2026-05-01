import { io, type Socket } from 'socket.io-client';
import { getApiOrigin } from '../../lib/api/client';
import type { BackendNotification } from '../../lib/api/notifications.api';
import type { Notification } from './notification.service';

export type NotificationSocketPayload = BackendNotification | Notification;

export function connectNotificationSocket(
  onIncoming: (payload: NotificationSocketPayload) => void,
): Socket {
  const socket = io(`${getApiOrigin()}/notifications`, {
    withCredentials: true,
    transports: ['websocket', 'polling'],
  });

  socket.on('notification:new', onIncoming);
  return socket;
}

export function disconnectNotificationSocket(
  socket: Socket,
  onIncoming: (payload: NotificationSocketPayload) => void,
): void {
  socket.off('notification:new', onIncoming);
  socket.disconnect();
}
