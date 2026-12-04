import { useState } from 'react';
import { api } from '../../api/client.js';

const RELATIONSHIPS = {
  MOTHER: 'Mother',
  FATHER: 'Father',
  LEGAL_GUARDIAN: 'Legal guardian',
  GRANDPARENT: 'Grandparent',
  SIBLING: 'Adult brother or sister',
  OTHER: 'Other',
};

// FR-18 / US-17: a guardian asks for access. The account stays closed until the supervisor
// has checked the documents at the center.
export default function FamilyRequestForm({ onBack }) {
  const [form, setForm] = useState({
    name: '', email: '', phone: '', relationship: 'MOTHER', fileNumber: '', birthDate: '', password: '', confirm: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setError(''); };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.fileNumber.trim() || !form.birthDate) {
      setError('Fill in your name, email, the file number and the birth date.');
      return;
    }
    if (form.password.length < 10) {
      setError('Choose a password of at least 10 characters.');
      return;
    }
    if (form.password !== form.confirm) {
      setError('The two passwords are different.');
      return;
    }
    setBusy(true);
    try {
      const { confirm, ...body } = form;
      const data = await api('/family/requests', { method: 'POST', body, retry: false });
      setDone(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <>
        <div className="stack" style={{ gap: 6 }}>
          <h2>Request sent</h2>
          <span className="small muted">{done}</span>
        </div>
        <p className="notice notice--warning" style={{ margin: 0 }}>
          Bring your national ID card and a document proving you are the child's guardian to the center.
          You can sign in once they are checked.
        </p>
        <button type="button" className="btn btn--primary" onClick={onBack}>Back to sign in</button>
      </>
    );
  }

  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h2>Request family access</h2>
        <span className="small muted">Ask the center for the file number. Your access opens after they check your documents.</span>
      </div>
      <form onSubmit={submit} noValidate>
        <label className="field">Your full name
          <input value={form.name} onChange={set('name')} autoComplete="name" maxLength={150} autoFocus />
        </label>
        <div className="two-cols">
          <label className="field">Email
            <input type="email" value={form.email} onChange={set('email')} autoComplete="email" maxLength={255} />
          </label>
          <label className="field">Phone (for SMS)
            <input type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" placeholder="e.g. +216 20 123 456" maxLength={30} />
          </label>
        </div>
        <label className="field">You are the child's
          <select value={form.relationship} onChange={set('relationship')}>
            {Object.entries(RELATIONSHIPS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <div className="two-cols">
          <label className="field">Child's file number
            <input value={form.fileNumber} onChange={set('fileNumber')} placeholder="e.g. R-2026-014" maxLength={50} />
          </label>
          <label className="field">Child's birth date
            <input type="date" value={form.birthDate} onChange={set('birthDate')} />
          </label>
        </div>
        <div className="two-cols">
          <label className="field">Password
            <input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />
          </label>
          <label className="field">Repeat password
            <input type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
          </label>
        </div>
        <span className="small muted">At least 10 characters.</span>
        {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
        <button type="button" className="btn" onClick={onBack}>Back to sign in</button>
      </form>
    </>
  );
}
