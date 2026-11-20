import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { api } from '../../api/client.js';
import './Dashboard.css';

// Data from GET /api/dashboard/summary (workshops-backend/routes/dashboard.js).

function timeAgo(value) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

function clock(value) {
  const date = new Date(value);
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function toKpiCards(k) {
  return [
    { label: 'Residents present', value: String(k.residentsPresent), sub: `of ${k.residentsActive} active today` },
    { label: 'Points awarded this week', value: `+${k.pointsAwarded}`, sub: `${k.pointsTransactions} transactions` },
    { label: 'Pending deductions', value: String(k.pendingDeductions), sub: 'Waiting for approval' },
    {
      label: 'Workshop attendance',
      value: k.attendanceRate === null ? '—' : `${k.attendanceRate}%`,
      sub: k.attendanceRate === null ? 'No session yet this week' : 'Average this week',
    },
  ];
}

function actionMeta(a) {
  const parts = [a.fileNumber];
  if (a.kind === 'deduction') parts.push(`by ${a.staff}`);
  if (a.kind === 'incident' && a.location) parts.push(a.location);
  parts.push(timeAgo(a.createdAt));
  return parts.filter(Boolean).join(' · ');
}

function KpiCard({ label, value, sub }) {
  return (
    <div className="card kpi">
      <span className="small muted">{label}</span>
      <span className="kpi__value">{value}</span>
      <span className="small muted">{sub}</span>
    </div>
  );
}

function AttendanceChart({ data }) {
  if (data.every((d) => d.value === null)) {
    return <p className="empty">No workshop session recorded this week.</p>;
  }
  const description = data.map((d) => `${d.day} ${d.value === null ? 'no session' : `${d.value}%`}`).join(', ');
  return (
    <div className="bars" role="img" aria-label={`Attendance by day: ${description}`}>
      {data.map((d) => (
        <div key={d.day} className="bars__col">
          <span className="bars__value">{d.value === null ? '—' : `${d.value}%`}</span>
          <div className="bars__bar" style={{ height: `${(d.value ?? 0) * 1.5}px` }} />
          <span className="bars__day">{d.day}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const today = new Date().toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  const load = useCallback(() => {
    setError('');
    api('/dashboard/summary')
      .then(setData)
      .catch((e) => setError(e.message || 'Could not load the dashboard.'));
  }, []);

  useEffect(load, [load]);

  if (error) {
    return (
      <>
        <PageHeader title="Dashboard" subtitle={today} />
        <div className="content">
          <div className="notice notice--danger" role="alert">
            <span>{error}</span>
            <button type="button" className="btn btn--sm" onClick={load}>Try again</button>
          </div>
        </div>
      </>
    );
  }

  if (!data) {
    return (
      <>
        <PageHeader title="Dashboard" subtitle={today} />
        <div className="content"><p className="empty">Loading the dashboard…</p></div>
      </>
    );
  }

  const { actions, activity, attendanceByDay } = data;

  return (
    <>
      <PageHeader title="Dashboard" subtitle={today} />
      <div className="content">
        <section aria-label="Key indicators" className="grid-auto" style={{ '--min': '200px' }}>
          {toKpiCards(data.kpis).map((k) => <KpiCard key={k.label} {...k} />)}
        </section>

        <div className="grid-auto" style={{ '--min': '340px' }}>
          <section className="card">
            <div className="card__head">
              <h2>Action required</h2>
              <StatusPill tone={actions.length ? 'warning' : 'success'}>
                {actions.length} {actions.length === 1 ? 'item' : 'items'}
              </StatusPill>
            </div>
            {actions.length === 0 && <p className="empty">Nothing waiting for you.</p>}
            {actions.map((a) => (
              <div key={a.id} className="list-item">
                <div className="stack">
                  <strong style={{ fontSize: 14 }}>{a.title}</strong>
                  <span className="small muted">{actionMeta(a)}</span>
                </div>
                <Link to={a.to} className="btn btn--sm">{a.cta}</Link>
              </div>
            ))}
          </section>

          <section className="card">
            <div className="stack">
              <h2 style={{ fontSize: 17 }}>Workshop attendance this week</h2>
              <span className="small muted">Share of enrolled residents present, manual and RFID</span>
            </div>
            <AttendanceChart data={attendanceByDay} />
          </section>
        </div>

        <section className="card">
          <div className="card__head">
            <h2>Recent activity</h2>
            <span className="small muted">Every action below is also in the audit log</span>
          </div>
          {activity.length === 0 ? (
            <p className="empty">No activity yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 640 }}>
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Staff</th>
                    <th scope="col">Action</th>
                    <th scope="col">Resident</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.map((r) => (
                    <tr key={r.id}>
                      <td className="mono muted">{clock(r.at)}</td>
                      <td>{r.staff}</td>
                      <td>{r.action}</td>
                      <td className="mono">{r.resident || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
