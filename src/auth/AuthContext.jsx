import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshSession, setAccessToken, setSessionExpiredHandler } from '../api/client.js';

// Sign-in against the Node.js API (workshops-backend/routes/auth.js):
//   1. POST /api/auth/login  email + password
//   2. POST /api/auth/mfa    6-digit code from an authenticator app (first time: scan a QR code)
// The access token stays in memory; a reload restores the session from the refresh cookie.
// The password check, lockout and audit logging happen on the server.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // { email, mfaToken, setup, qr, secret } while the second step is pending.
  const [pendingMfa, setPendingMfa] = useState(null);
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    setSessionExpiredHandler(() => setUser(null));
    refreshSession().then((data) => {
      if (data) setUser(data.user);
      setRestoring(false);
    });
  }, []);

  const value = useMemo(() => ({
    user,
    pendingMfa,
    restoring,

    async login(email, password) {
      try {
        const data = await api('/auth/login', { method: 'POST', body: { email, password }, retry: false });
        if (data.mfa) {
          setPendingMfa({ email: email.trim().toLowerCase(), mfaToken: data.mfaToken, setup: data.mfa === 'setup', qr: data.qr, secret: data.secret });
          return { ok: true, mfa: true };
        }
        setAccessToken(data.accessToken);
        setUser(data.user);
        return { ok: true, mfa: false };
      } catch (error) {
        return { ok: false, message: error.message };
      }
    },

    async verifyMfa(code) {
      if (!pendingMfa) return { ok: false, message: 'Session expired. Sign in again.' };
      try {
        const data = await api('/auth/mfa', { method: 'POST', body: { mfaToken: pendingMfa.mfaToken, code: code.trim() }, retry: false });
        setAccessToken(data.accessToken);
        setUser(data.user);
        setPendingMfa(null);
        return { ok: true };
      } catch (error) {
        if (error.status === 401 && /expired/i.test(error.message)) setPendingMfa(null);
        return { ok: false, message: error.message };
      }
    },

    cancelMfa() {
      setPendingMfa(null);
    },

    async logout() {
      try {
        await api('/auth/logout', { method: 'POST', retry: false });
      } catch {
        // Signed out locally even if the server is unreachable.
      }
      setAccessToken(null);
      setUser(null);
      setPendingMfa(null);
    },
  }), [user, pendingMfa, restoring]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
