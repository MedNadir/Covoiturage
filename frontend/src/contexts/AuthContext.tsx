import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import { authApi } from '../lib/api/auth.api';
import { usersApi } from '../lib/api/users.api';
import { setAuthRefreshCallback } from '../lib/api/client';
import { connectSocket, disconnectSocket } from '../lib/socket';
import type { ApiUser, LoginPayload, RegisterPayload, UpdateProfilePayload } from '../lib/api/types';

// Type AuthUser (UI compatible)
export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  name: string;
  image: string;
  profileImageUrl?: string;
  phone: string;
  bio: string;
  role: ApiUser['role'];
  isActive: boolean;
  isDriverMode: boolean;
  isDriver: boolean;
  createdAt: string;
  updatedAt: string;
}

// Mapper ApiUser -> AuthUser
function mapApiUserToAuthUser(apiUser: ApiUser): AuthUser {
  const firstName = apiUser.firstName || '';
  const lastName = apiUser.lastName || '';
  const name = (firstName || lastName) ? `${firstName} ${lastName}`.trim() : apiUser.email;
  const profileImage = apiUser.profileImageUrl || '';
  return {
    id: apiUser.id,
    email: apiUser.email,
    firstName,
    lastName,
    name,
    image: profileImage,
    profileImageUrl: apiUser.profileImageUrl,
    phone: apiUser.phone || '',
    bio: apiUser.bio || '',
    role: apiUser.role,
    isActive: apiUser.isActive,
    isDriverMode: apiUser.isDriverMode,
    isDriver: apiUser.isDriver,
    createdAt: apiUser.createdAt,
    updatedAt: apiUser.updatedAt,
  };
}

interface AuthContextType {
  user: AuthUser | null;
  setUser: (user: AuthUser | null) => void; // compatibilité
  refreshUser: () => Promise<void>;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  updateUser: (partial: Partial<UpdateProfilePayload>) => Promise<void>;
  updateProfileImage: (imageUrl: string) => void;
  isAuthenticated: boolean;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * AuthProvider
 *
 * Rôle :
 *   Source de vérité côté frontend pour l'utilisateur authentifié.
 *   Expose `user`, `login`, `register`, `logout`, `refreshSession` et la
 *   gestion auto du refresh token.
 *
 * Pourquoi un provider :
 *   - Tous les hooks d'API qui ont besoin du user lisent ce contexte
 *     plutôt que d'aller chercher en localStorage (HttpOnly oblige).
 *   - Branche un callback global (`setAuthRefreshCallback`) qui permet
 *     au client API de déclencher /auth/refresh sur 401 et de rejouer
 *     la requête originale → l'UX reste fluide à l'expiration de l'access token.
 *
 * Sécurité :
 *   - Aucune ligne ne lit/stocke un access ou refresh token : tout passe
 *     en cookies HttpOnly côté backend, le frontend ne voit que `user`.
 *   - Le cookie `csrf_token` (lisible) est joint via header X-CSRF-Token
 *     par le client API sur les requêtes mutantes.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const refreshUserInFlightRef = useRef<Promise<void> | null>(null);

  // Pas de window.location.replace ici : un reload complet remount toute
  // l'app (AuthContext, dashboard, booking flow, sync driver mode...) et
  // declenche une avalanche d'appels API qui sature le throttler. On se
  // contente de propager un etat unauthenticated propre ; la couche route
  // de l'app reagit en affichant le LoginForm.
  const clearAuthSession = useCallback(() => {
    setUserState(null);
    disconnectSocket();
  }, []);

  const refreshUser = useCallback(async () => {
    const inFlight = refreshUserInFlightRef.current;
    if (inFlight) {
      return inFlight;
    }

    const request = authApi
      .me()
      .then((apiUser) => {
        setUserState(mapApiUserToAuthUser(apiUser));
      })
      .finally(() => {
        refreshUserInFlightRef.current = null;
      });

    refreshUserInFlightRef.current = request;
    return request;
  }, []);

  const connectRealtimeSocket = useCallback(async () => {
    const { token } = await authApi.getWsToken();
    if (!token) {
      disconnectSocket();
      return;
    }

    connectSocket(token);
  }, []);

  const connectRealtimeSocketSafe = useCallback(
    async (context: string) => {
      try {
        await connectRealtimeSocket();
      } catch (error) {
        // L'auth HTTP reste valide meme si la couche realtime est indisponible.
        console.warn(
          `[AuthContext] Realtime socket connection failed during ${context}:`,
          error,
        );
      }
    },
    [connectRealtimeSocket],
  );

  // Callback de refresh de token (appelé par l'intercepteur API en cas de 401)
  const handleRefreshToken = useCallback(async () => {
    try {
      await authApi.refresh();
    } catch (error) {
      clearAuthSession();
      throw error;
    }
    // Reconnecte le socket avec un WS token frais sans invalider la session HTTP.
    await connectRealtimeSocketSafe('token refresh');
  }, [clearAuthSession, connectRealtimeSocketSafe]);

  // Enregistrer le callback au mount
  useEffect(() => {
    setAuthRefreshCallback(handleRefreshToken);
    return () => {
      setAuthRefreshCallback(null);
    };
  }, [handleRefreshToken]);

  // Hydrate session au mount
  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    authApi.me()
      .catch(async () => {
        try {
          await authApi.refresh();
          return await authApi.me();
        } catch {
          if (mounted) setUserState(null);
          return null;
        }
      })
      .then(async (apiUser) => {
        if (mounted && apiUser) {
          setUserState(mapApiUserToAuthUser(apiUser));
          await connectRealtimeSocketSafe('session hydration');
        }
      })
      .catch(() => {
        if (mounted) {
          setUserState(null);
          disconnectSocket();
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => { mounted = false; };
  }, [connectRealtimeSocketSafe]);

  // setUser pour compatibilité (remplace l'utilisateur courant)
  const setUser = useCallback((u: AuthUser | null) => {
    setUserState(u);
    if (!u) {
      disconnectSocket();
    }
  }, []);

  // login
  const login = useCallback(async (payload: LoginPayload) => {
    setIsLoading(true);
    try {
      const { user: apiUser } = await authApi.login(payload);
      const authUser = mapApiUserToAuthUser(apiUser);
      setUserState(authUser);
      await connectRealtimeSocketSafe('login');
      return authUser;
    } finally {
      setIsLoading(false);
    }
  }, [connectRealtimeSocketSafe]);

  // register
  const register = useCallback(async (payload: RegisterPayload) => {
    setIsLoading(true);
    try {
      const { user: apiUser } = await authApi.register(payload);
      const authUser = mapApiUserToAuthUser(apiUser);
      setUserState(authUser);
      await connectRealtimeSocketSafe('register');
      return authUser;
    } finally {
      setIsLoading(false);
    }
  }, [connectRealtimeSocketSafe]);

  // logout
  const logout = useCallback(async () => {
    setIsLoading(true);
    let logoutError: unknown = null;
    try {
      await authApi.logout();
    } catch (error) {
      logoutError = error;
    } finally {
      setUserState(null);
      disconnectSocket();
      setIsLoading(false);
    }
    if (logoutError) {
      throw logoutError;
    }
  }, []);

  // updateUser (merge partiel)
  const updateUser = useCallback(async (partial: Partial<UpdateProfilePayload>) => {
    setIsLoading(true);
    try {
      const apiUser = await usersApi.updateMe(partial);
      setUserState(mapApiUserToAuthUser(apiUser));
    } finally {
      setIsLoading(false);
    }
  }, []);

  // updateProfileImage
  const updateProfileImage = useCallback((imageUrl: string) => {
    if (!user) return;
    setUserState((prev) => prev ? { ...prev, profileImageUrl: imageUrl, image: imageUrl } : null);
  }, [user]);

  const isAuthenticated = !!user;

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        refreshUser,
        login,
        register,
        logout,
        updateUser,
        updateProfileImage,
        isAuthenticated,
        isLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/**
 * useAuth — hook d'accès au contexte d'authentification.
 * Throw une erreur explicite si appelé hors de <AuthProvider>.
 */
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
