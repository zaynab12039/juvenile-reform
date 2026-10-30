import { useAuth } from '../auth/AuthContext.jsx';
import { ROLE_LABELS } from '../config/navigation.js';

export default function PageHeader({ title, subtitle, actions }) {
  const { user, switchRole, demoRoles, logout } = useAuth();

  return (
    <header className="page-header">
      <div className="stack">
        {subtitle && <span className="small muted">{subtitle}</span>}
        <h1>{title}</h1>
      </div>
      <div className="page-header__right">
        {actions}

        {/* Development only: remove once real login is in place. */}
        <label className="field" style={{ flexDirection: 'row', alignItems: 'center' }}>
          <span>Demo role</span>
          <select value={user.role} onChange={(e) => switchRole(e.target.value)}>
            {demoRoles.map((r) => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </select>
        </label>

        <div className="user-chip">
          <span className="avatar" aria-hidden="true">{user.initials}</span>
          <div className="user-chip__text">
            <strong>{user.name}</strong>
            <span>{ROLE_LABELS[user.role]}</span>
          </div>
        </div>
        <button type="button" className="btn" onClick={logout}>Log out</button>
      </div>
    </header>
  );
}
