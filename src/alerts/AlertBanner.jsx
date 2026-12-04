import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { ALERT_TYPES, RESPONDERS, SEVERITIES, acknowledgeAlert, timeAgo } from '../api/alerts.js';
import { concernsRole, useAlerts } from './AlertsProvider.jsx';
import { CloseAlertModal } from './AlertModals.jsx';
import './alerts.css';

// Shown at the top of every page for the roles that watch alerts (FR-16).
export default function AlertBanner() {
  const { user } = useAuth();
  const ctx = useAlerts();
  const [closing, setClosing] = useState(null);
  const [error, setError] = useState('');
  const [, tick] = useState(0);

  // Refresh "x s ago" every 10 s.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 10000);
    return () => clearInterval(t);
  }, []);

  if (!ctx?.watching) return null;
  const shown = ctx.alerts.filter((a) => concernsRole(a, user.role));
  if (shown.length === 0) return null;
  const canRespond = RESPONDERS.includes(user.role);

  const acknowledge = async (alert) => {
    setError('');
    try {
      ctx.replace(await acknowledgeAlert(alert.id));
    } catch (err) {
      setError(err.message);
      ctx.reload();
    }
  };

  return (
    <section className={`alert-banner${ctx.ringing ? ' alert-banner--ringing' : ''}`} aria-live="assertive" aria-label="Active emergency alerts">
      <div className="alert-banner__head">
        <strong>{shown.length} active alert{shown.length > 1 ? 's' : ''}</strong>
        <div className="row" style={{ gap: 8 }}>
          <span className="small">{ctx.live === 'live' ? '● Live' : 'Reconnecting…'}</span>
          <button type="button" className="btn btn--sm" onClick={() => ctx.setMuted((m) => !m)}>
            {ctx.muted ? 'Sound off' : 'Sound on'}
          </button>
          <Link className="btn btn--sm" to="/alerts">All alerts</Link>
        </div>
      </div>
      {error && <p className="small" role="alert" style={{ margin: 0 }}>{error}</p>}
      <ul className="alert-list">
        {shown.map((a) => (
          <li key={a.id} className={`alert-item alert-item--${a.status.toLowerCase()}`}>
            <div className="alert-item__main">
              <span className={`sev sev--${a.severity.toLowerCase()}`}>{SEVERITIES[a.severity]}</span>
              <strong>{ALERT_TYPES[a.type]}</strong>
              <span>· {a.location}</span>
              {a.residentName && <span>· {a.residentName}</span>}
              {a.escalationLevel > 0 && a.status === 'OPEN' && (
                <span className="sev sev--critical">{a.escalationLevel === 2 ? 'Escalated to backup' : 'Escalated'}</span>
              )}
            </div>
            <div className="alert-item__meta small">
              {a.source === 'DEVICE' ? a.deviceName : a.raisedBy} · {timeAgo(a.raisedAt)}
              {a.status === 'ACKNOWLEDGED' && <> · acknowledged by {a.acknowledgedBy}</>}
            </div>
            {canRespond && (
              <div className="row" style={{ gap: 8 }}>
                {a.status === 'OPEN' && (
                  <button type="button" className="btn btn--sm btn--dark" onClick={() => acknowledge(a)}>Acknowledge</button>
                )}
                <button type="button" className="btn btn--sm" onClick={() => setClosing(a)}>Close…</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {closing && <CloseAlertModal alert={closing} onClose={() => setClosing(null)} />}
    </section>
  );
}
