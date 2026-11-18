
// Small fetch wrapper for the Node.js API.
// The access token (JWT) is kept in memory, never in localStorage.
// The refresh token lives in an httpOnly cookie set by the backend.

let accessToken = null;

export function setAccessToken(token) {
  accessToken = token;
}

async function refresh() {
  const res = await fetch('/api/auth/refresh', {
    method: 'POST',
    credentials: 'include'
  });

  if (!res.ok) return false;

  const data = await res.json();
  setAccessToken(data.accessToken);

  return true;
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

  if (res.status === 401 && retry && (await refresh())) {
    return api(path, { method, body, retry: false });
  }

  if (!res.ok) {
    const message = await res.text();
    throw new Error(message || `Request failed (${res.status})`);
  }

  return res.status === 204 ? null : res.json();
}
