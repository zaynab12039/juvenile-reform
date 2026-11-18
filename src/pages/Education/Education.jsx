import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { activities as initialActivities, classes, results as initialResults, students } from './mockData.js';

const nameOf = (id) => students.find((s) => s.id === id)?.name ?? '—';

function ClassAttendance() {
  const [present, setPresent] = useState(() => Object.fromEntries(students.map((s) => [s.id, s.id !== 47])));
  const [saved, setSaved] = useState(false);
  const count = Object.values(present).filter(Boolean).length;

  return (
    <section className="card" style={{ flex: '1 1 340px' }}>
      <div className="card__head">
        <h2>Today's attendance</h2>
        <StatusPill tone="neutral">{count} / {students.length} present</StatusPill>
      </div>
      {students.map((s) => (
        <label key={s.id} className="list-item" style={{ cursor: 'pointer' }}>
          <span className="stack">
            <strong style={{ fontSize: 14 }}>{s.name}</strong>
            <span className="mono muted" style={{ fontSize: 12 }}>{s.file}</span>
          </span>
          <input
            type="checkbox"
            checked={present[s.id]}
            onChange={() => { setPresent((p) => ({ ...p, [s.id]: !p[s.id] })); setSaved(false); }}
            style={{ width: 20, height: 20, accentColor: 'var(--accent)' }}
          />
        </label>
      ))}
      {saved && <p className="toast" style={{ margin: 0 }}>Attendance saved.</p>}
      {/* TODO: api(`/classes/${classId}/sessions/today/attendance`, { method: 'PUT', body: present }) */}
      <button type="button" className="btn btn--primary" onClick={() => setSaved(true)}>Save attendance</button>
    </section>
  );
}

function ResultForm({ onAdd }) {
  const [residentId, setResidentId] = useState(students[0].id);
  const [assessment, setAssessment] = useState('');
  const [score, setScore] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const n = Number(score);
    if (!assessment.trim()) return setError('Name the assessment.');
    if (score === '' || Number.isNaN(n) || n < 0 || n > 20) return setError('Score must be between 0 and 20.');
    // TODO: api(`/classes/${classId}/results`, { method: 'POST', body: {...} })
    onAdd({ residentId: Number(residentId), assessment: assessment.trim(), score: n, max: 20, comment: comment.trim(), date: 'Today' });
    setScore(''); setComment(''); setError('');
  };

  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={submit} noValidate>
      <div className="two-cols">
        <label className="field">Resident
          <select value={residentId} onChange={(e) => setResidentId(e.target.value)}>
            {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field">Assessment
          <input value={assessment} onChange={(e) => { setAssessment(e.target.value); setError(''); }} placeholder="e.g. Reading test 3" />
        </label>
        <label className="field">Score / 20
          <input type="number" min="0" max="20" value={score} onChange={(e) => { setScore(e.target.value); setError(''); }} />
        </label>
        <label className="field">Comment
          <input value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
      </div>
      {error && <span className="field__error">{error}</span>}
      <div><button type="submit" className="btn btn--primary">Add result</button></div>
    </form>
  );
}

export default function Education() {
  const { user } = useAuth();
  const [classId, setClassId] = useState(classes[0].id);
  const [results, setResults] = useState(initialResults);
  const [activities, setActivities] = useState(initialActivities);
  const [activity, setActivity] = useState({ title: '', note: '' });
  const current = classes.find((c) => c.id === classId);

  const addActivity = (e) => {
    e.preventDefault();
    if (!activity.title.trim()) return;
    setActivities((a) => [{ id: Date.now(), date: 'Today', title: activity.title.trim(), note: activity.note.trim() }, ...a]);
    setActivity({ title: '', note: '' });
  };

  return (
    <>
      <PageHeader title="Education" subtitle={`Classes, attendance and results · ${user.name}`} />
      <div className="content">
        <section aria-label="Classes" className="grid-auto" style={{ '--min': '220px' }}>
          {classes.map((c) => (
            <button
              key={c.id}
              type="button"
              className="card"
              aria-pressed={c.id === classId}
              onClick={() => setClassId(c.id)}
              style={{
                textAlign: 'left', cursor: 'pointer', gap: 6,
                background: c.id === classId ? 'var(--accent-select)' : undefined,
                borderColor: c.id === classId ? 'var(--accent-border)' : undefined,
              }}
            >
              <strong style={{ fontSize: 16 }}>{c.name}</strong>
              <span className="small muted">{c.level} · {c.schedule}</span>
              <span className="small muted">Teacher · {c.teacher}</span>
              <strong className="small">{c.students} students</strong>
            </button>
          ))}
        </section>

        <div className="row">
          <ClassAttendance key={classId} />

          <section className="card" style={{ flex: '2 1 480px' }}>
            <div className="card__head">
              <h2>{current.name} · results</h2>
              <span className="small muted">Scores out of 20</span>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 520 }}>
                <thead>
                  <tr><th scope="col">Date</th><th scope="col">Resident</th><th scope="col">Assessment</th><th scope="col">Score</th><th scope="col">Comment</th></tr>
                </thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.id}>
                      <td className="mono muted">{r.date}</td>
                      <td>{nameOf(r.residentId)}</td>
                      <td>{r.assessment}</td>
                      <td><StatusPill tone={r.score >= 10 ? 'success' : 'warning'}>{r.score} / {r.max}</StatusPill></td>
                      <td className="muted">{r.comment}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 style={{ fontSize: 15, marginTop: 8 }}>Record a result</h3>
            <ResultForm onAdd={(r) => setResults((rs) => [{ id: Date.now(), ...r }, ...rs])} />
          </section>
        </div>

        <section className="card">
          <div className="card__head"><h2>Educational activities</h2></div>
          <form className="row" style={{ gap: 12, alignItems: 'flex-end' }} onSubmit={addActivity}>
            <label className="field" style={{ flex: '1 1 220px' }}>Activity
              <input value={activity.title} onChange={(e) => setActivity((a) => ({ ...a, title: e.target.value }))} placeholder="What was done" />
            </label>
            <label className="field" style={{ flex: '2 1 300px' }}>Note
              <input value={activity.note} onChange={(e) => setActivity((a) => ({ ...a, note: e.target.value }))} />
            </label>
            <button type="submit" className="btn btn--primary">Add</button>
          </form>
          {activities.map((a) => (
            <div key={a.id} className="list-item">
              <div className="stack">
                <strong style={{ fontSize: 14 }}>{a.title}</strong>
                <span className="small muted">{a.note}</span>
              </div>
              <span className="mono muted">{a.date}</span>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
