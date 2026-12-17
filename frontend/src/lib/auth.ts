const SESSION_TOKEN_KEY = 'splitwise_session_token';

let memoryAccessToken: string | null = null;

/**
 * Primary authentication uses the backend's secure HttpOnly `access_token` cookie
 * via `credentials: 'include'`. We also maintain an in-memory + sessionStorage
 * bearer token fallback (never persistent localStorage) when returned by login/register.
 */
export function getAccessToken(): string | null {
  if (memoryAccessToken) return memoryAccessToken;
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(SESSION_TOKEN_KEY);
      if (stored) {
        memoryAccessToken = stored;
        return stored;
      }
    } catch {
      // Ignore storage access restrictions
    }
  }
  return null;
}

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) {
        window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      } else {
        window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }
}

export function clearAccessToken(): void {
  setAccessToken(null);
}
