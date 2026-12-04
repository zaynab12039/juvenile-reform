import { useEffect, useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { SearchIcon } from '../../components/Icons.jsx';
import { api, getAccessToken, refreshSession } from '../../api/client.js';
import { ROLE_LABELS } from '../../config/navigation.js';

// FR-25 / US-22: read-only view of audit_logs and points_audit_logs.
// The tables are append-only in the database and audit_logs is hash-chained
// (workshops-backend/db/migrations/006_audit_integrity.sql).

const ACTION_TONE = (a) => {
  if (a.endsWith('_FAILED') || a.startsWith('ALERT_ESCALATED') || a.endsWith('_REJECTED')) return 'danger';
  if (a.startsWith('MEDICAL') || a.startsWith('ALERT') || a.startsWith('AUDIT')) return 'warning';
  if (a === 'LOGIN' || a.endsWith('_VERIFIED') || a.endsWith('_APPROVED')) return 'success';
  return 'neutral';
};

const ROLE_NAME = (role) => ROLE_LABELS[role] || ROLE_LABELS[String(role || '').toUpperCase()] || (role ? role.replace(/_/g, ' ') : '—');

// Short, readable summary of the details JSON (never the whole object).
function detailText(details) {
  if (!details || typeof details !== 'object') return '';
  return Object.entries(details)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${v}`)
    .join(' · ');
}

const fmtTime = (t) => {
  const d = new Date(t.replace(' ', 'T'));
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function AuditLog() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [integrity, setIntegrity] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const q = useDebounced(query, 300);

  const params = new URLSearchParams();
  if (category !== 'ALL') params.set('category', category);
  if (q.trim()) params.set('q', q.trim());
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const filterString = params.toString();

  useEffect(() => setPage(1), [filterString]);

  useEffect(() => {
    const p = new URLSearchParams(filterString);
    p.set('page', String(page));
    setError('');
    api(`/audit-logs?${p}`).then(setData).catch((err) => setError(err.message));
  }, [filterString, page]);

  const checkIntegrity = () => {
    setIntegrity({ checking: true });
    api('/audit-logs/verify').then(setIntegrity).catch((err) => setIntegrity({ error: err.message }));
  };
  useEffect(checkIntegrity, []);

  // The CSV needs the Authorization header, so it is fetched and saved as a file.
  const exportCsv = async () => {
    setExporting(true);
    try {
      const url = `/api/audit-logs/export.csv?${filterString}`;
      let res = await fetch(url, { headers: { Authorization: `Bearer ${getAccessToken()}` } });
      if (res.status === 401 && (await refreshSession())) {
        res = await fetch(url, { headers: { Authorization: `Bearer ${getAccessToken()}` } });
      }
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Append-only record of sign-ins and sensitive actions"
        actions={<button type="button" className="btn" onClick={exportCsv} disabled={exporting}>{exporting ? 'Exporting…' : 'Export CSV'}</button>}
      />
      <div className="content">
        <section className="grid-auto" style={{ '--min': '200px' }}>
          <div className="card"><span className="small muted">Events today</span><span style={{ fontSize: 28, fontWeight: 600 }}>{data?.stats.eventsToday ?? '—'}</span></div>
          <div className="card"><span className="small muted">Failed sign-ins today</span><span style={{ fontSize: 28, fontWeight: 600, color: data?.stats.failedSigninsToday ? 'var(--danger-ink)' : undefined }}>{data?.stats.failedSigninsToday ?? '—'}</span></div>
          <div className="card"><span className="small muted">Medical record accesses today</span><span style={{ fontSize: 28, fontWeight: 600 }}>{data?.stats.medicalAccessToday ?? '—'}</span></div>
          <div className="card">
            <span className="small muted">Integrity check</span>
            {!integrity || integrity.checking ? <span>Checking…</span>
              : integrity.error ? <span style={{ color: 'var(--danger-ink)' }}>{integrity.error}</span>
              : integrity.ok
                ? <span><StatusPill tone="success">Intact</StatusPill> <span className="small muted">{integrity.checked} events chained</span></span>
                : <span><StatusPill tone="danger">Broken</StatusPill> <span className="small">at event #{integrity.brokenSeq}</span></span>}
            <button type="button" className="btn btn--sm" style={{ alignSelf: 'flex-start', marginTop: 6 }} onClick={checkIntegrity}>Check again</button>
          </div>
        </section>

        <section className="card">
          <div className="filter-bar">
            <label className="search">
              <SearchIcon />
              <span className="sr-only">Search the log</span>
              <input type="search" placeholder="User, resident, action, IP…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label className="field">Category
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="ALL">All events</option>
                <option value="AUTH">Sign-ins</option>
                <option value="MEDICAL">Medical access</option>
                <option value="POINTS">Points</option>
                <option value="ALERTS">Emergency alerts</option>
                <option value="FAMILY">Family portal</option>
                <option value="WORKSHOPS">Workshops</option>
                <option value="INCIDENTS">Incidents</option>
                <option value="EDUCATION">Education</option>
                <option value="SOCIAL">Social follow-up</option>
                <option value="REPORTS">PDF reports</option>
                <option value="STAFF">Staff, departments, residents</option>
                <option value="AUDIT">Audit exports</option>
              </select>
            </label>
            <label className="field">From
              <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="field">To
              <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          {error && <p className="notice notice--danger" role="alert">{error}</p>}
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 860 }}>
              <thead>
                <tr><th scope="col">Time</th><th scope="col">User</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Detail</th><th scope="col">IP</th></tr>
              </thead>
              <tbody>
                {data?.logs.map((l) => (
                  <tr key={l.id}>
                    <td className="mono muted" style={{ whiteSpace: 'nowrap' }}>{fmtTime(l.time)}</td>
                    <td><div className="stack"><strong>{l.user}</strong><span className="muted" style={{ fontSize: 12 }}>{ROLE_NAME(l.role)}</span></div></td>
                    <td><StatusPill tone={ACTION_TONE(l.action)}>{l.action}</StatusPill></td>
                    <td>{l.target || '—'}</td>
                    <td className="muted">{detailText(l.details)}</td>
                    <td className="mono muted">{l.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data && data.logs.length === 0 && <p className="empty">No event matches.</p>}
          </div>
          {data && data.total > 0 && (
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
              <span className="small muted">{data.total} events · page {page} of {pages}</span>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn btn--sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Newer</button>
                <button type="button" className="btn btn--sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Older</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
