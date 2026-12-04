import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import StatusPill from '../../components/StatusPill.jsx';
import { api } from '../../api/client.js';

// Badge scans from the ESP32 reach /api/rfid/scan; the sheet refreshes every few seconds to show them.
const POLL_MS = 5000;

const dayLabel = (date, today) => {
  if (date === today) return 'Today';
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

// 115 -> "1 h 55 min"
export const formatMinutes = (m) => {
  if (m == null) return '—';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')} min` : ''}`;
};

const EXIT_LABELS = { RFID: 'RFID', MANUAL: 'Manual', SESSION_END: 'Session end' };

function MethodPill({ method }) {
  if (!method) return null;
  return <StatusPill tone={method === 'RFID' ? 'success' : 'neutral'}>{EXIT_LABELS[method] ?? method}</StatusPill>;
}

export default function AttendanceSheet({ workshop, readerStatus }) {
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState(null); // null = today's or latest session
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // { residentId, entry, exit }
  const [closedSummary, setClosedSummary] = useState(null); // awards returned when closing

  const load = useCallback(async () => {
    try {
      const query = sessionId ? `?session=${sessionId}` : '';
      const [att, list] = await Promise.all([
        api(`/workshops/${workshop.id}/attendance${query}`),
        api(`/workshops/${workshop.id}/sessions`),
      ]);
      setData(att);
      setSessions(list.sessions);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [workshop.id, sessionId]);

  useEffect(() => { load(); }, [load]);

  const session = data?.session ?? null;
  const isLive = session?.status === 'OPEN' && session?.date === data?.today;

  // Only an open session of today can still receive scans.
  useEffect(() => {
    if (!isLive) return undefined;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [isLive, load]);

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (row) => run(() =>
    api(`/workshops/sessions/${session.id}/attendance/${row.residentId}`, { method: 'PUT', body: { present: !row.present } }));

  const openToday = () => run(async () => {
    await api(`/workshops/${workshop.id}/sessions`, { method: 'POST' });
    setSessionId(null);
  });

  const closeSession = () => {
    if (!window.confirm('Close the session? Residents still inside leave now, and effort points are given. This cannot be undone.')) return;
    run(async () => {
      const r = await api(`/workshops/sessions/${session.id}/close`, { method: 'PATCH' });
      setClosedSummary(r.awards);
    });
  };

  const saveTimes = () => run(async () => {
    await api(`/workshops/sessions/${session.id}/attendance/${editing.residentId}/times`, {
      method: 'PATCH',
      body: { entry: editing.entry, exit: editing.exit || null },
    });
    setEditing(null);
  });

  const now = () => new Date().toTimeString().slice(0, 5);
  const markExitNow = (row) => run(() =>
    api(`/workshops/sessions/${session.id}/attendance/${row.residentId}/times`, { method: 'PATCH', body: { exit: now() } }));

  // Sends a real scan, as the ESP32 would: the next absent resident with a card comes in,
  // otherwise the next one still inside goes out (an exit scan counts one minute after the entry).
  const nextCard = data?.rows.find((r) => !r.present && r.cardUid)
    ?? data?.rows.find((r) => r.present && !r.exitTime && r.cardUid);
  const simulateScan = () => run(() =>
    api('/rfid/scan', { method: 'POST', body: { uid: nextCard.cardUid, reader_code: workshop.reader } }));

  if (!data) {
    return (
      <section className="card attendance">
        <h2 style={{ fontSize: 17 }}>{workshop.name} · attendance</h2>
        {error ? <p className="notice notice--danger" role="alert">{error}</p> : <p className="muted">Loading attendance…</p>}
      </section>
    );
  }

  const rows = data.rows;
  const presentCount = rows.filter((r) => r.present).length;
  const hasToday = sessions.some((s) => s.date === data.today);
  const canRecord = workshop.canRecord;
  const editable = session?.status === 'OPEN' && canRecord;

  return (
    <section className="card attendance">
      <div className="card__head">
        <div className="stack">
          <h2 style={{ fontSize: 17 }}>{workshop.name} · attendance</h2>
          {sessions.length > 0 ? (
            <label className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              Session
              <select
                value={session?.id ?? ''}
                onChange={(e) => { setSessionId(Number(e.target.value)); setClosedSummary(null); }}
                style={{ padding: '2px 6px' }}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {dayLabel(s.date, data.today)}{s.start ? ` · ${s.start}–${s.end}` : ''} · {s.status === 'OPEN' ? 'open' : 'closed'}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="small muted">No session yet</span>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <StatusPill tone={readerStatus === 'ONLINE' ? 'success' : 'neutral'}>
            <span className="reader-status">RFID reader {workshop.reader || 'not assigned'} {readerStatus === 'ONLINE' ? 'online' : 'offline'}</span>
          </StatusPill>
          {!hasToday && canRecord && (
            <button type="button" className="btn btn--primary" onClick={openToday} disabled={busy}>Open today's session</button>
          )}
          {isLive && canRecord && workshop.reader && (
            <button
              type="button"
              className="btn"
              onClick={simulateScan}
              disabled={busy || !nextCard}
              title={nextCard ? `Scans ${nextCard.name}'s card on ${workshop.reader}` : 'No resident with an RFID card left to scan'}
            >
              Simulate badge scan
            </button>
          )}
        </div>
      </div>

      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}

      {closedSummary && (
        <div className="notice" role="status" style={{ margin: 0 }}>
          <strong>Session closed · effort points</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {closedSummary.map((a) => (
              <li key={a.residentId}>
                {a.name}: {a.points > 0 ? `+${a.points} points` : 'no points'}
                {a.percent != null ? ` (${a.percent} % of the session)` : ' (session has no planned hours)'}
              </li>
            ))}
            {closedSummary.length === 0 && <li>Nobody was present.</li>}
          </ul>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 28, fontWeight: 600 }}>{presentCount} / {rows.length}</span>
        <span className="muted" style={{ fontSize: 14 }}>
          {!session && 'no session yet · open today\'s session to take attendance'}
          {session && editable && 'present · first badge scan = entry, next scan = exit · points are given when the session is closed'}
          {session && session.status !== 'OPEN' && 'present · this session is closed'}
          {session && session.status === 'OPEN' && !canRecord && 'present · only the trainer of this workshop records attendance'}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="empty">No resident is enrolled in this workshop.</p>
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th scope="col">Present</th>
                <th scope="col">Resident</th>
                <th scope="col">Entry</th>
                <th scope="col">Exit</th>
                <th scope="col">Time spent</th>
                <th scope="col" title="80 % of the planned time or more: full points · 50–80 %: half · less: none">Points</th>
                {editable && <th scope="col"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.residentId}>
                  <td style={{ padding: '6px 12px' }}>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={r.present}
                        onChange={() => toggle(r)}
                        disabled={!editable || busy}
                      />
                      <span className="sr-only">Mark {r.name} present</span>
                    </label>
                  </td>
                  <td>
                    <div className="stack">
                      <strong>{r.name}</strong>
                      <span className="mono muted" style={{ fontSize: 12 }}>{r.fileNumber}</span>
                    </div>
                  </td>
                  {editing?.residentId === r.residentId ? (
                    <>
                      <td>
                        <input
                          type="time"
                          aria-label={`Entry time of ${r.name}`}
                          value={editing.entry}
                          onChange={(e) => setEditing({ ...editing, entry: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          type="time"
                          aria-label={`Exit time of ${r.name}`}
                          value={editing.exit}
                          onChange={(e) => setEditing({ ...editing, exit: e.target.value })}
                        />
                      </td>
                      <td className="muted small" colSpan={2}>empty exit = still inside</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button type="button" className="btn btn--primary" onClick={saveTimes} disabled={busy || !editing.entry}>Save</button>{' '}
                        <button type="button" className="btn" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td>
                        {r.time ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span className="mono">{r.time}</span><MethodPill method={r.method} />
                          </span>
                        ) : <span className="muted">—</span>}
                      </td>
                      <td>
                        {r.exitTime ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span className="mono">{r.exitTime}</span><MethodPill method={r.exitMethod} />
                          </span>
                        ) : (
                          <span className="muted">{r.present && session.status === 'OPEN' ? 'inside' : '—'}</span>
                        )}
                      </td>
                      <td>
                        <span className="mono">{formatMinutes(r.minutes)}</span>
                        {r.plannedMinutes && r.insideMinutes != null && (
                          <span className="small muted" style={{ display: 'block' }}>
                            {Math.round((100 * r.insideMinutes) / r.plannedMinutes)} % of the session
                          </span>
                        )}
                      </td>
                      <td className="mono">
                        {r.points ? <StatusPill tone="success">+{r.points}</StatusPill>
                          : <span className="muted">{session?.status === 'CLOSED' && r.present ? '0' : '—'}</span>}
                      </td>
                      {editable && (
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {r.present && !r.exitTime && isLive && (
                            <button type="button" className="btn" onClick={() => markExitNow(r)} disabled={busy}>Exit now</button>
                          )}{' '}
                          {r.present && (
                            <button
                              type="button"
                              className="btn"
                              onClick={() => setEditing({ residentId: r.residentId, entry: r.time, exit: r.exitTime ?? '' })}
                              disabled={busy}
                            >
                              Edit times
                            </button>
                          )}
                        </td>
                      )}
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
        <Link to="/incidents" className="btn">Report an incident</Link>
        {editable && (
          <button type="button" className="btn btn--dark" onClick={closeSession} disabled={busy}>Close session</button>
        )}
      </div>
    </section>
  );
}
