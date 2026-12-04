import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { ALERT_TYPES, RESPONDERS, SEVERITIES, acknowledgeAlert, listAlerts, timeAgo } from '../../api/alerts.js';
import { useAlerts } from '../../alerts/AlertsProvider.jsx';
import { CloseAlertModal, RaiseAlertModal } from '../../alerts/AlertModals.jsx';
import '../../alerts/alerts.css';

const STATUS_TONE = { OPEN: 'danger', ACKNOWLEDGED: 'warning', CLOSED: 'success' };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const minutes = (from, to) => (from && to ? `${Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000))} min` : '—');

// Alerts page: what is open now, and the closed alerts with their notes.
export default function Alerts() {
  const { user } = useAuth();
  const ctx = useAlerts();
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [raising, setRaising] = useState(false);
  const [closing, setClosing] = useState(null);
  const canRespond = RESPONDERS.includes(user.role);

  useEffect(() => {
    listAlerts('closed').then(setHistory).catch((err) => setError(err.message));
  }, [ctx.version]);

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
    <>
      <PageHeader
        title="Emergency alerts"
        subtitle="Infirmary and supervisor are told at once · escalation after 2 minutes"
        actions={<button type="button" className="btn btn--alert" onClick={() => setRaising(true)}>Raise alert</button>}
      />
      <div className="content">
        {error && <p className="notice notice--danger" role="alert">{error}</p>}

        <section className="card">
          <div className="card__head">
            <h2>Open now</h2>
            <span className="small muted">{ctx.live === 'live' ? '● Live' : 'Reconnecting…'}</span>
          </div>
          {ctx.alerts.length === 0 ? (
            <p className="empty">No open alert.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Raised</th><th>Alert</th><th>From</th><th>Status</th>{canRespond && <th />}</tr>
                </thead>
                <tbody>
                  {ctx.alerts.map((a) => (
                    <tr key={a.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{timeAgo(a.raisedAt)}</td>
                      <td>
                        <span className={`sev sev--${a.severity.toLowerCase()}`}>{SEVERITIES[a.severity]}</span>{' '}
                        <strong>{ALERT_TYPES[a.type]}</strong>
                        <div>{a.location}{a.residentName && <> · {a.residentName}</>}</div>
                        {a.description && a.source !== 'DEVICE' && <div className="small muted">{a.description}</div>}
                      </td>
                      <td>{a.source === 'DEVICE' ? a.deviceName : a.raisedBy}</td>
                      <td>
                        <StatusPill tone={STATUS_TONE[a.status]}>{a.status === 'OPEN' ? 'Open' : `Acknowledged · ${a.acknowledgedBy}`}</StatusPill>
                        {a.status === 'OPEN' && a.escalationLevel > 0 && (
                          <div className="small" style={{ color: 'var(--danger-ink)' }}>
                            {a.escalationLevel === 2 ? 'Escalated to backup' : 'Escalated'}
                          </div>
                        )}
                      </td>
                      {canRespond && (
                        <td>
                          <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                            {a.status === 'OPEN' && <button type="button" className="btn btn--sm btn--dark" onClick={() => acknowledge(a)}>Acknowledge</button>}
                            <button type="button" className="btn btn--sm" onClick={() => setClosing(a)}>Close…</button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card__head">
            <h2>Closed alerts</h2>
            <span className="small muted">Last 100 · every step is in the audit log</span>
          </div>
          {history.length === 0 ? (
            <p className="empty">No closed alert yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Raised</th><th>Alert</th><th>Location</th><th>Answered in</th><th>Closed by</th><th>Notes</th></tr>
                </thead>
                <tbody>
                  {history.map((a) => (
                    <tr key={a.id}>
                      <td>{fmt(a.raisedAt)}</td>
                      <td>{ALERT_TYPES[a.type]}{a.residentName && <div className="small muted">{a.residentName}</div>}</td>
                      <td>{a.location}</td>
                      <td>{minutes(a.raisedAt, a.acknowledgedAt)}</td>
                      <td>{a.closedBy}</td>
                      <td style={{ maxWidth: 320 }}>{a.closeNotes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      {raising && <RaiseAlertModal onClose={() => setRaising(false)} />}
      {closing && <CloseAlertModal alert={closing} onClose={() => setClosing(null)} />}
    </>
  );
}
