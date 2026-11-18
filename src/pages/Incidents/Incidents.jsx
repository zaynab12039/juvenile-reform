import { useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import Modal from '../../components/Modal.jsx';
import { incidents as initial, LOCATIONS, residentOptions, SEVERITIES, STATUS } from './mockData.js';

const severityTone = { Low: 'neutral', Medium: 'warning', High: 'danger' };

function ReportModal({ onClose, onSave }) {
  const [form, setForm] = useState({ resident: residentOptions[0].label, location: LOCATIONS[0], severity: 'Low', description: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };

  const save = () => {
    if (form.description.trim().length < 10) {
      setError('Describe what happened (at least 10 characters).');
      return;
    }
    // TODO: api('/incidents', { method: 'POST', body: form })
    onSave(form);
  };

  return (
    <Modal
      title="Report an incident"
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn btn--primary" onClick={save}>Submit report</button></>}
    >
      <label className="field">Resident
        <select value={form.resident} onChange={set('resident')}>
          {residentOptions.map((r) => <option key={r.id}>{r.label}</option>)}
        </select>
      </label>
      <div className="two-cols">
        <label className="field">Location
          <select value={form.location} onChange={set('location')}>{LOCATIONS.map((l) => <option key={l}>{l}</option>)}</select>
        </label>
        <label className="field">Severity
          <select value={form.severity} onChange={set('severity')}>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
      </div>
      <label className="field">What happened
        <textarea rows={4} value={form.description} onChange={set('description')} placeholder="Facts only: who, what, when. No judgement." />
        {error && <span className="field__error">{error}</span>}
      </label>
      <p className="small muted" style={{ margin: 0 }}>Reporting an incident does not deduct points. A deduction is a separate request that a supervisor approves.</p>
    </Modal>
  );
}

function IncidentDetail({ incident, user, onUpdate }) {
  const [note, setNote] = useState('');
  const canDecide = [ROLES.SUPERVISOR, ROLES.ADMIN].includes(user.role);
  const ownReport = incident.reportedBy === user.name;

  const addNote = () => {
    if (!note.trim()) return;
    onUpdate({ ...incident, followUp: [...incident.followUp, { by: user.name, when: 'Today', text: note.trim() }] });
    setNote('');
  };

  return (
    <section className="card" style={{ flex: '1 1 380px' }}>
      <div className="card__head">
        <h2>Incident #{incident.id}</h2>
        <StatusPill tone={STATUS[incident.status].tone}>{STATUS[incident.status].label}</StatusPill>
      </div>
      <div className="two-cols small">
        <div className="stack"><span className="muted">Resident</span><strong>{incident.resident}</strong></div>
        <div className="stack"><span className="muted">When</span><strong>{incident.date}</strong></div>
        <div className="stack"><span className="muted">Location</span><strong>{incident.location}</strong></div>
        <div className="stack"><span className="muted">Reported by</span><strong>{incident.reportedBy}</strong></div>
      </div>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>{incident.description}</p>

      <h3 style={{ fontSize: 15 }}>Follow-up</h3>
      {incident.followUp.length === 0 && <p className="small muted" style={{ margin: 0 }}>No follow-up yet.</p>}
      {incident.followUp.map((f, i) => (
        <div key={i} className="stack" style={{ padding: 10, background: 'var(--surface-soft)', borderRadius: 8 }}>
          <span className="muted" style={{ fontSize: 12 }}>{f.by} · {f.when}</span>
          <span style={{ fontSize: 14 }}>{f.text}</span>
        </div>
      ))}

      {incident.status !== 'CLOSED' && (
        <>
          <label className="field">Add a follow-up note
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn" onClick={addNote}>Add note</button>
            {canDecide && incident.status === 'OPEN' && (
              <button type="button" className="btn" onClick={() => onUpdate({ ...incident, status: 'UNDER_REVIEW' })}>Mark under review</button>
            )}
            {canDecide && !ownReport && (
              <button type="button" className="btn btn--primary" onClick={() => onUpdate({ ...incident, status: 'CLOSED' })}>Close incident</button>
            )}
          </div>
          {!canDecide && <p className="small muted" style={{ margin: 0 }}>Only a supervisor can review or close an incident.</p>}
          {canDecide && ownReport && <p className="small muted" style={{ margin: 0 }}>You reported this incident, so another supervisor must close it.</p>}
        </>
      )}
    </section>
  );
}

export default function Incidents() {
  const { user } = useAuth();
  const [items, setItems] = useState(initial);
  const [selectedId, setSelectedId] = useState(initial[0].id);
  const [status, setStatus] = useState('ALL');
  const [severity, setSeverity] = useState('ALL');
  const [showForm, setShowForm] = useState(false);

  const filtered = useMemo(() => items.filter((i) =>
    (status === 'ALL' || i.status === status) && (severity === 'ALL' || i.severity === severity)
  ), [items, status, severity]);
  const selected = items.find((i) => i.id === selectedId);

  const save = (form) => {
    const id = Math.max(...items.map((i) => i.id)) + 1;
    const now = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' ·');
    setItems((xs) => [{ id, date: now, status: 'OPEN', reportedBy: user.name, followUp: [], ...form }, ...xs]);
    setSelectedId(id);
    setShowForm(false);
  };

  const update = (next) => setItems((xs) => xs.map((x) => (x.id === next.id ? next : x)));

  return (
    <>
      <PageHeader
        title="Incidents"
        subtitle={`${items.filter((i) => i.status !== 'CLOSED').length} open or under review`}
        actions={<button type="button" className="btn btn--primary" onClick={() => setShowForm(true)}>Report an incident</button>}
      />
      <div className="content">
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
                  {SEVERITIES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 600 }}>
                <thead>
                  <tr><th scope="col">#</th><th scope="col">Date</th><th scope="col">Resident</th><th scope="col">Location</th><th scope="col">Severity</th><th scope="col">Status</th></tr>
                </thead>
                <tbody>
                  {filtered.map((i) => (
                    <tr key={i.id} onClick={() => setSelectedId(i.id)} style={{ cursor: 'pointer', background: i.id === selectedId ? 'var(--accent-select)' : undefined }}>
                      <td className="mono"><button type="button" className="btn btn--sm" onClick={() => setSelectedId(i.id)} aria-label={`Open incident ${i.id}`}>{i.id}</button></td>
                      <td className="mono muted">{i.date}</td>
                      <td>{i.resident}</td>
                      <td>{i.location}</td>
                      <td><StatusPill tone={severityTone[i.severity]}>{i.severity}</StatusPill></td>
                      <td><StatusPill tone={STATUS[i.status].tone}>{STATUS[i.status].label}</StatusPill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length === 0 && <p className="empty">No incident matches these filters.</p>}
            </div>
          </section>
          {selected && <IncidentDetail key={selected.id} incident={selected} user={user} onUpdate={update} />}
        </div>
      </div>
      {showForm && <ReportModal onClose={() => setShowForm(false)} onSave={save} />}
    </>
  );
}
