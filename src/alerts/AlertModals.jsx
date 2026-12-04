import { useEffect, useState } from 'react';
import Modal from '../components/Modal.jsx';
import { api } from '../api/client.js';
import { ALERT_TYPES, SEVERITIES, closeAlert, raiseAlert } from '../api/alerts.js';
import { useAlerts } from './AlertsProvider.jsx';

// US-13: any staff member raises an alert from the web (type, location, resident, severity).
export function RaiseAlertModal({ onClose, onRaised }) {
  const alertsCtx = useAlerts();
  const [form, setForm] = useState({ type: 'MEDICAL', severity: 'HIGH', location: '', residentId: '', description: '' });
  const [residents, setResidents] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api('/residents')
      .then((d) => setResidents(Array.isArray(d?.data) ? d.data : []))
      .catch(() => setResidents([]));
  }, []);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.location.trim()) {
      setError('Say where it is happening.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const alert = await raiseAlert({ ...form, residentId: form.residentId || null });
      alertsCtx?.replace(alert);
      onRaised?.(alert);
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Raise an emergency alert"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="raise-alert" className="btn btn--alert" disabled={saving}>
            {saving ? 'Sending…' : 'Send alert'}
          </button>
        </>
      }
    >
      <form id="raise-alert" className="stack" style={{ gap: 14 }} onSubmit={submit}>
        <div className="two-cols">
          <label className="field">Type
            <select value={form.type} onChange={set('type')} autoFocus>
              {Object.entries(ALERT_TYPES).filter(([k]) => !['SMOKE', 'TEMPERATURE', 'PANIC'].includes(k))
                .map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label className="field">Severity
            <select value={form.severity} onChange={set('severity')}>
              {Object.entries(SEVERITIES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        </div>
        <label className="field">Location
          <input value={form.location} onChange={set('location')} placeholder="e.g. Courtyard, Dormitory B" maxLength={150} />
        </label>
        <label className="field">Resident involved (optional)
          <select value={form.residentId} onChange={set('residentId')}>
            <option value="">Nobody in particular</option>
            {residents.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.file_number}</option>)}
          </select>
        </label>
        <label className="field">What is happening (optional)
          <textarea rows={3} value={form.description} onChange={set('description')} maxLength={1000} placeholder="e.g. Resident fainted after sport" />
        </label>
        <span className="small muted">The infirmary and the supervisor are told at once, with sound. Without an answer in 2 minutes the alert is escalated.</span>
        {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
      </form>
    </Modal>
  );
}

// FR-16: an alert is closed with notes on what was done.
export function CloseAlertModal({ alert, onClose }) {
  const alertsCtx = useAlerts();
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!notes.trim()) {
      setError('Write what was done before closing.');
      return;
    }
    setSaving(true);
    try {
      alertsCtx?.replace(await closeAlert(alert.id, notes));
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Close alert #${alert.id}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="close-alert" className="btn btn--primary" disabled={saving}>
            {saving ? 'Closing…' : 'Close alert'}
          </button>
        </>
      }
    >
      <form id="close-alert" className="stack" style={{ gap: 14 }} onSubmit={submit}>
        <p style={{ margin: 0 }}><strong>{ALERT_TYPES[alert.type]}</strong> · {alert.location}</p>
        <label className="field">What was done
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} autoFocus
            placeholder="e.g. Nurse arrived in 3 minutes, resident taken to the infirmary, parents informed" />
        </label>
        {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
      </form>
    </Modal>
  );
}
