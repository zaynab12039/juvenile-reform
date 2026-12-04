import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import Modal from '../../components/Modal.jsx';
import { api } from '../../api/client.js';

// FR-22: incident reports with a review step, separate from points.
// API: workshops-backend/routes/incidents.js

const SEVERITIES = { LOW: { label: 'Low', tone: 'neutral' }, MEDIUM: { label: 'Medium', tone: 'warning' }, HIGH: { label: 'High', tone: 'danger' } };
const STATUS = {
  OPEN: { label: 'Open', tone: 'warning' },
  UNDER_REVIEW: { label: 'Under review', tone: 'neutral' },
  CLOSED: { label: 'Closed', tone: 'success' },
};
// Suggestions only: any place can be typed.
const LOCATIONS = ['Carpentry workshop', 'Electrical workshop', 'Kitchen', 'Classroom A', 'Dining hall', 'Courtyard', 'Dormitory corridor'];

const fmt = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function ReportModal({ residents, onClose, onSaved }) {
  const [form, setForm] = useState({ residentId: '', title: '', location: '', severity: 'LOW', description: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };

  const save = async () => {
    if (!form.residentId) return setError('Choose the resident.');
    if (form.title.trim().length < 3) return setError('Write a short summary.');
    if (form.description.trim().length < 10) return setError('Describe what happened (at least 10 characters).');
    setBusy(true);
    try {
      const { incident } = await api('/incidents', { method: 'POST', body: { ...form, residentId: Number(form.residentId) } });
      onSaved(incident);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Report an incident"
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Sending…' : 'Submit report'}</button></>}
    >
      <label className="field">Resident
        <select value={form.residentId} onChange={set('residentId')}>
          <option value="">Choose a resident</option>
          {residents.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.file_number}</option>)}
        </select>
      </label>
      <label className="field">Summary
        <input value={form.title} onChange={set('title')} maxLength={200} placeholder="e.g. Argument over tools" />
      </label>
      <div className="two-cols">
        <label className="field">Location
          <input value={form.location} onChange={set('location')} list="incident-locations" maxLength={100} />
          <datalist id="incident-locations">{LOCATIONS.map((l) => <option key={l} value={l} />)}</datalist>
        </label>
        <label className="field">Severity
          <select value={form.severity} onChange={set('severity')}>
            {Object.entries(SEVERITIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
      </div>
      <label className="field">What happened
        <textarea rows={4} value={form.description} onChange={set('description')} maxLength={4000} placeholder="Facts only: who, what, when. No judgement." />
      </label>
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
      <p className="small muted" style={{ margin: 0 }}>Reporting an incident does not deduct points. A deduction is a separate request that a supervisor approves.</p>
    </Modal>
  );
}

function IncidentDetail({ id, user, onChanged }) {
  const [incident, setIncident] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setIncident(null);
    api(`/incidents/${id}`).then((d) => setIncident(d.incident)).catch((err) => setError(err.message));
  }, [id]);

  if (!incident) {
    return <section className="card" style={{ flex: '1 1 380px' }}>{error ? <p className="notice notice--danger">{error}</p> : <p className="muted">Loading…</p>}</section>;
  }

  const canDecide = [ROLES.SUPERVISOR, ROLES.ADMIN].includes(user.role);
  const ownReport = incident.reportedById === user.id;

  const run = async (path, method, body, { needsNote = false } = {}) => {
    if (needsNote && !note.trim()) return setError('Write the decision in the note before closing.');
    setBusy(true);
    setError('');
    try {
      const d = await api(path, { method, body });
      setIncident(d.incident);
      setNote('');
      onChanged(d.incident);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const addNote = () => (note.trim() ? run(`/incidents/${id}/notes`, 'POST', { body: note }) : setError('Write a note first.'));
  const review = () => run(`/incidents/${id}/status`, 'PATCH', { status: 'UNDER_REVIEW', note: note || undefined });
  const close = () => run(`/incidents/${id}/status`, 'PATCH', { status: 'CLOSED', note }, { needsNote: true });

  return (
    <section className="card" style={{ flex: '1 1 380px' }}>
      <div className="card__head">
        <h2>Incident #{incident.id}</h2>
        <StatusPill tone={STATUS[incident.status].tone}>{STATUS[incident.status].label}</StatusPill>
      </div>
      <strong>{incident.title}</strong>
      <div className="two-cols small">
        <div className="stack"><span className="muted">Resident</span><strong>{incident.residentName} · {incident.fileNumber}</strong></div>
        <div className="stack"><span className="muted">When</span><strong>{fmt(incident.createdAt)}</strong></div>
        <div className="stack"><span className="muted">Location</span><strong>{incident.location || '—'}</strong></div>
        <div className="stack"><span className="muted">Reported by</span><strong>{incident.reportedBy || '—'}</strong></div>
        <div className="stack"><span className="muted">Severity</span><span><StatusPill tone={SEVERITIES[incident.severity].tone}>{SEVERITIES[incident.severity].label}</StatusPill></span></div>
      </div>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{incident.description}</p>

      <h3 style={{ fontSize: 15 }}>Follow-up</h3>
      {incident.notes.length === 0 && <p className="small muted" style={{ margin: 0 }}>No follow-up yet.</p>}
      {incident.notes.map((n) => (
        <div key={n.id} className="stack" style={{ padding: 10, background: 'var(--surface-soft)', borderRadius: 8 }}>
          <span className="muted" style={{ fontSize: 12 }}>
            {n.author || 'Former staff'} · {fmt(n.createdAt)}
            {n.kind === 'STATUS' && <> · <StatusPill tone={STATUS[n.status].tone}>{STATUS[n.status].label}</StatusPill></>}
          </span>
          <span style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{n.body}</span>
        </div>
      ))}

      {incident.status !== 'CLOSED' && (
        <>
          <label className="field">{canDecide ? 'Note or decision' : 'Add a follow-up note'}
            <textarea rows={3} value={note} onChange={(e) => { setNote(e.target.value); setError(''); }} maxLength={2000} />
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn" onClick={addNote} disabled={busy}>Add note</button>
            {canDecide && incident.status === 'OPEN' && (
              <button type="button" className="btn" onClick={review} disabled={busy}>Mark under review</button>
            )}
            {canDecide && !ownReport && (
              <button type="button" className="btn btn--primary" onClick={close} disabled={busy}>Close incident</button>
            )}
          </div>
          {!canDecide && <p className="small muted" style={{ margin: 0 }}>Only a supervisor can review or close an incident.</p>}
          {canDecide && ownReport && <p className="small muted" style={{ margin: 0 }}>You reported this incident, so another supervisor must close it.</p>}
        </>
      )}
      {incident.status === 'CLOSED' && incident.reviewedBy && (
        <p className="small muted" style={{ margin: 0 }}>Closed by {incident.reviewedBy} on {fmt(incident.reviewedAt)}.</p>
      )}
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </section>
  );
}

export default function Incidents() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState(null);
  const [counts, setCounts] = useState(null);
  const [residents, setResidents] = useState([]);
  const [status, setStatus] = useState('ALL');
  const [severity, setSeverity] = useState('ALL');
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const selectedId = Number(searchParams.get('id')) || null;
  const select = useCallback((id) => setSearchParams(id ? { id: String(id) } : {}, { replace: true }), [setSearchParams]);

  const load = useCallback(async () => {
    try {
      const d = await api(`/incidents?status=${status}&severity=${severity}`);
      setItems(d.incidents);
      setCounts(d.counts);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [status, severity]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api('/residents').then((d) => setResidents(d.data || [])).catch(() => setResidents([]));
  }, []);

  // Open the first incident when none is chosen.
  useEffect(() => {
    if (!selectedId && items?.length) select(items[0].id);
  }, [items, selectedId, select]);

  const saved = (incident) => {
    setShowForm(false);
    select(incident.id);
    load();
  };

  return (
    <>
      <PageHeader
        title="Incidents"
        subtitle={counts ? `${counts.open} open · ${counts.underReview} under review${counts.highOpen ? ` · ${counts.highOpen} high severity` : ''}` : 'Loading…'}
        actions={<button type="button" className="btn btn--primary" onClick={() => setShowForm(true)}>Report an incident</button>}
      />
      <div className="content">
        {error && <p className="notice notice--danger" role="alert">{error}</p>}
        <div className="row">
          <section className="card" style={{ flex: '2 1 520px' }}>
            <div className="filter-bar">
              <label className="field">Status
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="ALL">All</option>
                  {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </label>
              <label className="field">Severity
                <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
                  <option value="ALL">All</option>
                  {Object.entries(SEVERITIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </label>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 620 }}>
                <thead>
                  <tr><th scope="col">#</th><th scope="col">Date</th><th scope="col">Resident</th><th scope="col">Summary</th><th scope="col">Severity</th><th scope="col">Status</th></tr>
                </thead>
                <tbody>
                  {items?.map((i) => (
                    <tr key={i.id} onClick={() => select(i.id)} style={{ cursor: 'pointer', background: i.id === selectedId ? 'var(--accent-select)' : undefined }}>
                      <td className="mono"><button type="button" className="btn btn--sm" onClick={() => select(i.id)} aria-label={`Open incident ${i.id}`}>{i.id}</button></td>
                      <td className="mono muted" style={{ whiteSpace: 'nowrap' }}>{fmt(i.createdAt)}</td>
                      <td>{i.residentName}<div className="small muted">{i.fileNumber}</div></td>
                      <td>{i.title}{i.location && <div className="small muted">{i.location}</div>}</td>
                      <td><StatusPill tone={SEVERITIES[i.severity].tone}>{SEVERITIES[i.severity].label}</StatusPill></td>
                      <td><StatusPill tone={STATUS[i.status].tone}>{STATUS[i.status].label}</StatusPill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {items && items.length === 0 && <p className="empty">No incident matches these filters.</p>}
            </div>
          </section>
          {selectedId && <IncidentDetail key={selectedId} id={selectedId} user={user} onChanged={load} />}
        </div>
      </div>
      {showForm && <ReportModal residents={residents} onClose={() => setShowForm(false)} onSaved={saved} />}
    </>
  );
}
