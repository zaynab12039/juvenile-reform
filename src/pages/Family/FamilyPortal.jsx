import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import PageHeader from '../../components/PageHeader.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import './Family.css';

const fmtDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtTime = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function ChildSummary({ child }) {
  const toNext = child.nextLevelAt ? Math.max(0, child.nextLevelAt - child.points) : null;
  return (
    <section className="card family-child">
      <div className="family-child__head">
        <span className="avatar avatar--lg" aria-hidden="true">{child.initials}</span>
        <div className="stack" style={{ gap: 2 }}>
          <h2 style={{ margin: 0 }}>{child.name}</h2>
          <span className="small muted">At the center since {fmtDate(child.admittedAt)}</span>
        </div>
      </div>

      <div className="family-grid">
        <div className="family-tile">
          <span className="small muted">Level</span>
          <strong className="family-tile__big">{child.level || '—'}</strong>
          <span className="small">{child.points} points</span>
          {toNext !== null && (
            <>
              <ProgressBar value={child.points} max={child.nextLevelAt} label="Progress to the next level" />
              <span className="small muted">{toNext} points to the next level</span>
            </>
          )}
        </div>
        {child.workshops.map((w) => (
          <div key={w.id} className="family-tile">
            <span className="small muted">Workshop</span>
            <strong>{w.name}</strong>
            <span className="small">
              {w.sessions === 0 ? 'No session yet this month' : `Present ${w.present} of ${w.sessions} sessions this month`}
            </span>
          </div>
        ))}
        <div className="family-tile">
          <span className="small muted">Skills learned</span>
          <strong className="family-tile__big">{child.skills.length}</strong>
          {child.skills.slice(0, 3).map((s) => <span key={s.name + s.date} className="small">✓ {s.name}</span>)}
        </div>
      </div>

      <div>
        <h3 className="small muted" style={{ margin: '0 0 8px' }}>POINTS, LAST 30 DAYS</h3>
        {child.pointsHistory.length === 0 ? <p className="empty">Nothing in the last 30 days.</p> : (
          <ul className="family-log">
            {child.pointsHistory.map((p, i) => (
              <li key={i} className="family-log__row">
                <span>{p.label}</span>
                <span className="small muted">{fmtDate(p.date)}</span>
                <strong className={p.type === 'AWARD' ? 'plus' : 'minus'}>{p.type === 'AWARD' ? `+${p.amount}` : `−${p.amount}`}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

// FR-19 / US-18: what a verified guardian sees. Summary only: no medical file, no incident details,
// no other resident, no ranking (cahier des charges 2.3).
export default function FamilyPortal() {
  const [data, setData] = useState(null);
  const [notes, setNotes] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/family/me').then(setData).catch((err) => setError(err.message));
    api('/family/notifications').then((d) => setNotes(d.notifications)).catch(() => {});
  }, []);

  const markRead = async (n) => {
    try {
      const r = await api(`/family/notifications/${n.id}/read`, { method: 'POST' });
      setNotes((list) => list.map((x) => (x.id === n.id ? { ...x, readAt: r.readAt } : x)));
    } catch (err) {
      setError(err.message);
    }
  };

  const unread = notes.filter((n) => !n.readAt).length;

  return (
    <>
      <PageHeader title="My child" subtitle="Points never decide release, sentence or legal status" />
      <div className="content">
        {error && <p className="notice notice--danger" role="alert">{error}</p>}

        <section className="card">
          <div className="card__head">
            <h2>Messages from the center</h2>
            {unread > 0 && <span className="pill pill--warning">{unread} new</span>}
          </div>
          {notes.length === 0 ? <p className="empty">No message yet.</p> : (
            <ul className="family-log">
              {notes.map((n) => (
                <li key={n.id} className={n.readAt ? '' : 'family-note--new'}>
                  <strong>{n.title}</strong>
                  <span>{n.body}</span>
                  <span className="small muted">{fmtTime(n.createdAt)}{n.residentName && ` · about ${n.residentName}`}</span>
                  {n.readAt
                    ? <span className="small muted">Read {fmtTime(n.readAt)}</span>
                    : <button type="button" className="btn btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => markRead(n)}>Mark as read</button>}
                </li>
              ))}
            </ul>
          )}
        </section>

        {data?.children.map((c) => <ChildSummary key={c.id} child={c} />)}
        {data && data.children.length === 0 && <p className="empty">No child linked to your account yet.</p>}
        {data?.pendingRequests > 0 && (
          <p className="notice notice--warning">{data.pendingRequests} more request is waiting for the center to check your documents.</p>
        )}
        <p className="small muted">For medical questions or anything else, call the center: this page shows a summary only.</p>
      </div>
    </>
  );
}
