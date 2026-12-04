import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import Modal from '../../components/Modal.jsx';
import { api } from '../../api/client.js';

// FR-12 / US-11: classes, attendance, grades out of 20 and literacy level.
// API: workshops-backend/routes/education.js

const LITERACY = {
  NON_READER: { label: 'Not reading yet', tone: 'danger' },
  BEGINNER: { label: 'Beginner reader', tone: 'warning' },
  BASIC: { label: 'Basic reader', tone: 'neutral' },
  INDEPENDENT: { label: 'Independent reader', tone: 'success' },
};

const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const pad = (n) => String(n).padStart(2, '0');
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const isoDaysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

function ClassModal({ initial, teachers, residents, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: initial?.name ?? '',
    level: initial?.level ?? '',
    schedule: initial?.schedule ?? '',
    teacherId: initial?.teacherId ?? '',
    residentIds: initial?.residentIds ?? [],
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };
  const toggle = (id) => setForm((f) => ({
    ...f,
    residentIds: f.residentIds.includes(id) ? f.residentIds.filter((x) => x !== id) : [...f.residentIds, id],
  }));

  const save = async () => {
    if (!form.name.trim()) return setError('Enter the class name.');
    setBusy(true);
    try {
      await api(initial ? `/education/classes/${initial.id}` : '/education/classes', {
        method: initial ? 'PUT' : 'POST',
        body: { ...form, teacherId: form.teacherId ? Number(form.teacherId) : null },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={initial ? `Edit ${initial.name}` : 'Add a class'}
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}
    >
      <label className="field">Class name<input value={form.name} onChange={set('name')} maxLength={100} /></label>
      <div className="two-cols">
        <label className="field">Level<input value={form.level} onChange={set('level')} maxLength={50} placeholder="e.g. Level 1" /></label>
        <label className="field">Teacher
          <select value={form.teacherId} onChange={set('teacherId')}>
            <option value="">— None —</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      <label className="field">Schedule<input value={form.schedule} onChange={set('schedule')} maxLength={100} placeholder="e.g. Mon, Wed · 10:30 – 12:00" /></label>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <legend className="small muted" style={{ marginBottom: 6 }}>Students ({form.residentIds.length})</legend>
        {residents.map((r) => (
          <label key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, minHeight: 30, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.residentIds.includes(r.id)} onChange={() => toggle(r.id)} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
            {r.name} <span className="mono muted small">{r.file_number}</span>
          </label>
        ))}
      </fieldset>
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </Modal>
  );
}

function Attendance({ classId, canRecord }) {
  const [date, setDate] = useState(isoToday);
  const [data, setData] = useState(null);
  const [present, setPresent] = useState({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMessage('');
    setError('');
    api(`/education/classes/${classId}?date=${date}`).then((d) => {
      setData(d);
      // Not marked yet: everybody present by default, the teacher unticks the absent ones.
      setPresent(Object.fromEntries(d.students.map((s) => [s.id, s.present ?? true])));
    }).catch((err) => setError(err.message));
  }, [classId, date]);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api(`/education/classes/${classId}/attendance`, { method: 'PUT', body: { date, present } });
      setMessage(`Attendance saved · ${r.present} / ${r.total} present.`);
      setData((d) => ({ ...d, attendanceSaved: true }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const count = Object.values(present).filter(Boolean).length;

  return (
    <section className="card" style={{ flex: '1 1 320px' }}>
      <div className="card__head">
        <h2>Attendance</h2>
        {data && <StatusPill tone={data.attendanceSaved ? 'success' : 'neutral'}>{data.attendanceSaved ? 'Saved' : 'Not saved'} · {count} / {data.students.length}</StatusPill>}
      </div>
      <label className="field">Day
        <input type="date" value={date} min={isoDaysAgo(7)} max={isoToday()} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </label>
      {data?.students.length === 0 && <p className="empty">No student in this class.</p>}
      {data?.students.map((s) => (
        <label key={s.id} className="list-item" style={{ cursor: canRecord ? 'pointer' : 'default' }}>
          <span className="stack">
            <strong style={{ fontSize: 14 }}>{s.name}</strong>
            <span className="mono muted" style={{ fontSize: 12 }}>{s.fileNumber}</span>
          </span>
          <input
            type="checkbox"
            checked={!!present[s.id]}
            disabled={!canRecord}
            aria-label={`${s.name} present`}
            onChange={() => { setPresent((p) => ({ ...p, [s.id]: !p[s.id] })); setMessage(''); }}
            style={{ width: 20, height: 20, accentColor: 'var(--accent)' }}
          />
        </label>
      ))}
      {message && <p className="toast" style={{ margin: 0 }}>{message}</p>}
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
      {canRecord && data?.students.length > 0 && (
        <button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save attendance'}</button>
      )}
    </section>
  );
}

function ResultForm({ classId, students, onAdded }) {
  const [form, setForm] = useState({ residentId: '', assessment: '', score: '', comment: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };

  const submit = async (e) => {
    e.preventDefault();
    const n = Number(form.score);
    if (!form.residentId) return setError('Choose the resident.');
    if (!form.assessment.trim()) return setError('Name the assessment.');
    if (form.score === '' || Number.isNaN(n) || n < 0 || n > 20) return setError('The score must be between 0 and 20.');
    setBusy(true);
    try {
      await api(`/education/classes/${classId}/results`, { method: 'POST', body: { ...form, residentId: Number(form.residentId), score: n } });
      setForm((f) => ({ ...f, residentId: '', score: '', comment: '' }));
      onAdded();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={submit} noValidate>
      <div className="two-cols">
        <label className="field">Resident
          <select value={form.residentId} onChange={set('residentId')}>
            <option value="">Choose</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field">Assessment
          <input value={form.assessment} onChange={set('assessment')} maxLength={120} placeholder="e.g. Reading test 3" />
        </label>
        <label className="field">Score / 20
          <input type="number" min="0" max="20" step="0.5" value={form.score} onChange={set('score')} />
        </label>
        <label className="field">Comment
          <input value={form.comment} onChange={set('comment')} maxLength={500} />
        </label>
      </div>
      {error && <span className="field__error" role="alert">{error}</span>}
      <div><button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Add result'}</button></div>
    </form>
  );
}

function ClassDetail({ classId }) {
  const [data, setData] = useState(null);
  const [activity, setActivity] = useState({ title: '', note: '' });
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api(`/education/classes/${classId}`).then(setData).catch((err) => setError(err.message));
  }, [classId]);
  useEffect(() => { load(); }, [load]);

  const setLiteracy = async (residentId, level) => {
    setError('');
    try {
      await api(`/education/residents/${residentId}/literacy`, { method: 'POST', body: { level, classId } });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const addActivity = async (e) => {
    e.preventDefault();
    if (!activity.title.trim()) return setError('Describe the activity.');
    setError('');
    try {
      await api(`/education/classes/${classId}/activities`, { method: 'POST', body: activity });
      setActivity({ title: '', note: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!data) return error ? <p className="notice notice--danger" role="alert">{error}</p> : <p className="muted">Loading…</p>;
  const { canRecord } = data;

  return (
    <>
      {error && <p className="notice notice--danger" role="alert">{error}</p>}
      {!canRecord && <p className="notice">You can read this class. Only its teacher, the supervisor and the administrator record for it.</p>}
      <div className="row">
        <Attendance classId={classId} canRecord={canRecord} />

        <section className="card" style={{ flex: '2 1 480px' }}>
          <div className="card__head">
            <h2>{data.class.name} · results</h2>
            <span className="small muted">Scores out of 20</span>
          </div>
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 520 }}>
              <thead>
                <tr><th scope="col">Date</th><th scope="col">Resident</th><th scope="col">Assessment</th><th scope="col">Score</th><th scope="col">Comment</th></tr>
              </thead>
              <tbody>
                {data.results.map((r) => (
                  <tr key={r.id}>
                    <td className="mono muted" style={{ whiteSpace: 'nowrap' }}>{fmtDay(r.date)}</td>
                    <td>{r.residentName}</td>
                    <td>{r.assessment}</td>
                    <td><StatusPill tone={r.score >= 10 ? 'success' : 'warning'}>{r.score} / 20</StatusPill></td>
                    <td className="muted">{r.comment}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.results.length === 0 && <p className="empty">No result recorded yet.</p>}
          </div>
          {canRecord && data.students.length > 0 && (
            <>
              <h3 style={{ fontSize: 15, marginTop: 8 }}>Record a result</h3>
              <ResultForm classId={classId} students={data.students} onAdded={load} />
            </>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card__head">
          <h2>Literacy level</h2>
          <span className="small muted">Latest assessment per student</span>
        </div>
        <div className="table-wrap">
          <table className="table" style={{ minWidth: 480 }}>
            <thead><tr><th scope="col">Resident</th><th scope="col">Current level</th><th scope="col">Assessed</th>{canRecord && <th scope="col">Update</th>}</tr></thead>
            <tbody>
              {data.students.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}<div className="mono muted small">{s.fileNumber}</div></td>
                  <td>{s.literacy ? <StatusPill tone={LITERACY[s.literacy].tone}>{LITERACY[s.literacy].label}</StatusPill> : <span className="muted">Not assessed</span>}</td>
                  <td className="mono muted">{s.literacyDate ? fmtDay(s.literacyDate) : '—'}</td>
                  {canRecord && (
                    <td>
                      <select value="" aria-label={`New literacy level for ${s.name}`} onChange={(e) => e.target.value && setLiteracy(s.id, e.target.value)}>
                        <option value="">Set level…</option>
                        {Object.entries(LITERACY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                      </select>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card__head"><h2>Educational activities</h2></div>
        {canRecord && (
          <form className="row" style={{ gap: 12, alignItems: 'flex-end' }} onSubmit={addActivity}>
            <label className="field" style={{ flex: '1 1 220px' }}>Activity
              <input value={activity.title} onChange={(e) => setActivity((a) => ({ ...a, title: e.target.value }))} maxLength={150} placeholder="What was done" />
            </label>
            <label className="field" style={{ flex: '2 1 300px' }}>Note
              <input value={activity.note} onChange={(e) => setActivity((a) => ({ ...a, note: e.target.value }))} maxLength={1000} />
            </label>
            <button type="submit" className="btn btn--primary">Add</button>
          </form>
        )}
        {data.activities.length === 0 && <p className="empty">No activity recorded yet.</p>}
        {data.activities.map((a) => (
          <div key={a.id} className="list-item">
            <div className="stack">
              <strong style={{ fontSize: 14 }}>{a.title}</strong>
              {a.note && <span className="small muted">{a.note}</span>}
            </div>
            <span className="mono muted">{fmtDay(a.date)}</span>
          </div>
        ))}
      </section>
    </>
  );
}

export default function Education() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [classId, setClassId] = useState(null);
  const [residents, setResidents] = useState([]);
  const [editing, setEditing] = useState(null); // null | 'new' | class
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api('/education/classes');
      setData(d);
      setClassId((id) => (d.classes.some((c) => c.id === id) ? id : d.classes[0]?.id ?? null));
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (data?.canManage) api('/residents').then((d) => setResidents(d.data || [])).catch(() => setResidents([]));
  }, [data?.canManage]);

  const saved = () => {
    setEditing(null);
    load();
  };

  return (
    <>
      <PageHeader
        title="Education"
        subtitle={`Classes, attendance, results and literacy · ${user.name}`}
        actions={data?.canManage && <button type="button" className="btn btn--primary" onClick={() => setEditing('new')}>Add class</button>}
      />
      <div className="content">
        {error && <p className="notice notice--danger" role="alert">{error}</p>}
        {data && data.classes.length === 0 && <p className="empty">No class yet.</p>}
        <section aria-label="Classes" className="grid-auto" style={{ '--min': '220px' }}>
          {data?.classes.map((c) => (
            <div
              key={c.id}
              className="card"
              style={{
                gap: 6,
                background: c.id === classId ? 'var(--accent-select)' : undefined,
                borderColor: c.id === classId ? 'var(--accent-border)' : undefined,
              }}
            >
              <button type="button" onClick={() => setClassId(c.id)} aria-pressed={c.id === classId}
                style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <strong style={{ fontSize: 16 }}>{c.name}</strong>
                <span className="small muted">{[c.level, c.schedule].filter(Boolean).join(' · ') || '—'}</span>
                <span className="small muted">Teacher · {c.teacherName || '—'}{c.teacherId === user.id ? ' (you)' : ''}</span>
                <strong className="small">{c.studentCount} students</strong>
              </button>
              {data.canManage && (
                <button type="button" className="btn btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing(c)}>Edit class</button>
              )}
            </div>
          ))}
        </section>

        {classId && <ClassDetail key={classId} classId={classId} />}
      </div>
      {editing && (
        <ClassModal
          initial={editing === 'new' ? null : editing}
          teachers={data.teachers}
          residents={residents}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </>
  );
}
