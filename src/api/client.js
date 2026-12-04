
// Small fetch wrapper for the Node.js API.
// The access token (JWT) is kept in memory, never in localStorage.
// The refresh token lives in an httpOnly cookie set by the backend.

let accessToken = null;
let refreshing = null;
let onSessionExpired = () => {};

export function setAccessToken(token) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

// AuthContext registers this to return to the sign-in screen when the session ends.
export function setSessionExpiredHandler(handler) {
  onSessionExpired = handler;
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Gets a new access token from the refresh cookie. Returns { accessToken, user } or null.
// Concurrent callers share one request: the server rotates the cookie on every refresh.
export function refreshSession() {
  if (!refreshing) {
    refreshing = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json();
        setAccessToken(data.accessToken);
        return data;
      })
      .catch(() => null)
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

export async function api(path, {
  method = 'GET',
  body,
  retry = true
} = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken
        ? { Authorization: `Bearer ${accessToken}` }
        : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });

  if (res.status === 401 && retry && accessToken) {
    if (await refreshSession()) return api(path, { method, body, retry: false });
    setAccessToken(null);
    onSessionExpired();
  }

  if (!res.ok) {
    const text = await res.text();
    let message = text;
    try { message = JSON.parse(text).message || text; } catch { /* plain text */ }
    throw new ApiError(res.status, message || `Request failed (${res.status})`);
  }

  return res.status === 204 ? null : res.json();
}
