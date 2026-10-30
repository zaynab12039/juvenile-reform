import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../../components/PageHeader.jsx';
import { residents } from '../Residents/mockData.js';

const EMPTY = {
  firstName: '', lastName: '', birthDate: '', admissionDate: '',
  department: 'Education', educator: '', socialWorker: '', workshop: '',
  guardianName: '', guardianPhone: '', notes: '', status: 'Active',
};

const REQUIRED = ['firstName', 'lastName', 'birthDate', 'admissionDate', 'department'];

// Create (/residents/new) and edit (/residents/:id/edit) a resident's administrative record.
export default function ResidentForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const existing = id ? residents.find((r) => String(r.id) === id) : null;

  const [form, setForm] = useState(() => {
    if (!existing) return EMPTY;
    const [firstName, ...rest] = existing.name.split(' ');
    return {
      ...EMPTY,
      firstName,
      lastName: rest.join(' '),
      department: existing.dept,
      educator: existing.educator,
      socialWorker: existing.socialWorker,
      workshop: existing.workshop,
      status: existing.status,
    };
  });
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
    setSaved(false);
  };

  const submit = (e) => {
    e.preventDefault();
    const next = {};
    REQUIRED.forEach((k) => { if (!String(form[k]).trim()) next[k] = 'Required'; });
    if (form.birthDate && form.admissionDate && form.birthDate > form.admissionDate) {
      next.admissionDate = 'Admission must be after the date of birth';
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    // TODO: api(existing ? `/residents/${id}` : '/residents', { method: existing ? 'PUT' : 'POST', body: form })
    setSaved(true);
  };

  const err = (k) => errors[k] && <span className="field__error">{errors[k]}</span>;

  return (
    <>
      <PageHeader
        title={existing ? `Edit ${existing.name}` : 'New resident record'}
        subtitle={existing ? `Residents › ${existing.file}` : 'Residents › New'}
      />
      <div className="content">
        <form className="card" onSubmit={submit} noValidate style={{ maxWidth: 900, gap: 20 }}>
          <section className="stack" style={{ gap: 12 }}>
            <h2 style={{ fontSize: 17 }}>Identity</h2>
            <div className="two-cols">
              <label className="field">First name *<input value={form.firstName} onChange={set('firstName')} aria-invalid={!!errors.firstName} />{err('firstName')}</label>
              <label className="field">Last name *<input value={form.lastName} onChange={set('lastName')} aria-invalid={!!errors.lastName} />{err('lastName')}</label>
              <label className="field">Date of birth *<input type="date" value={form.birthDate} onChange={set('birthDate')} aria-invalid={!!errors.birthDate} />{err('birthDate')}</label>
              <label className="field">Admission date *<input type="date" value={form.admissionDate} onChange={set('admissionDate')} aria-invalid={!!errors.admissionDate} />{err('admissionDate')}</label>
            </div>
          </section>

          <section className="stack" style={{ gap: 12 }}>
            <h2 style={{ fontSize: 17 }}>Assignment</h2>
            <div className="two-cols">
              <label className="field">Department *
                <select value={form.department} onChange={set('department')}>
                  <option>Education</option><option>Workshops</option>
                </select>
              </label>
              <label className="field">Status
                <select value={form.status} onChange={set('status')}>
                  <option>Active</option><option>Released</option>
                </select>
              </label>
              <label className="field">Assigned educator
                <select value={form.educator} onChange={set('educator')}>
                  <option value="">— Not assigned —</option><option>K. Haddad</option><option>S. Trabelsi</option>
                </select>
              </label>
              <label className="field">Social worker
                <select value={form.socialWorker} onChange={set('socialWorker')}>
                  <option value="">— Not assigned —</option><option>I. Gharbi</option><option>M. Jlassi</option>
                </select>
              </label>
              <label className="field">Main workshop
                <select value={form.workshop} onChange={set('workshop')}>
                  <option value="">— None —</option><option>Carpentry</option><option>Electrical basics</option><option>Cooking</option><option>IT basics</option>
                </select>
              </label>
            </div>
          </section>

          <section className="stack" style={{ gap: 12 }}>
            <h2 style={{ fontSize: 17 }}>Legal guardian</h2>
            <div className="two-cols">
              <label className="field">Guardian name<input value={form.guardianName} onChange={set('guardianName')} /></label>
              <label className="field">Guardian phone<input type="tel" value={form.guardianPhone} onChange={set('guardianPhone')} /></label>
            </div>
            <label className="field">Administrative notes
              <textarea rows={3} value={form.notes} onChange={set('notes')} placeholder="No medical or judicial details here" />
            </label>
          </section>

          <p className="small muted" style={{ margin: 0 }}>
            Medical information is entered by medical staff in the Medical section only. Use synthetic data for the demo.
          </p>

          {saved && <p className="toast" role="status" style={{ margin: 0 }}>Record saved. The change is written to the audit log.</p>}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
            <Link to="/residents" className="btn">Cancel</Link>
            <button type="submit" className="btn btn--primary">{existing ? 'Save changes' : 'Create record'}</button>
            {saved && <button type="button" className="btn btn--dark" onClick={() => navigate('/residents')}>Back to residents</button>}
          </div>
        </form>
      </div>
    </>
  );
}
