import { useState } from 'react';

const TYPES = ['General check-up', 'Follow-up', 'Injury', 'Dental', 'Vaccination'];

export default function ConsultationForm({ onSave }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [type, setType] = useState(TYPES[0]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!notes.trim()) {
      setError('Write the consultation notes before saving.');
      return;
    }
    // TODO: api(`/residents/${id}/medical/consultations`, { method: 'POST', body: { date, type, notes } })
    onSave({ date, type, notes: notes.trim() });
    setNotes('');
  };

  return (
    <form className="card consultation-form" onSubmit={handleSubmit} noValidate>
      <h2 style={{ fontSize: 17 }}>Add a consultation</h2>
      <div className="two-cols">
        <label className="field">Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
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
      <button type="submit" className="btn btn--primary">Save consultation</button>
    </form>
  );
}
