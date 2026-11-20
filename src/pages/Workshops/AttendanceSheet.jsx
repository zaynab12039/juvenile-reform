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

export default function AttendanceSheet({ workshop, readerStatus }) {
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState(null); // null = today's or latest session
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

  const closeSession = () => run(() => api(`/workshops/sessions/${session.id}/close`, { method: 'PATCH' }));

  // Sends a real scan for the next absent resident who has a card, as the ESP32 would.
  const nextCard = data?.rows.find((r) => !r.present && r.cardUid);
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
  const editable = session?.status === 'OPEN';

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
                onChange={(e) => setSessionId(Number(e.target.value))}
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
          {!hasToday && (
            <button type="button" className="btn btn--primary" onClick={openToday} disabled={busy}>Open today's session</button>
          )}
          {isLive && workshop.reader && (
            <button
              type="button"
              className="btn"
              onClick={simulateScan}
              disabled={busy || !nextCard}
              title={nextCard ? `Scans ${nextCard.name}'s card on ${workshop.reader}` : 'No absent resident with an RFID card'}
            >
              Simulate badge scan
            </button>
          )}
        </div>
      </div>

      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 28, fontWeight: 600 }}>{presentCount} / {rows.length}</span>
        <span className="muted" style={{ fontSize: 14 }}>
          {!session && 'no session yet · open today\'s session to take attendance'}
          {session && editable && 'present · scans appear here, staff can still tick by hand'}
          {session && !editable && 'present · this session is closed'}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="empty">No resident is enrolled in this workshop.</p>
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th scope="col">Present</th>
                <th scope="col">Resident</th>
                <th scope="col">Method</th>
                <th scope="col">Time</th>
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
                  <td>
                    {r.method === 'RFID' && <StatusPill tone="success">RFID</StatusPill>}
                    {r.method === 'MANUAL' && <StatusPill tone="neutral">Manual</StatusPill>}
                    {!r.method && <span className="muted">—</span>}
                  </td>
                  <td className="mono muted">{r.time ?? '—'}</td>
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
