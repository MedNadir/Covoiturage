import { createContext, useContext, useState, ReactNode, useEffect, useCallback } from 'react';
import { safeStorage } from '../lib/safeStorage';

interface AppContextType {
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  isDriverMode: boolean;
  toggleDriverMode: () => void;
  setDriverMode: (mode: boolean) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

/**
 * AppProvider
 *
 * Rôle :
 *   Contexte UI global : mode sombre (persisté en safeStorage) et mode
 *   conducteur courant. Ne contient PAS l'auth (cf. AuthContext) ni les
 *   notifications (cf. NotificationContext).
 *
 * Pourquoi safeStorage : wrap localStorage qui ne plante pas dans les
 *   environnements où le storage est désactivé (mode privé, SSR…).
 */
export function AppProvider({ children }: { children: ReactNode }) {
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = safeStorage.getItem('darkMode');
    return saved ? JSON.parse(saved) : false;
  });

  const [isDriverMode, setIsDriverModeState] = useState(false);

  useEffect(() => {
    safeStorage.setItem('darkMode', JSON.stringify(isDarkMode));
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => setIsDarkMode(!isDarkMode);
  const toggleDriverMode = useCallback(() => {
    setIsDriverModeState(prev => !prev);
  }, []);
  const setDriverMode = useCallback((mode: boolean) => {
    setIsDriverModeState(mode);
  }, []);

  return (
    <AppContext.Provider value={{ isDarkMode, toggleDarkMode, isDriverMode, toggleDriverMode, setDriverMode }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}

