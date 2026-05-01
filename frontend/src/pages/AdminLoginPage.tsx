import { Navigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext';
import AuthPage from './AuthPage';

export default function AdminLoginPage() {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Chargement de la session...
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={user?.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard'} replace />;
  }

  return <AuthPage />;
}
