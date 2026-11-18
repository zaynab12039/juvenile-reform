import { createContext, useContext, useMemo, useRef, useState } from 'react';
import { ROLES } from '../config/navigation.js';

// TEMPORARY front-end login with synthetic demo accounts, so the screens can be
// shown before the Node.js backend exists. Later, replace the bodies of
// `login`, `verifyMfa` and `logout` with calls to:
//   POST /api/auth/login   POST /api/auth/mfa   POST /api/auth/logout
// The real password check, lockout and audit logging happen on the server.

export const DEMO_PASSWORD = 'Demo2026!';
export const DEMO_MFA_CODE = '123456';
const MAX_ATTEMPTS = 5;

export const DEMO_ACCOUNTS = [
  { email: 'admin@renova.demo', name: 'Admin R.', initials: 'AR', role: ROLES.ADMIN, mfa: true },
  { email: 'supervisor@renova.demo', name: 'Salma M.', initials: 'SM', role: ROLES.SUPERVISOR, mfa: true },
  { email: 'medical@renova.demo', name: 'Dr. L. Ferchichi', initials: 'LF', role: ROLES.MEDICAL, mfa: true },
  { email: 'educator@renova.demo', name: 'K. Haddad', initials: 'KH', role: ROLES.EDUCATOR, mfa: false },
  { email: 'trainer@renova.demo', name: 'Nour S.', initials: 'NS', role: ROLES.TRAINER, mfa: false },
  { email: 'social@renova.demo', name: 'I. Gharbi', initials: 'IG', role: ROLES.SOCIAL_WORKER, mfa: false },
  { email: 'supervision@renova.demo', name: 'F. Zitouni', initials: 'FZ', role: ROLES.SUPERVISION, mfa: false },
];

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [pendingMfa, setPendingMfa] = useState(null);
  const attempts = useRef({});

  const value = useMemo(() => ({
    user,
    pendingMfa,

    login(email, password) {
      const key = email.trim().toLowerCase();
      const tries = attempts.current[key] ?? 0;
      if (tries >= MAX_ATTEMPTS) {
        return { ok: false, message: 'This account is temporarily locked after too many failed attempts.' };
      }
      const account = DEMO_ACCOUNTS.find((a) => a.email === key);
      if (!account || password !== DEMO_PASSWORD) {
        attempts.current[key] = tries + 1;
        // Same message whether the email exists or not.
        return { ok: false, message: 'Incorrect email or password.' };
      }
      attempts.current[key] = 0;
      if (account.mfa) {
        setPendingMfa(account);
        return { ok: true, mfa: true };
      }
      setUser(account);
      return { ok: true, mfa: false };
    },

    verifyMfa(code) {
      if (!pendingMfa) return { ok: false, message: 'Session expired. Sign in again.' };
      if (code.trim() !== DEMO_MFA_CODE) return { ok: false, message: 'Invalid code. Check your authenticator app.' };
      setUser(pendingMfa);
      setPendingMfa(null);
      return { ok: true };
    },

    cancelMfa() {
      setPendingMfa(null);
    },

    logout() {
      setUser(null);
      setPendingMfa(null);
    },
  }), [user, pendingMfa]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
