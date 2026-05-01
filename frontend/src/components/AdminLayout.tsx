import { ReactNode, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import {
  Bell,
  CalendarCheck,
  LayoutDashboard,
  LogOut,
  MapPinned,
  MessageSquare,
  Menu,
  SearchCode,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from './ui/button';
import { useTheme } from '../contexts/ThemeContext';
import { Moon, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface AdminLayoutProps {
  children: ReactNode;
}

const menuItems = [
  { to: '/admin/dashboard', label: "Vue d'ensemble", icon: LayoutDashboard },
  { to: '/admin/users', label: 'Utilisateurs', icon: Users },
  { to: '/admin/trips', label: 'Trajets', icon: MapPinned },
  { to: '/admin/reservations', label: 'Reservations', icon: CalendarCheck },
  { to: '/admin/payments', label: 'Paiements', icon: Wallet },
  { to: '/admin/diagnostics', label: 'Diagnostics', icon: SearchCode },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell },
  { to: '/admin/messages', label: 'Messages', icon: MessageSquare },
] as const;

export function AdminLayout({ children }: AdminLayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-gradient-to-r from-red-600 to-orange-600 text-white shadow-lg sticky top-0 z-40">
        <div className="flex items-center justify-between px-4 py-4">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden text-white hover:bg-white/20"
            >
              {sidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </Button>
            <div className="flex items-center gap-3">
              <Shield className="w-8 h-8" />
              <div>
                <h1 className="font-bold text-lg">Administration</h1>
                <p className="text-xs text-white/80">College La Cite Covoiturage</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleTheme}
              className="text-white hover:bg-white/20"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </Button>
            <div className="hidden sm:block text-right">
              <p className="font-medium text-sm">{user?.name}</p>
              <p className="text-xs text-white/80">{user?.email}</p>
            </div>
            <Button
              onClick={() => void handleLogout()}
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/20"
            >
              <LogOut className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </header>

      <div className="flex">
        <aside
          className={`fixed lg:sticky top-0 left-0 h-screen bg-card border-r border-border w-64 transition-transform duration-300 z-30 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <nav className="p-4 space-y-2 mt-20 lg:mt-4">
            {menuItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center w-full rounded-md px-3 py-2 text-sm ${
                      isActive
                        ? 'bg-gradient-to-r from-red-600 to-orange-600 text-white'
                        : 'hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`
                  }
                >
                  <Icon className="w-5 h-5 mr-3" />
                  {item.label}
                </NavLink>
              );
            })}

            <Link
              to="/dashboard"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center w-full rounded-md px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              Retour application
            </Link>
          </nav>
        </aside>

        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-20 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        <main className="flex-1 p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
