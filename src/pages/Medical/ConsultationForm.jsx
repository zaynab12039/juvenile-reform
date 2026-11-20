import { useState } from 'react';

const TYPES = ['General check-up', 'Follow-up', 'Injury', 'Dental', 'Vaccination', 'Admission check-up'];
const localToday = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

// onSave({ date, type, notes }) must return a promise; it rejects with the server's message.
export default function ConsultationForm({ onSave }) {
  const [date, setDate] = useState(localToday());
  const [type, setType] = useState(TYPES[0]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!notes.trim()) {
      setError('Write the consultation notes before saving.');
      return;
    }
    setBusy(true);
    try {
      await onSave({ date, type, notes: notes.trim() });
      setNotes('');
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card consultation-form" onSubmit={handleSubmit} noValidate>
      <h2 style={{ fontSize: 17 }}>Add a consultation</h2>
      <div className="two-cols">
        <label className="field">Date
          <input type="date" value={date} max={localToday()} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">Type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
      </div>
      <label className="field">Notes
        <textarea
          rows={4}
          placeholder="Observations, treatment, next steps"
          value={notes}
          onChange={(e) => { setNotes(e.target.value); setError(''); }}
          aria-invalid={Boolean(error)}
        />
        {error && <span className="field__error">{error}</span>}
      </label>
      <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save consultation'}</button>
    </form>
  );
}
