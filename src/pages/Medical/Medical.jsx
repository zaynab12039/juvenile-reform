import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import Modal from '../../components/Modal.jsx';
import { LockIcon } from '../../components/Icons.jsx';
import { api } from '../../api/client.js';
import ConsultationForm from './ConsultationForm.jsx';
import './Medical.css';

// Data from workshops-backend/routes/medical.js (medical staff only; every view is audited).

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

// 'YYYY-MM-DD' → '28 Oct 2026', read as a calendar date (no time-zone shift).
function formatDate(value, withYear = true) {
  if (!value) return '—';
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', ...(withYear ? { year: 'numeric' } : {}),
  });
}

const formatWhen = (value) =>
  new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function RecordModal({ record, onClose, onSave }) {
  const [bloodGroup, setBloodGroup] = useState(record.bloodGroup || '');
  const [allergies, setAllergies] = useState(record.allergies.join(', '));
  const [dietaryFlag, setDietaryFlag] = useState(record.dietaryFlag || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await onSave({
        bloodGroup: bloodGroup || null,
        allergies: allergies.split(',').map((a) => a.trim()).filter(Boolean),
        dietaryFlag: dietaryFlag.trim() || null,
      });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Edit allergies and diet"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      )}
    >
      <label className="field">Blood group
        <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)}>
          <option value="">Unknown</option>
          {BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>
      <label className="field">Allergies (separate with commas)
        <input value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="Penicillin, Peanuts" />
      </label>
      <label className="field">Dietary flag for the kitchen
        <input value={dietaryFlag} onChange={(e) => setDietaryFlag(e.target.value)} placeholder="No peanuts" maxLength={120} />
        <span className="small muted">The kitchen sees this line only, never the diagnosis.</span>
      </label>
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </Modal>
  );
}

const localToday = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

function TreatmentModal({ onClose, onSave }) {
  const [form, setForm] = useState({ name: '', dose: '', schedule: '', until: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setError(''); };

  const save = async () => {
    if (!form.name.trim()) {
      setError('Enter the treatment name.');
      return;
    }
    if (form.until && form.until < localToday()) {
      setError('The end date cannot be in the past.');
      return;
    }
    setBusy(true);
    try {
      await onSave({ ...form, until: form.until || null });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Add treatment"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Add treatment'}</button>
        </>
      )}
    >
      <label className="field">Treatment
        <input value={form.name} onChange={set('name')} placeholder="e.g. Paracetamol" maxLength={120} autoFocus />
      </label>
      <div className="two-cols">
        <label className="field">Dose
          <input value={form.dose} onChange={set('dose')} placeholder="e.g. 500 mg" maxLength={60} />
        </label>
        <label className="field">Until
          <input type="date" value={form.until} min={localToday()} onChange={set('until')} />
        </label>
      </div>
      <label className="field">Schedule
        <input value={form.schedule} onChange={set('schedule')} placeholder="e.g. If pain, max 3 per day" maxLength={200} />
      </label>
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </Modal>
  );
}

export default function Medical() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [residents, setResidents] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // 'record' | 'treatment'

  const selectedId = Number(searchParams.get('resident')) || residents?.[0]?.id || null;

  useEffect(() => {
    api('/medical/residents')
      .then((d) => setResidents(d.residents))
      .catch((e) => setError(e.message));
  }, []);

  const load = useCallback(() => {
    if (!selectedId) return;
    setError('');
    api(`/medical/residents/${selectedId}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [selectedId]);

  useEffect(() => { setData(null); load(); }, [load]);

  const base = `/medical/residents/${selectedId}`;
  const saveRecord = (body) => api(`${base}/record`, { method: 'PUT', body }).then(load);
  const saveConsultation = (body) => api(`${base}/consultations`, { method: 'POST', body }).then(load);
  const saveTreatment = (body) => api(`${base}/treatments`, { method: 'POST', body }).then(load);
  const stopTreatment = (id) =>
    api(`/medical/treatments/${id}/stop`, { method: 'PATCH' }).then(load).catch((e) => setError(e.message));

  const picker = residents && residents.length > 0 && (
    <label className="field medical-picker">
      <span className="small muted">Resident</span>
      <select value={selectedId ?? ''} onChange={(e) => setSearchParams({ resident: e.target.value })}>
        {residents.map((r) => (
          <option key={r.id} value={r.id}>{r.name} · {r.fileNumber}{r.status !== 'Active' ? ` (${r.status})` : ''}</option>
        ))}
      </select>
    </label>
  );

  const resident = data?.resident;

  return (
    <>
      <PageHeader title="Medical record" subtitle={resident ? `Residents › ${resident.name} › Medical` : 'Residents › Medical'} actions={picker} />
      <div className="content">
        <div className="notice notice--danger" role="note">
          <LockIcon size={20} />
          <span><strong>Restricted record.</strong> Only medical staff can open it, and every view and change is written to the audit log.</span>
        </div>

        {error && (
          <div className="notice notice--warning" role="alert">{error}</div>
        )}
        {residents && residents.length === 0 && <p className="empty">No residents yet.</p>}
        {!data && !error && (residents === null || residents.length > 0) && <p className="empty">Loading the record…</p>}

        {data && (
          <>
            <section className="card patient">
              <div className="patient__who">
                <span className="avatar avatar--lg" aria-hidden="true">{resident.initials}</span>
                <div className="stack">
                  <h2 style={{ fontSize: 20 }}>{resident.name}</h2>
                  <span className="small muted">
                    <span className="mono">{resident.fileNumber}</span> · born {formatDate(resident.birthDate)} · blood group {data.record.bloodGroup || 'unknown'}
                    {data.record.dietaryFlag && <> · diet: {data.record.dietaryFlag}</>}
                  </span>
                </div>
              </div>
              <div className="patient__allergies">
                <span className="small muted">Allergies</span>
                {data.record.allergies.length === 0 && <span className="small">None recorded</span>}
                {data.record.allergies.map((a) => <StatusPill key={a} tone="warning">{a}</StatusPill>)}
                <button type="button" className="btn btn--sm" onClick={() => setModal('record')}>Edit</button>
              </div>
            </section>

            <div className="row">
              <section className="card consultations">
                <h2 style={{ fontSize: 17, marginBottom: 8 }}>Consultations</h2>
                {data.consultations.length === 0 && <p className="empty">No consultation yet.</p>}
                {data.consultations.map((c) => (
                  <div key={c.id} className="consultation">
                    <span className="mono muted">{formatDate(c.date)}</span>
                    <div className="stack" style={{ gap: 4 }}>
                      <strong style={{ fontSize: 14 }}>{c.type}{c.author ? ` · ${c.author}` : ''}</strong>
                      <span style={{ fontSize: 14, color: 'var(--ink-2)', whiteSpace: 'pre-line' }}>{c.notes}</span>
                    </div>
                  </div>
                ))}
              </section>
              <ConsultationForm key={selectedId} onSave={saveConsultation} />
            </div>

            <div className="row">
              <section className="card treatments">
                <div className="card__head">
                  <h2>Current treatments</h2>
                  <button type="button" className="btn btn--sm" onClick={() => setModal('treatment')}>Add treatment</button>
                </div>
                {data.treatments.length === 0 ? (
                  <p className="empty">No current treatment.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table" style={{ minWidth: 520 }}>
                      <thead>
                        <tr>
                          <th scope="col">Treatment</th>
                          <th scope="col">Dose</th>
                          <th scope="col">Schedule</th>
                          <th scope="col">Until</th>
                          <th scope="col"><span className="sr-only">Actions</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.treatments.map((t) => (
                          <tr key={t.id}>
                            <td style={{ fontWeight: 500 }}>{t.name}</td>
                            <td>{t.dose || '—'}</td>
                            <td>{t.schedule || '—'}</td>
                            <td className="mono muted">{formatDate(t.until, false)}</td>
                            <td>
                              <button type="button" className="btn btn--sm" onClick={() => stopTreatment(t.id)} aria-label={`Stop ${t.name}`}>Stop</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="card access-log">
                <h2 style={{ fontSize: 17 }}>Who accessed this record</h2>
                {data.accessLog.map((x) => (
                  <div key={x.id} className="access-row">
                    <div className="stack">
                      <span style={{ fontSize: 14, fontWeight: 500 }}>{x.who}</span>
                      <span className="muted" style={{ fontSize: 12 }}>{x.action}</span>
                    </div>
                    <span className="mono muted" style={{ flex: 'none' }}>{formatWhen(x.at)}</span>
                  </div>
                ))}
              </section>
            </div>
          </>
        )}
      </div>

      {modal === 'record' && data && (
        <RecordModal record={data.record} onClose={() => setModal(null)} onSave={saveRecord} />
      )}
      {modal === 'treatment' && (
        <TreatmentModal onClose={() => setModal(null)} onSave={saveTreatment} />
      )}
    </>
  );
}
