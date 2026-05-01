import { createBrowserRouter } from 'react-router';
import AuthPage from './pages/AuthPage';
import AdminLoginPage from './pages/AdminLoginPage';
import ForgotPasswordPage, { ResetPasswordPage } from './pages/ForgotPasswordPage';
import Dashboard from './components/Dashboard';
import AdminDashboard from './components/AdminDashboard';
import AdminUsers from './components/AdminUsers';
import AdminRides from './components/AdminRides';
import AdminReservations from './components/AdminReservations';
import AdminPayments from './components/AdminPayments';
import AdminDiagnostics from './components/AdminDiagnostics';
import AdminNotifications from './components/AdminNotifications';
import AdminMessages from './components/AdminMessages';
import { Profile } from './components/Profile';
import { NotificationsPage } from './components/NotificationsPage';
import { MessagesPage } from './components/MessagesPage';
import { HistoryPage } from './components/HistoryPage';
import { HelpPage } from './components/HelpPage';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AdminRoute } from './components/auth/AdminRoute';

export const router = createBrowserRouter([
  {
    path: '/',
    Component: AuthPage,
  },
  {
    path: '/forgot-password',
    element: <ForgotPasswordPage />,
  },
  {
    path: '/reset-password',
    element: <ResetPasswordPage />,
  },
  {
    path: '/admin/login',
    Component: AdminLoginPage,
  },
  {
    Component: ProtectedRoute,
    children: [
      {
        path: '/dashboard',
        Component: Dashboard,
      },
      {
        path: '/profile',
        Component: Profile,
      },
      {
        path: '/notifications',
        Component: NotificationsPage,
      },
      {
        path: '/messages',
        Component: MessagesPage,
      },
      {
        path: '/history',
        Component: HistoryPage,
      },
      {
        path: '/help',
        Component: HelpPage,
      },
    ],
  },
  {
    Component: AdminRoute,
    children: [
      {
        path: '/admin/dashboard',
        Component: AdminDashboard,
      },
      {
        path: '/admin/users',
        Component: AdminUsers,
      },
      {
        path: '/admin/trips',
        Component: AdminRides,
      },
      {
        path: '/admin/reservations',
        Component: AdminReservations,
      },
      {
        path: '/admin/payments',
        Component: AdminPayments,
      },
      {
        path: '/admin/diagnostics',
        Component: AdminDiagnostics,
      },
      {
        path: '/admin/notifications',
        Component: AdminNotifications,
      },
      {
        path: '/admin/messages',
        Component: AdminMessages,
      },
    ],
  },
]);
