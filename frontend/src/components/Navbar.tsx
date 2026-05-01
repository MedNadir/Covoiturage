import { Bell, ChevronDown, CircleHelp, History, LogOut, Menu, MessageSquare, Moon, Plus, Sun, User, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import logoLaCite from 'figma:asset/c331947bfe80078cafea0ac4b7dfaf2950c53842.png';
import { useApp } from '../contexts/AppContext';
import { useAuth } from '../contexts/AuthContext';
import { ApiError } from '../lib/api/client';
import { usersApi } from '../lib/api/users.api';
import { useNotifications } from '../contexts/NotificationContext';
import { UserAvatar } from './UserAvatar';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Switch } from './ui/switch';

interface NavbarProps {
  onPublishRide: () => void;
}

const DRIVER_MODE_SYNC_STORAGE_KEY = 'driverModeSync';

export function Navbar({ onPublishRide }: NavbarProps) {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [rideHistoryPublic, setRideHistoryPublic] = useState(false);
  const [isUpdatingRideHistory, setIsUpdatingRideHistory] = useState(false);
  const { isDarkMode, toggleDarkMode, isDriverMode, setDriverMode } = useApp();
  const { user, setUser, logout } = useAuth();
  const { unreadCount, messageUnreadCount } = useNotifications();

  useEffect(() => {
    let mounted = true;

    if (!user) {
      setRideHistoryPublic(false);
      return () => {
        mounted = false;
      };
    }

    void usersApi
      .getPreferences()
      .then((prefs) => {
        if (!mounted) return;
        setRideHistoryPublic(Boolean(prefs.privacy.rideHistory));
      })
      .catch((error) => {
        console.error('Erreur lors du chargement des preferences:', error);
      });

    return () => {
      mounted = false;
    };
  }, [user]);

  const handleDriverModeToggle = async (value: boolean) => {
    if (isSwitchingMode) return;

    const previousMode = isDriverMode;
    setIsSwitchingMode(true);
    try {
      setDriverMode(value);
      const updatedUser = await usersApi.setDriverMode(value);

      setDriverMode(updatedUser.isDriverMode);
      if (user) {
        setUser({
          ...user,
          role: updatedUser.role,
          isDriverMode: updatedUser.isDriverMode,
          isDriver: updatedUser.isDriver,
        });
      }

      localStorage.setItem(
        DRIVER_MODE_SYNC_STORAGE_KEY,
        JSON.stringify({
          at: Date.now(),
          mode: updatedUser.isDriverMode,
          userId: updatedUser.id,
        }),
      );

      toast.success(updatedUser.isDriverMode ? 'Mode conducteur active' : 'Mode passager active');
    } catch (error) {
      console.error('Erreur lors du changement de mode:', error);
      if (error instanceof ApiError) {
        if (error.status === 429) {
          toast.error('Trop de requetes. Reessayez dans quelques secondes.');
        } else {
          toast.error(`Erreur ${error.status}: ${error.message}`);
        }
      } else {
        toast.error('Erreur lors du changement de mode');
      }
      setDriverMode(previousMode);
    } finally {
      setIsSwitchingMode(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (error) {
      console.warn('Logout API failed, local session cleared:', error);
    } finally {
      navigate('/');
    }
  };

  const handleRideHistoryToggle = async (value: boolean) => {
    if (isUpdatingRideHistory) return;

    const previous = rideHistoryPublic;
    setRideHistoryPublic(value);
    setIsUpdatingRideHistory(true);

    try {
      const updated = await usersApi.updatePreferences({
        privacy: {
          rideHistory: value,
        },
      });

      setRideHistoryPublic(Boolean(updated.privacy.rideHistory));
      toast.success(
        value
          ? 'Historique public active'
          : 'Historique public desactive',
      );
    } catch (error) {
      console.error('Erreur lors de la mise a jour de l historique:', error);
      setRideHistoryPublic(previous);
      toast.error("Impossible de mettre a jour l'historique public");
    } finally {
      setIsUpdatingRideHistory(false);
    }
  };

  return (
    <nav className="bg-card border-b border-border sticky top-0 z-50 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center gap-3">
            <Link to="/dashboard" className="flex items-center gap-3" aria-label="Aller a l'accueil">
              <img src={logoLaCite} alt="La Cite" className="h-10" />
            </Link>
            <div
              className={`hidden sm:flex items-center gap-2 rounded-xl border px-3 py-1.5 shadow-sm ${
                isDriverMode
                  ? 'border-green-200/80 bg-gradient-to-r from-green-50 to-emerald-50 dark:border-green-900 dark:from-green-950/30 dark:to-emerald-950/20'
                  : 'border-blue-200/80 bg-gradient-to-r from-blue-50 to-cyan-50 dark:border-blue-900 dark:from-blue-950/30 dark:to-cyan-950/20'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isDriverMode ? 'bg-green-600' : 'bg-blue-600'
                }`}
              />
              <div className="leading-tight">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Mode actif
                </p>
                <p
                  className={`text-xs font-semibold ${
                    isDriverMode ? 'text-green-700 dark:text-green-300' : 'text-blue-700 dark:text-blue-300'
                  }`}
                >
                  {isDriverMode ? 'Conducteur' : 'Passager'}
                </p>
              </div>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-4">
            <Link to="/messages" className="relative p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer">
              <MessageSquare className="w-5 h-5" />
              {messageUnreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 bg-red-600 text-white text-xs font-semibold rounded-full flex items-center justify-center leading-none">
                  {messageUnreadCount > 99 ? '99+' : messageUnreadCount}
                </span>
              )}
            </Link>

            <Link to="/notifications" className="relative p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer">
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 bg-red-600 text-white text-xs font-semibold rounded-full flex items-center justify-center leading-none">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 hover:bg-muted rounded-lg p-1 transition-colors"
                >
                  <UserAvatar image={user?.image} name={user?.name || user?.email || 'Mon Compte'} size="sm" />
                  <div className="text-left">
                    <p className="text-sm text-foreground">Mon Compte</p>
                          <p className="text-xs text-muted-foreground">5 ⭐</p>
                  </div>
                  <ChevronDown className="w-4 h-4 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel>Mon compte</DropdownMenuLabel>
                <DropdownMenuSeparator />

                <DropdownMenuItem asChild>
                  <Link to="/profile">
                    <User className="w-4 h-4" />
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-muted-foreground/30 text-[10px] font-semibold text-muted-foreground"
                      title="Modifier vos informations personnelles et preferences."
                    >
                      ?
                    </span>
                    Mon profil
                  </Link>
                </DropdownMenuItem>

                <DropdownMenuItem onSelect={(event) => event.preventDefault()} className="cursor-default">
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="flex items-center gap-4">
                      <span
                        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-muted-foreground/30 text-[10px] font-semibold text-muted-foreground"
                        title="Passager: vous cherchez et reservez des trajets. Conducteur: vous publiez et gerez vos trajets."
                      >
                        ?
                      </span>
                      <div className="flex items-center gap-2">
                        <span className={`text-sm ${!isDriverMode ? 'font-extrabold text-foreground' : 'font-normal text-muted-foreground'}`}>
                          Passager
                        </span>
                      </div>
                      <span className="text-muted-foreground">/</span>
                      <div className="flex items-center gap-2">
                        <span className={`text-sm ${isDriverMode ? 'font-extrabold text-foreground' : 'font-normal text-muted-foreground'}`}>
                          Conducteur
                        </span>
                      </div>
                    </div>
                    <Switch
                      checked={isDriverMode}
                      onCheckedChange={handleDriverModeToggle}
                      className="data-[state=checked]:bg-green-600 data-[state=unchecked]:bg-switch-background"
                      disabled={isSwitchingMode}
                    />
                  </div>
                </DropdownMenuItem>

                {isDriverMode && (
                  <DropdownMenuItem onSelect={onPublishRide}>
                    <Plus className="w-4 h-4" />
                    Publier un trajet
                  </DropdownMenuItem>
                )}

                <DropdownMenuItem asChild>
                  <Link to="/history">
                    <History className="w-4 h-4" />
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-muted-foreground/30 text-[10px] font-semibold text-muted-foreground"
                      title="Ouvrir la page de vos trajets passes."
                    >
                      ?
                    </span>
                    Historique des courses
                  </Link>
                </DropdownMenuItem>

                <DropdownMenuItem onSelect={(event) => event.preventDefault()} className="cursor-default">
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <History className="w-4 h-4 text-muted-foreground" />
                      <span
                        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-muted-foreground/30 text-[10px] font-semibold text-muted-foreground"
                        title="Si desactive, votre historique n'est plus visible et cela peut entrainer des refus de reservation."
                      >
                        ?
                      </span>
                      <span className="text-sm">Historique public</span>
                    </div>
                    <Switch
                      checked={rideHistoryPublic}
                      onCheckedChange={handleRideHistoryToggle}
                      className="data-[state=checked]:bg-green-600"
                      disabled={isUpdatingRideHistory}
                    />
                  </div>
                </DropdownMenuItem>

                <DropdownMenuItem onSelect={toggleDarkMode}>
                  {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  <span
                    className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-muted-foreground/30 text-[10px] font-semibold text-muted-foreground"
                    title="Changer l'apparence claire/sombre."
                  >
                    ?
                  </span>
                  {isDarkMode ? 'Mode clair' : 'Mode sombre'}
                </DropdownMenuItem>

                <DropdownMenuItem asChild>
                  <Link to="/help">
                    <CircleHelp className="w-4 h-4" />
                    Aide
                  </Link>
                </DropdownMenuItem>

                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={handleLogout} variant="destructive">
                  <LogOut className="w-4 h-4" />
                  Deconnexion
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="md:hidden">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-muted-foreground hover:text-foreground"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden border-t border-border bg-card">
          <div className="px-4 py-4 space-y-3">
            <div
              className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${
                isDriverMode
                  ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300'
                  : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300'
              }`}
            >
              Mode: {isDriverMode ? 'Conducteur' : 'Passager'}
            </div>

            <div className="flex items-center justify-between bg-muted/50 p-3 rounded-lg border border-border">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className={`text-sm ${!isDriverMode ? 'font-extrabold text-foreground' : 'font-normal text-muted-foreground'}`}>
                    Passager
                  </span>
                </div>
                <span className="text-muted-foreground">/</span>
                <div className="flex items-center gap-2">
                  <span className={`text-sm ${isDriverMode ? 'font-extrabold text-foreground' : 'font-normal text-muted-foreground'}`}>
                    Conducteur
                  </span>
                </div>
              </div>
              <Switch
                checked={isDriverMode}
                onCheckedChange={handleDriverModeToggle}
                className="data-[state=checked]:bg-green-600 data-[state=unchecked]:bg-switch-background"
                disabled={isSwitchingMode}
              />
            </div>

            {isDriverMode && (
              <Button
                onClick={() => {
                  onPublishRide();
                  setMobileMenuOpen(false);
                }}
                disabled={isSwitchingMode}
                className="w-full bg-green-600 hover:bg-green-700"
              >
                <Plus className="w-4 h-4 mr-2" />
                Publier un trajet
              </Button>
            )}

            <Link
              to="/messages"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-3 p-3 hover:bg-muted rounded-lg"
            >
              <MessageSquare className="w-5 h-5 text-muted-foreground" />
              <span className="text-foreground">Messages</span>
              {messageUnreadCount > 0 && (
                <span className="ml-auto min-w-5 h-5 px-1 bg-red-600 text-white text-xs font-semibold rounded-full flex items-center justify-center leading-none">
                  {messageUnreadCount > 99 ? '99+' : messageUnreadCount}
                </span>
              )}
            </Link>

            <Link
              to="/notifications"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-3 p-3 hover:bg-muted rounded-lg"
            >
              <Bell className="w-5 h-5 text-muted-foreground" />
              <span className="text-foreground">Notifications</span>
              {unreadCount > 0 && (
                <span className="ml-auto min-w-5 h-5 px-1 bg-red-600 text-white text-xs font-semibold rounded-full flex items-center justify-center leading-none">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>

            <button
              onClick={toggleDarkMode}
              className="w-full flex items-center gap-3 p-3 hover:bg-muted rounded-lg"
            >
              {isDarkMode ? <Sun className="w-5 h-5 text-muted-foreground" /> : <Moon className="w-5 h-5 text-muted-foreground" />}
              <span className="text-foreground">{isDarkMode ? 'Mode clair' : 'Mode sombre'}</span>
            </button>

            <Link
              to="/profile"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-3 p-3 hover:bg-muted rounded-lg border-t border-border"
            >
              <User className="w-5 h-5 text-muted-foreground" />
              <span className="text-foreground">Mon profil</span>
            </Link>

            <Link
              to="/help"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-3 p-3 hover:bg-muted rounded-lg"
            >
              <CircleHelp className="w-5 h-5 text-muted-foreground" />
              <span className="text-foreground">Aide</span>
            </Link>

            <div className="w-full flex items-center justify-between gap-3 p-3 hover:bg-muted rounded-lg">
              <div className="flex items-center gap-3">
                <History className="w-5 h-5 text-muted-foreground" />
                <span className="text-foreground">Historique public</span>
              </div>
              <Switch
                checked={rideHistoryPublic}
                onCheckedChange={handleRideHistoryToggle}
                className="data-[state=checked]:bg-green-600"
                disabled={isUpdatingRideHistory}
              />
            </div>

            <Link
              to="/history"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-3 p-3 hover:bg-muted rounded-lg"
            >
              <History className="w-5 h-5 text-muted-foreground" />
              <span className="text-foreground">Historique des courses</span>
            </Link>

            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 p-3 hover:bg-muted rounded-lg"
            >
              <LogOut className="w-5 h-5 text-muted-foreground" />
              <span className="text-foreground">Deconnexion</span>
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
