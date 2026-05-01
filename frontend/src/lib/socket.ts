import { io, type Socket } from 'socket.io-client';
import { API_BASE_URL, WS_URL } from './config';

let socket: Socket | null = null;

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function getSocketBaseUrl(): string {
  const rawApiBaseUrl = API_BASE_URL;

  try {
    const apiUrl = new URL(rawApiBaseUrl);

    if (typeof window !== 'undefined') {
      const frontendHost = window.location.hostname;
      if (
        isLoopbackHost(frontendHost) &&
        isLoopbackHost(apiUrl.hostname) &&
        frontendHost !== apiUrl.hostname
      ) {
        apiUrl.hostname = frontendHost;
      }
    }

    return `${apiUrl.protocol}//${apiUrl.host}`;
  } catch {
    return WS_URL;
  }
}

export function connectSocket(token?: string): Socket {
  if (socket) {
    socket.disconnect();
    socket = null;
  }

  socket = io(getSocketBaseUrl(), {
    auth: token ? { token } : {},
    withCredentials: true,
  });

  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket(): void {
  if (!socket) {
    return;
  }

  socket.disconnect();
  socket = null;
}
