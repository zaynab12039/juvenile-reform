import { useEffect, useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { api } from '../../api/client.js';

// Create or edit a workshop. The trainer is chosen among active trainer accounts.
export default function WorkshopForm({ initial, readers, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    schedule: initial?.schedule ?? '',
    trainer_id: initial?.trainerId ? String(initial.trainerId) : '',
    room: initial?.room ?? '',
    reader_code: initial?.reader ?? '',
  });
  const [trainers, setTrainers] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/workshops/trainers').then((d) => setTrainers(d.trainers)).catch((err) => setError(err.message));
  }, []);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async () => {
    if (Object.values(form).some((v) => !String(v).trim())) return setError('Fill in every field.');
    setBusy(true);
    setError('');
    try {
      const body = { ...form, trainer_id: Number(form.trainer_id) };
      const data = await api(initial ? `/workshops/${initial.id}` : '/workshops', { method: initial ? 'PUT' : 'POST', body });
      onSaved(data.workshop);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={initial ? `Edit ${initial.name}` : 'New workshop'}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      )}
    >
      <label className="field">Workshop name<input value={form.name} onChange={set('name')} maxLength={150} placeholder="e.g. Carpentry" /></label>
      <label className="field">
        Schedule
        <input value={form.schedule} onChange={set('schedule')} maxLength={200} placeholder="Mon, Wed · 09:00 – 11:00" />
        <span className="small muted">Session start and end times are read from the hours written here.</span>
      </label>
      <div className="two-cols">
        <label className="field">
          Trainer
          <select value={form.trainer_id} onChange={set('trainer_id')}>
            <option value="">{trainers.length ? 'Choose a trainer' : 'No trainer account'}</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="field">Room<input value={form.room} onChange={set('room')} maxLength={50} placeholder="e.g. B1" /></label>
      </div>
      <label className="field">
        RFID reader
        <select value={form.reader_code} onChange={set('reader_code')}>
          <option value="">Choose a reader</option>
          {readers.map((r) => (
            <option key={r.id} value={r.reader_code}>{r.reader_code} · {r.device_name} ({r.status})</option>
          ))}
        </select>
      </label>
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </Modal>
  );
}
