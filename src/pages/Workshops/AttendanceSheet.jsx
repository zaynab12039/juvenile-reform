import { useState } from 'react';
import { Link } from 'react-router-dom';
import StatusPill from '../../components/StatusPill.jsx';
import { attendance as initialRows } from './mockData.js';

const nowHHMM = () => new Date().toTimeString().slice(0, 5);

export default function AttendanceSheet({ workshop }) {
  const [rows, setRows] = useState(initialRows);
  const presentCount = rows.filter((r) => r.present).length;

  const setRow = (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const toggle = (row) => {
    // TODO: api(`/sessions/${sessionId}/attendance`, { method: 'PUT', body: { residentId, present } })
    setRow(row.id, row.present
      ? { present: false, method: null, time: null }
      : { present: true, method: 'MANUAL', time: nowHHMM() });
  };

  // Demo only: in the real app this row arrives from the ESP32 through the API.
  const simulateScan = () => {
    const next = rows.find((r) => !r.present);
    if (next) setRow(next.id, { present: true, method: 'RFID', time: nowHHMM() });
  };

  return (
    <section className="card attendance">
      <div className="card__head">
        <div className="stack">
          <h2 style={{ fontSize: 17 }}>{workshop.name} · attendance</h2>
          <span className="small muted">Today's session · {workshop.schedule.split('·')[1]?.trim()}</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <StatusPill tone="success"><span className="reader-status">RFID reader {workshop.reader} online</span></StatusPill>
          <button type="button" className="btn btn--primary" onClick={simulateScan}>Simulate badge scan</button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 28, fontWeight: 600 }}>{presentCount} / {rows.length}</span>
        <span className="muted" style={{ fontSize: 14 }}>present · scans appear here, staff can still tick by hand</span>
      </div>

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
              <tr key={r.id}>
                <td style={{ padding: '6px 12px' }}>
                  <label className="check">
                    <input type="checkbox" checked={r.present} onChange={() => toggle(r)} />
                    <span className="sr-only">Mark {r.name} present</span>
                  </label>
                </td>
                <td>
                  <div className="stack">
                    <strong>{r.name}</strong>
                    <span className="mono muted" style={{ fontSize: 12 }}>{r.file}</span>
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

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
        <Link to="/incidents" className="btn">Report an incident</Link>
        <button type="button" className="btn btn--dark">Close session</button>
      </div>
    </section>
  );
}
