import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationProvider, useNotifications } from './NotificationContext';

type NotificationSocketHandler = (payload: unknown) => void;

const {
  getAllMock,
  markAsReadMock,
  markAllAsReadMock,
  deleteMock,
  connectSocketMock,
  disconnectSocketMock,
  socketRef,
} = vi.hoisted(() => {
  const socketRef: { handler: NotificationSocketHandler | null } = {
    handler: null,
  };

  return {
    getAllMock: vi.fn(),
    markAsReadMock: vi.fn(),
    markAllAsReadMock: vi.fn(),
    deleteMock: vi.fn(),
    connectSocketMock: vi.fn((handler: NotificationSocketHandler) => {
      socketRef.handler = handler;
      return { id: 'mock-socket' };
    }),
    disconnectSocketMock: vi.fn(() => {
      socketRef.handler = null;
    }),
    socketRef,
  };
});

vi.mock('../lib/api/notifications.api', () => ({
  notificationsApi: {
    getAll: getAllMock,
    markAsRead: markAsReadMock,
    markAllAsRead: markAllAsReadMock,
    delete: deleteMock,
  },
}));

vi.mock('./AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isLoading: false,
  }),
}));

vi.mock('./notification/socket.service', () => ({
  connectNotificationSocket: connectSocketMock,
  disconnectNotificationSocket: disconnectSocketMock,
}));

function Probe() {
  const { notifications, unreadCount, isLoading } = useNotifications();

  return (
    <div>
      <div data-testid="loading">{isLoading ? 'yes' : 'no'}</div>
      <div data-testid="total">{notifications.length}</div>
      <div data-testid="unread">{unreadCount}</div>
      <div data-testid="first-title">{notifications[0]?.title ?? ''}</div>
    </div>
  );
}

describe('NotificationContext', () => {
  beforeEach(() => {
    getAllMock.mockReset();
    markAsReadMock.mockReset();
    markAllAsReadMock.mockReset();
    deleteMock.mockReset();
    connectSocketMock.mockClear();
    disconnectSocketMock.mockClear();
    socketRef.handler = null;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('loads backend notifications and exposes unread counts', async () => {
    getAllMock.mockResolvedValue([
      {
        id: 'n1',
        type: 'booking',
        title: 'Nouvelle demande',
        message: 'Une nouvelle demande est arrivée.',
        createdAt: '2026-04-18T12:00:00.000Z',
        read: false,
        actionUrl: '/dashboard',
        metadata: {},
      },
    ]);

    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('no');
    });

    expect(screen.getByTestId('total').textContent).toBe('1');
    expect(screen.getByTestId('unread').textContent).toBe('1');
    expect(screen.getByTestId('first-title').textContent).toBe('Nouvelle demande');
    expect(connectSocketMock).toHaveBeenCalledTimes(1);
  });

  it('upserts incoming socket notifications', async () => {
    getAllMock.mockResolvedValue([]);

    const { unmount } = render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('no');
    });

    expect(screen.getByTestId('total').textContent).toBe('0');

    act(() => {
      socketRef.handler?.({
        id: 'n2',
        type: 'payment',
        title: 'Paiement confirmé',
        message: 'Votre paiement a été confirmé.',
        createdAt: '2026-04-18T12:05:00.000Z',
        read: false,
        actionUrl: '/dashboard',
        metadata: {
          reservationId: 'res_123',
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('total').textContent).toBe('1');
    });

    expect(screen.getByTestId('first-title').textContent).toBe('Paiement confirmé');
    unmount();
    expect(disconnectSocketMock).toHaveBeenCalledTimes(1);
  });
});
