import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { api } from '../../api/client.js';

// AI early warning: a local model scores each active resident from points, deductions,
// incidents, infirmary visits and absences. It only suggests; a person reviews and decides.
// API: workshops-backend/routes/risk.js

const LEVEL = {
  HIGH: { label: 'High', tone: 'danger' },
  WATCH: { label: 'Watch', tone: 'warning' },
  LOW: { label: 'Low', tone: 'success' },
};
const DECISION = { NO_ACTION: 'No action needed', FOLLOW_UP: 'Follow-up meeting planned', REFERRED: 'Referred to the psychologist' };
const fmtTime = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function ReviewForm({ resident, onSaved }) {
  const [decision, setDecision] = useState('FOLLOW_UP');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api(`/risk/${resident.residentId}/review`, { method: 'POST', body: { decision, note } });
      setNote('');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="stack" style={{ gap: 10, marginTop: 12 }} onSubmit={submit} noValidate>
      <label className="field">Your decision
        <select value={decision} onChange={(e) => setDecision(e.target.value)}>
          {Object.entries(DECISION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="field">Note (optional)
        <textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="field__error">{error}</p>}
      <div><button type="submit" className="btn btn--primary btn--sm" disabled={saving}>{saving ? 'Saving…' : 'Mark as reviewed'}</button></div>
    </form>
  );
}

export default function Risk() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await api('/risk'));
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const flagged = data ? data.residents.filter((r) => r.level !== 'LOW').length : 0;
  const t = data?.model.trainedOn;

  return (
    <>
      <PageHeader title="Early warning" subtitle={data ? `${flagged} resident${flagged === 1 ? '' : 's'} to look at · ${data.residents.length} active` : 'Loading…'} />
      <div className="content">
        <p className="notice notice--warning">
          This score is a suggestion, not a decision. It reads the last 4 weeks of points, deductions, incidents,
          infirmary visits and absences. A staff member reviews each flag and decides what to do.
        </p>
        {error && <p className="notice notice--danger" role="alert">{error}</p>}
        {data && (
          <section className="card">
            <div className="card__head">
              <h2>Residents by risk</h2>
              <span className="small muted">Model trained here on {t.windows} weekly snapshots ({t.positives} followed by an incident or deduction within {t.horizonDays} days)</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Resident</th><th>Score</th><th>Level</th><th>Why</th><th>Last review</th><th /></tr>
                </thead>
                <tbody>
                  {data.residents.map((r) => (
                    <tr key={r.residentId}>
                      <td><div className="stack"><strong>{r.name}</strong><span className="small muted">{r.department ?? ''}</span></div></td>
                      <td><strong>{r.score}</strong><span className="small muted"> / 100</span></td>
                      <td><StatusPill tone={LEVEL[r.level].tone}>{LEVEL[r.level].label}</StatusPill></td>
                      <td className="small" style={{ minWidth: 260 }}>
                        {r.reasons.length ? <ul style={{ margin: 0, paddingLeft: 16 }}>{r.reasons.map((x) => <li key={x.feature}>{x.text}</li>)}</ul> : <span className="muted">No warning sign</span>}
                        {open === r.residentId && <ReviewForm resident={r} onSaved={() => { setOpen(null); load(); }} />}
                      </td>
                      <td className="small">
                        {r.lastReview
                          ? <div className="stack"><span>{DECISION[r.lastReview.decision]}</span><span className="muted">{r.lastReview.by ?? 'Staff'} · {fmtTime(r.lastReview.at)}</span>{r.lastReview.note && <span className="muted">“{r.lastReview.note}”</span>}</div>
                          : <span className="muted">Not reviewed</span>}
                      </td>
                      <td>
                        <button type="button" className="btn btn--sm" onClick={() => setOpen(open === r.residentId ? null : r.residentId)}>
                          {open === r.residentId ? 'Cancel' : 'Review'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
