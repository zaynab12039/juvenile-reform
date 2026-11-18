
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../../components/PageHeader.jsx';
import { api } from '../../api/client.js';

const EMPTY = {
  firstName: '',
  lastName: '',
  birthDate: '',
  admissionDate: '',
  department: 'Education',
  educator: '',
  socialWorker: '',
  workshopIds: [],
  guardianName: '',
  guardianPhone: '',
  notes: '',
  status: 'Active',
};

const REQUIRED = [
  'firstName',
  'lastName',
  'birthDate',
  'admissionDate',
  'department',
];

export default function ResidentForm() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [form, setForm] = useState(EMPTY);
  const [workshops, setWorkshops] = useState([]);
  const [existing, setExisting] = useState(null);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(Boolean(id));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Load available workshops from the database.
  useEffect(() => {
    let cancelled = false;

    async function loadWorkshops() {
      try {
        const result = await api('/workshops');

        if (!cancelled) {
          setWorkshops(result);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Could not load workshops.');
        }
      }
    }

    loadWorkshops();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load resident information when editing.
  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadResident() {
      try {
        setLoading(true);
        setError('');

        const result = await api(`/residents/${id}`);
        const resident = result.data;

        if (cancelled) return;

        const [firstName, ...rest] = (resident.name || '').split(' ');

        setExisting(resident);

        setForm({
          ...EMPTY,
          firstName,
          lastName: rest.join(' '),
          birthDate: resident.birth_date
            ? String(resident.birth_date).slice(0, 10)
            : '',
          admissionDate: resident.admitted_at
            ? String(resident.admitted_at).slice(0, 10)
            : '',
          department: resident.department || 'Education',
          educator: resident.educator || '',
          socialWorker: resident.social_worker || '',
          workshopIds: (resident.workshop_ids || []).map(Number),
          status: resident.status || 'Active',
        });
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Could not load this resident.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadResident();

    return () => {
      cancelled = true;
    };
  }, [id]);

  const set = (key) => (e) => {
    setForm((current) => ({
      ...current,
      [key]: e.target.value,
    }));

    setErrors((current) => ({
      ...current,
      [key]: undefined,
    }));

    setError('');
  };

  // Add or remove a workshop from the selected list.
  const toggleWorkshop = (workshopId) => {
    setForm((current) => {
      const selected = current.workshopIds.includes(workshopId);

      return {
        ...current,
        workshopIds: selected
          ? current.workshopIds.filter((id) => id !== workshopId)
          : [...current.workshopIds, workshopId],
      };
    });

    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();

    const next = {};

    REQUIRED.forEach((key) => {
      if (!String(form[key]).trim()) {
        next[key] = 'Required';
      }
    });

    if (
      form.birthDate &&
      form.admissionDate &&
      form.birthDate > form.admissionDate
    ) {
      next.admissionDate =
        'Admission must be after the date of birth';
    }

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    const payload = {
      name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
      department: form.department,
      birth_date: form.birthDate || null,
      admitted_at: form.admissionDate || null,
      educator: form.educator || null,
      social_worker: form.socialWorker || null,
      workshop_ids: form.workshopIds,
      status: form.status,
    };

    try {
      setSubmitting(true);
      setError('');

      if (id) {
        await api(`/residents/${id}`, {
          method: 'PUT',
          body: payload,
        });
      } else {
        await api('/residents', {
          method: 'POST',
          body: payload,
        });
      }

      navigate('/residents');
    } catch (err) {
      let message = err.message || 'Could not save the resident.';

      try {
        const parsed = JSON.parse(message);
        message = parsed.message || message;
      } catch {
        // Keep the original error message.
      }

      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const err = (key) =>
    errors[key] && (
      <span className="field__error">{errors[key]}</span>
    );

  if (loading) {
    return (
      <>
        <PageHeader
          title="Edit resident record"
          subtitle="Residents › Loading"
        />
        <div className="content">
          <p>Loading resident information...</p>
        </div>
      </>
    );
  }

  if (id && error && !existing) {
    return (
      <>
        <PageHeader
          title="Resident not found"
          subtitle="Residents › Edit"
        />
        <div className="content">
          <p className="field__error">{error}</p>
          <Link to="/residents" className="btn">
            Back to residents
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={
          id
            ? `Edit ${existing?.name || 'resident'}`
            : 'New resident record'
        }
        subtitle={
          id
            ? `Residents › ${existing?.file_number || 'Edit'}`
            : 'Residents › New'
        }
      />

      <div className="content">
        <form
          className="card"
          onSubmit={submit}
          noValidate
          style={{ maxWidth: 900, gap: 20 }}
        >
          <section className="stack" style={{ gap: 12 }}>
            <h2 style={{ fontSize: 17 }}>Identity</h2>

            <div className="two-cols">
              <label className="field">
                First name *
                <input
                  value={form.firstName}
                  onChange={set('firstName')}
                  aria-invalid={!!errors.firstName}
                />
                {err('firstName')}
              </label>

              <label className="field">
                Last name *
                <input
                  value={form.lastName}
                  onChange={set('lastName')}
                  aria-invalid={!!errors.lastName}
                />
                {err('lastName')}
              </label>

              <label className="field">
                Date of birth *
                <input
                  type="date"
                  value={form.birthDate}
                  onChange={set('birthDate')}
                  aria-invalid={!!errors.birthDate}
                />
                {err('birthDate')}
              </label>

              <label className="field">
                Admission date *
                <input
                  type="date"
                  value={form.admissionDate}
                  onChange={set('admissionDate')}
                  aria-invalid={!!errors.admissionDate}
                />
                {err('admissionDate')}
              </label>
            </div>

            <p className="small muted">
              The resident's file number is generated automatically
              when the record is created.
            </p>
          </section>

          <section className="stack" style={{ gap: 12 }}>
            <h2 style={{ fontSize: 17 }}>Assignment</h2>

            <div className="two-cols">
              <label className="field">
                Department *
                <select
                  value={form.department}
                  onChange={set('department')}
                >
                  <option>Education</option>
                  <option>Workshops</option>
                </select>
              </label>

              <label className="field">
                Status
                <select
                  value={form.status}
                  onChange={set('status')}
                >
                  <option>Active</option>
                  <option>Released</option>
                </select>
              </label>

              <label className="field">
                Assigned educator
                <select
                  value={form.educator}
                  onChange={set('educator')}
                >
                  <option value="">— Not assigned —</option>
                  <option>K. Haddad</option>
                  <option>S. Trabelsi</option>
                </select>
              </label>

              <label className="field">
                Social worker
                <select
                  value={form.socialWorker}
                  onChange={set('socialWorker')}
                >
                  <option value="">— Not assigned —</option>
                  <option>I. Gharbi</option>
                  <option>M. Jlassi</option>
                </select>
              </label>
            </div>

            <div className="stack" style={{ gap: 10 }}>
              <h3 style={{ fontSize: 15 }}>Assigned workshops</h3>

              <p className="small muted">
                Select one or more workshops for this resident.
              </p>

              {workshops.length === 0 ? (
                <p className="small muted">
                  No workshops available.
                </p>
              ) : (
                <div className="stack" style={{ gap: 10 }}>
                  {workshops.map((workshop) => (
                    <label
                      key={workshop.id}
                      className="field"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={form.workshopIds.includes(workshop.id)}
                        onChange={() => toggleWorkshop(workshop.id)}
                      />

                      <span>
                        <strong>{workshop.name}</strong>
                        <span className="small muted">
                          {' '}· {workshop.schedule} · {workshop.trainer}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}

              <p className="small muted">
                {form.workshopIds.length} workshop(s) selected.
              </p>
            </div>
          </section>

          <section className="stack" style={{ gap: 12 }}>
            <h2 style={{ fontSize: 17 }}>Legal guardian</h2>

            <div className="two-cols">
              <label className="field">
                Guardian name
                <input
                  value={form.guardianName}
                  onChange={set('guardianName')}
                />
              </label>

              <label className="field">
                Guardian phone
                <input
                  type="tel"
                  value={form.guardianPhone}
                  onChange={set('guardianPhone')}
                />
              </label>
            </div>

            <label className="field">
              Administrative notes
              <textarea
                rows={3}
                value={form.notes}
                onChange={set('notes')}
                placeholder="No medical or judicial details here"
              />
            </label>

            <p className="small muted">
              Guardian details and administrative notes are currently
              not saved in the database. We will connect them after
              adding their database columns.
            </p>
          </section>

          <p className="small muted" style={{ margin: 0 }}>
            Medical information is entered by medical staff in the
            Medical section only. Use synthetic data for the demo.
          </p>

          {error && (
            <p className="field__error" role="alert">
              {error}
            </p>
          )}

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              justifyContent: 'flex-end',
            }}
          >
            <Link to="/residents" className="btn">
              Cancel
            </Link>

            <button
              type="submit"
              className="btn btn--primary"
              disabled={submitting}
            >
              {submitting
                ? 'Saving...'
                : id
                  ? 'Save changes'
                  : 'Create record'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
