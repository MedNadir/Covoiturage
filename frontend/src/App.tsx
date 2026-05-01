import { RouterProvider } from 'react-router';
import { router } from './routes';
import { AppProvider } from './contexts/AppContext';
import { AuthProvider } from './contexts/AuthContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { SyncDriverMode } from './components/SyncDriverMode';

export default function App() {
  return (
    <ThemeProvider>
      <AppProvider>
        <AuthProvider>
          <NotificationProvider>
            {/* Synchronise AppContext.isDriverMode avec AuthContext.user.isDriverMode */}
            <SyncDriverMode />

            <RouterProvider router={router} />
          </NotificationProvider>
        </AuthProvider>
      </AppProvider>
    </ThemeProvider>
  );
}