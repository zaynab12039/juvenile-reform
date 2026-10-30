import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { NAV_ITEMS } from '../config/navigation.js';

export default function Sidebar() {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <strong>Renova</strong>
        <span>Reform center platform</span>
      </div>
      <nav aria-label="Main">
        {items.map((item) => (
          <NavLink key={item.key} to={item.path}>
            {item.label}
          </NavLink>
        ))}
      </nav>
      <p className="sidebar__foot">Synthetic demo data only</p>
    </aside>
  );
}
