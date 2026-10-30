import { useMemo, useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { SearchIcon } from '../../components/Icons.jsx';

// Synthetic data. Replace with: api('/audit-logs?action=...&from=...&to=...').
// The audit log is append-only: no edit or delete anywhere in the app.
const LOGS = [
  { id: 2081, time: '30 Oct 2026 10:42:17', user: 'K. Haddad', role: 'Educator', action: 'POINTS_AWARD', target: 'Resident R-2026-022', detail: '+10 · Class participation', ip: '10.0.2.14' },
  { id: 2080, time: '30 Oct 2026 10:15:03', user: 'RFID reader WS-02', role: 'IoT device', action: 'ATTENDANCE_RFID', target: 'Session Carpentry 30/10', detail: 'Badge 04:A1:7C → R-2026-009', ip: '10.0.5.21' },
  { id: 2079, time: '30 Oct 2026 09:58:44', user: 'N. Saidi', role: 'Workshop trainer', action: 'POINTS_DEDUCTION_REQUEST', target: 'Resident R-2026-031', detail: '−10 · Late to workshop', ip: '10.0.2.18' },
  { id: 2078, time: '30 Oct 2026 09:30:12', user: 'Dr. L. Ferchichi', role: 'Medical staff', action: 'MEDICAL_READ', target: 'Medical record R-2026-014', detail: 'Record opened', ip: '10.0.3.07' },
  { id: 2077, time: '30 Oct 2026 09:28:55', user: 'Dr. L. Ferchichi', role: 'Medical staff', action: 'LOGIN_SUCCESS', target: '—', detail: 'Password + MFA', ip: '10.0.3.07' },
  { id: 2076, time: '30 Oct 2026 09:02:31', user: 'unknown', role: '—', action: 'LOGIN_FAILED', target: 'medical@renova.demo', detail: 'Wrong password (2/5)', ip: '10.0.9.44' },
  { id: 2075, time: '30 Oct 2026 08:47:09', user: 'Salma M.', role: 'Supervisor', action: 'POINTS_DEDUCTION_APPROVED', target: 'Resident R-2026-040', detail: '−5 · Disrespectful language', ip: '10.0.2.03' },
  { id: 2074, time: '30 Oct 2026 08:12:40', user: 'Admin R.', role: 'System administrator', action: 'STAFF_UPDATE', target: 'Account strabelsi@renova.demo', detail: 'Account disabled', ip: '10.0.1.02' },
  { id: 2073, time: '29 Oct 2026 16:20:05', user: 'Salma M.', role: 'Supervisor', action: 'RESIDENT_UPDATE', target: 'Resident R-2026-047', detail: 'Workshop: Electrical basics', ip: '10.0.2.03' },
  { id: 2072, time: '29 Oct 2026 15:02:51', user: 'I. Gharbi', role: 'Social worker', action: 'REPORT_PDF', target: 'Resident R-2026-014', detail: 'Follow-up report Oct 2026', ip: '10.0.4.11' },
];

const ACTION_TONE = (a) => {
  if (a.startsWith('LOGIN_FAILED')) return 'danger';
  if (a.startsWith('MEDICAL')) return 'warning';
  if (a.startsWith('LOGIN')) return 'success';
  return 'neutral';
};

const CATEGORIES = {
  ALL: () => true,
  AUTH: (a) => a.startsWith('LOGIN'),
  MEDICAL: (a) => a.startsWith('MEDICAL'),
  POINTS: (a) => a.startsWith('POINTS'),
  RECORDS: (a) => a.startsWith('RESIDENT') || a.startsWith('STAFF'),
  IOT: (a) => a.startsWith('ATTENDANCE'),
};

export default function AuditLog() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LOGS.filter((l) =>
      CATEGORIES[category](l.action) &&
      (!q || [l.user, l.target, l.detail, l.action].some((v) => v.toLowerCase().includes(q)))
    );
  }, [query, category]);

  const failedLogins = LOGS.filter((l) => l.action === 'LOGIN_FAILED').length;
  const medicalReads = LOGS.filter((l) => l.action.startsWith('MEDICAL')).length;

  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Append-only record of sign-ins and sensitive actions"
        actions={<button type="button" className="btn">Export CSV</button>}
      />
      <div className="content">
        <section className="grid-auto" style={{ '--min': '200px' }}>
          <div className="card"><span className="small muted">Events today</span><span style={{ fontSize: 28, fontWeight: 600 }}>{LOGS.filter((l) => l.time.startsWith('30 Oct')).length}</span></div>
          <div className="card"><span className="small muted">Failed sign-ins</span><span style={{ fontSize: 28, fontWeight: 600, color: 'var(--danger-ink)' }}>{failedLogins}</span></div>
          <div className="card"><span className="small muted">Medical record accesses</span><span style={{ fontSize: 28, fontWeight: 600 }}>{medicalReads}</span></div>
        </section>

        <section className="card">
          <div className="filter-bar">
            <label className="search">
              <SearchIcon />
              <span className="sr-only">Search the log</span>
              <input type="search" placeholder="User, resident, action…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label className="field">Category
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="ALL">All events</option>
                <option value="AUTH">Sign-ins</option>
                <option value="MEDICAL">Medical access</option>
                <option value="POINTS">Points</option>
                <option value="RECORDS">Records and accounts</option>
                <option value="IOT">IoT attendance</option>
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 860 }}>
              <thead>
                <tr><th scope="col">Time</th><th scope="col">User</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Detail</th><th scope="col">IP</th></tr>
              </thead>
              <tbody>
                {filtered.map((l) => (
                  <tr key={l.id}>
                    <td className="mono muted" style={{ whiteSpace: 'nowrap' }}>{l.time}</td>
                    <td><div className="stack"><strong>{l.user}</strong><span className="muted" style={{ fontSize: 12 }}>{l.role}</span></div></td>
                    <td><StatusPill tone={ACTION_TONE(l.action)}>{l.action}</StatusPill></td>
                    <td>{l.target}</td>
                    <td className="muted">{l.detail}</td>
                    <td className="mono muted">{l.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && <p className="empty">No event matches.</p>}
          </div>
        </section>
      </div>
    </>
  );
}
