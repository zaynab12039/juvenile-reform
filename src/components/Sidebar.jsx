import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { NAV_ITEMS } from '../config/navigation.js';

export default function Sidebar() {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((item) => !item.hidden && item.roles.includes(user.role));

  const sections = [];
  items.forEach((item) => {
    let s = sections.find((x) => x.name === item.section);
    if (!s) {
      s = { name: item.section, items: [] };
      sections.push(s);
    }
    s.items.push(item);
  });

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <strong>Renova</strong>
        <span>Reform center platform</span>
      </div>
      <nav aria-label="Main">
        {sections.map((s) => (
          <div key={s.name} className="sidebar__section">
            <span className="sidebar__section-title">{s.name}</span>
            {s.items.map((item) => (
              <NavLink key={item.path} to={item.path} end={item.path === '/residents'}>
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <p className="sidebar__foot">Synthetic demo data only</p>
    </aside>
  );
}
