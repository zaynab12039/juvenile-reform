import { createContext, useContext, useMemo, useState } from 'react';
import { ROLES } from '../config/navigation.js';

// TEMPORARY: a fake logged-in user so every page can be built before the
// login screen and the JWT backend exist. Replace `login`/`logout` with real
// calls to POST /api/auth/login and /api/auth/logout later.

const DEMO_USERS = {
  SUPERVISOR: { name: 'Salma M.', initials: 'SM', role: ROLES.SUPERVISOR },
  TRAINER: { name: 'Nour S.', initials: 'NS', role: ROLES.TRAINER },
  EDUCATOR: { name: 'K. Haddad', initials: 'KH', role: ROLES.EDUCATOR },
  MEDICAL: { name: 'Dr. L. Ferchichi', initials: 'LF', role: ROLES.MEDICAL },
  ADMIN: { name: 'Admin', initials: 'AD', role: ROLES.ADMIN },
};

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(DEMO_USERS.SUPERVISOR);

  const value = useMemo(
    () => ({
      user,
      // Development only: switch role to test role-based screens.
      switchRole: (role) => setUser(DEMO_USERS[role] ?? DEMO_USERS.SUPERVISOR),
      demoRoles: Object.keys(DEMO_USERS),
      logout: () => setUser(DEMO_USERS.SUPERVISOR),
    }),
    [user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
