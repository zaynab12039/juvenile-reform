import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { ROLE_LABELS } from '../config/navigation.js';

export default function PageHeader({ title, subtitle, actions }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    // TODO: api('/auth/logout', { method: 'POST' }) — revokes the refresh token
    logout();
    navigate('/');
  };

  return (
    <header className="page-header">
      <div className="stack">
        {subtitle && <span className="small muted">{subtitle}</span>}
        <h1>{title}</h1>
      </div>
      <div className="page-header__right">
        {actions}
        <div className="user-chip">
          <span className="avatar" aria-hidden="true">{user.initials}</span>
          <div className="user-chip__text">
            <strong>{user.name}</strong>
            <span>{ROLE_LABELS[user.role]}</span>
          </div>
        </div>
        <button type="button" className="btn" onClick={handleLogout}>Log out</button>
      </div>
    </header>
  );
}
