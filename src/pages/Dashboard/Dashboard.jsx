import { Link } from 'react-router-dom';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { actions, activity, attendanceByDay, kpis } from './mockData.js';
import './Dashboard.css';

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
  const description = data.map((d) => `${d.day} ${d.value}%`).join(', ');
  return (
    <div className="bars" role="img" aria-label={`Attendance by day: ${description}`}>
      {data.map((d) => (
        <div key={d.day} className="bars__col">
          <span className="bars__value">{d.value}%</span>
          <div className="bars__bar" style={{ height: `${d.value * 1.5}px` }} />
          <span className="bars__day">{d.day}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const today = new Date().toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  return (
    <>
      <PageHeader title="Dashboard" subtitle={today} />
      <div className="content">
        <section aria-label="Key indicators" className="grid-auto" style={{ '--min': '200px' }}>
          {kpis.map((k) => <KpiCard key={k.label} {...k} />)}
        </section>

        <div className="grid-auto" style={{ '--min': '340px' }}>
          <section className="card">
            <div className="card__head">
              <h2>Action required</h2>
              <StatusPill tone="warning">{actions.length} items</StatusPill>
            </div>
            {actions.map((a) => (
              <div key={a.id} className="list-item">
                <div className="stack">
                  <strong style={{ fontSize: 14 }}>{a.title}</strong>
                  <span className="small muted">{a.meta}</span>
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
                    <td className="mono muted">{r.time}</td>
                    <td>{r.staff}</td>
                    <td>{r.action}</td>
                    <td className="mono">{r.resident}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
