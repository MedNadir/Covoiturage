import type { UserRole } from './api/types';

export function getHomeRouteForRole(
  role?: UserRole | string | null,
): '/admin/dashboard' | '/dashboard' {
  return role === 'ADMIN' ? '/admin/dashboard' : '/dashboard';
}
