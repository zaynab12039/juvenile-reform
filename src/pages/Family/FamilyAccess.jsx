import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { api } from '../../api/client.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import Modal from '../../components/Modal.jsx';
import './Family.css';

const RELATIONSHIPS = {
  MOTHER: 'Mother', FATHER: 'Father', LEGAL_GUARDIAN: 'Legal guardian',
  GRANDPARENT: 'Grandparent', SIBLING: 'Brother or sister', OTHER: 'Other',
};
const STATUS = {
  PENDING: ['warning', 'Waiting'],
  VERIFIED: ['success', 'Verified'],
  REJECTED: ['danger', 'Refused'],
};
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

// US-17: the supervisor checks the documents in person, then opens or refuses access.
function DecisionModal({ request, mode, onClose, onDone }) {
  const [value, setValue] = useState(mode === 'verify' ? 'National ID card + birth certificate' : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const verify = mode === 'verify';

  const submit = async (e) => {
    e.preventDefault();
    if (!value.trim()) {
      setError(verify ? 'Say which documents you checked.' : 'Give the reason.');
      return;
    }
    setBusy(true);
    try {
      await api(`/family/requests/${request.id}/${mode}`, {
        method: 'POST',
        body: verify ? { documentsChecked: value } : { reason: value },
      });
      onDone();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={verify ? 'Open family access' : 'Refuse family access'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="family-decision" className={verify ? 'btn btn--primary' : 'btn btn--dark'} disabled={busy}>
            {verify ? 'Open access' : 'Refuse'}
          </button>
        </>
      }
    >
      <form id="family-decision" className="stack" style={{ gap: 14 }} onSubmit={submit}>
        <p style={{ margin: 0 }}>
          <strong>{request.guardianName}</strong> ({RELATIONSHIPS[request.relationship].toLowerCase()}) for{' '}
          <strong>{request.residentName}</strong> · {request.fileNumber}
        </p>
        <label className="field">{verify ? 'Documents you checked in person' : 'Reason'}
          <input value={value} onChange={(e) => { setValue(e.target.value); setError(''); }} maxLength={verify ? 200 : 300} autoFocus />
          {verify && <span className="small muted">Write the type of document only, never its number.</span>}
        </label>
        {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
      </form>
    </Modal>
  );
}

function Requests() {
  const [showAll, setShowAll] = useState(false);
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState('');
  const [deciding, setDeciding] = useState(null);

  const load = useCallback(() => {
    api(`/family/requests?status=${showAll ? 'ALL' : 'PENDING'}`)
      .then((d) => setRequests(d.requests))
      .catch((err) => setError(err.message));
  }, [showAll]);
  useEffect(load, [load]);

  return (
    <section className="card">
      <div className="card__head">
        <h2>Access requests</h2>
        <label className="row small" style={{ gap: 6 }}>
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show decided ones
        </label>
      </div>
      {error && <p className="notice notice--danger" role="alert">{error}</p>}
      {requests.length === 0 ? (
        <p className="empty">{showAll ? 'No request yet.' : 'No request waiting.'}</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Asked</th><th>Guardian</th><th>Child</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmt(r.requestedAt)}</td>
                  <td>
                    <strong>{r.guardianName}</strong> · {RELATIONSHIPS[r.relationship]}
                    <div className="small muted">{r.email}{r.phone && ` · ${r.phone}`}</div>
                  </td>
                  <td>{r.residentName}<div className="small muted">{r.fileNumber}</div></td>
                  <td>
                    <StatusPill tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</StatusPill>
                    {r.status !== 'PENDING' && (
                      <div className="small muted">
                        {r.decidedBy} · {fmt(r.decidedAt)}
                        <br />{r.status === 'VERIFIED' ? r.documentsChecked : r.rejectionReason}
                      </div>
                    )}
                  </td>
                  <td>
                    {r.status === 'PENDING' && (
                      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <button type="button" className="btn btn--sm btn--primary" onClick={() => setDeciding({ request: r, mode: 'verify' })}>Verify…</button>
                        <button type="button" className="btn btn--sm" onClick={() => setDeciding({ request: r, mode: 'reject' })}>Refuse…</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {deciding && <DecisionModal {...deciding} onClose={() => setDeciding(null)} onDone={load} />}
    </section>
  );
}

// FR-19: message the family of one resident, and see who read what (acknowledgement log).
function Messages() {
  const [residents, setResidents] = useState([]);
  const [residentId, setResidentId] = useState('');
  const [log, setLog] = useState(null);
  const [form, setForm] = useState({ title: '', body: '' });
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/residents').then((d) => setResidents(d.data || [])).catch(() => setResidents([]));
  }, []);

  const loadLog = useCallback(() => {
    if (!residentId) return setLog(null);
    api(`/family/residents/${residentId}/notifications`).then(setLog).catch((err) => setError(err.message));
  }, [residentId]);
  useEffect(loadLog, [loadLog]);

  const verified = log?.guardians.filter((g) => g.status === 'VERIFIED') || [];

  const send = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) {
      setError('Write a title and a message.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const d = await api(`/family/residents/${residentId}/notify`, { method: 'POST', body: form });
      setSent(`Sent to ${d.sent} guardian${d.sent > 1 ? 's' : ''}.`);
      setForm({ title: '', body: '' });
      loadLog();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="card__head">
        <h2>Messages to families</h2>
        <span className="small muted">Portal, plus email and SMS (simulated until a provider is connected)</span>
      </div>
      <label className="field" style={{ maxWidth: 360 }}>Resident
        <select value={residentId} onChange={(e) => { setResidentId(e.target.value); setSent(''); setError(''); }}>
          <option value="">Choose a resident</option>
          {residents.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.file_number}</option>)}
        </select>
      </label>

      {log && (
        <div className="family-messages">
          <div className="stack" style={{ gap: 10 }}>
            <p className="small muted" style={{ margin: 0 }}>
              {verified.length === 0
                ? 'No verified guardian for this resident yet.'
                : `Verified: ${verified.map((g) => `${g.guardianName} (${RELATIONSHIPS[g.relationship].toLowerCase()})`).join(', ')}`}
            </p>
            {verified.length > 0 && (
              <form className="stack" style={{ gap: 10 }} onSubmit={send}>
                <label className="field">Title
                  <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} maxLength={150} placeholder="e.g. Visit on Saturday" />
                </label>
                <label className="field">Message
                  <textarea rows={3} value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} maxLength={2000} />
                </label>
                <span className="small muted">Never write medical details or incident details here.</span>
                {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
                {sent && <p className="notice notice--warning" role="status" style={{ margin: 0 }}>{sent}</p>}
                <button type="submit" className="btn btn--primary" disabled={busy} style={{ alignSelf: 'flex-start' }}>Send to the family</button>
              </form>
            )}
          </div>
          <div>
            <h3 className="small muted" style={{ margin: '0 0 8px' }}>SENT AND READ</h3>
            {log.notifications.length === 0 ? <p className="empty">Nothing sent yet.</p> : (
              <ul className="family-log">
                {log.notifications.map((n) => (
                  <li key={n.id}>
                    <strong>{n.title}</strong>
                    <span className="small muted">
                      To {n.guardianName} · {fmt(n.createdAt)} · {n.deliveries.map((d) => d.channel.toLowerCase()).join(', ')}
                    </span>
                    {n.readAt
                      ? <StatusPill tone="success">Read {fmt(n.readAt)}</StatusPill>
                      : <StatusPill tone="neutral">Not read yet</StatusPill>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default function FamilyAccess() {
  const { user } = useAuth();
  const canVerify = ['SUPERVISOR', 'ADMIN'].includes(user.role);
  return (
    <>
      <PageHeader title="Family access" subtitle="Guardians see a summary only: no medical or incident details" />
      <div className="content">
        {canVerify && <Requests />}
        <Messages />
      </div>
    </>
  );
}
