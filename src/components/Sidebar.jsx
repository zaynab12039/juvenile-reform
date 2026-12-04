import { useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink } from 'react-router-dom';
import { RaiseAlertModal } from '../alerts/AlertModals.jsx';
import '../alerts/alerts.css';
import { useAuth } from '../auth/AuthContext.jsx';
import { NAV_ITEMS } from '../config/navigation.js';

export default function Sidebar() {
  const { user } = useAuth();
  const [raising, setRaising] = useState(false);
  const [sent, setSent] = useState(false);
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
      {/* US-13: every staff member can raise an emergency alert from any page. */}
      {user.role !== 'GUARDIAN' ? (
        <button type="button" className="btn btn--alert sidebar__alert" onClick={() => setRaising(true)}>
          Raise alert
        </button>
      ) : <span style={{ marginTop: 'auto' }} />}
      <p className="sidebar__foot" style={{ marginTop: 0 }}>Synthetic demo data only</p>
      {/* Rendered on <body> so the dialog does not inherit the sidebar's colours. */}
      {sent && <p className="sidebar__foot" role="status" style={{ marginTop: 0, color: '#fff' }}>Alert sent to the infirmary and the supervisor.</p>}
      {raising && createPortal(
        <RaiseAlertModal
          onClose={() => setRaising(false)}
          onRaised={() => { setSent(true); setTimeout(() => setSent(false), 6000); }}
        />,
        document.body
      )}
    </aside>
  );
}
