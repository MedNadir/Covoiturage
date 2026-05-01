function trimTrailingSlash(value: string): string {
  return value.replace(/\/$/, '');
}

const RAW_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3000/api/v1';

const RAW_STRIPE_PUBLISHABLE_KEY =
  import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_STRIPE_PUBLIC_KEY?.trim() ||
  '';

function deriveWsUrl(apiBaseUrl: string): string {
  try {
    const apiUrl = new URL(apiBaseUrl);
    return `${apiUrl.protocol}//${apiUrl.host}`;
  } catch {
    return 'http://localhost:3000';
  }
}

export const API_BASE_URL = trimTrailingSlash(RAW_API_BASE_URL);
export const STRIPE_PUBLISHABLE_KEY = RAW_STRIPE_PUBLISHABLE_KEY;
export const WS_URL =
  import.meta.env.VITE_WS_URL?.trim() || deriveWsUrl(API_BASE_URL);

