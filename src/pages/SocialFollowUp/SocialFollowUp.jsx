import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { cases, NOTE_TYPES, notes as initialNotes } from './mockData.js';

export default function SocialFollowUp() {
  const { user } = useAuth();
  // A social worker only sees assigned cases; a supervisor sees all.
  const visible = user.role === ROLES.SOCIAL_WORKER ? cases.filter((c) => c.socialWorker === user.name) : cases;
  const [selectedId, setSelectedId] = useState(visible[0]?.id);
  const [notes, setNotes] = useState(initialNotes);
  const [form, setForm] = useState({ type: NOTE_TYPES[0], text: '' });
  const [error, setError] = useState('');
  const selected = visible.find((c) => c.id === selectedId);

  const addNote = (e) => {
    e.preventDefault();
    if (form.text.trim().length < 5) return setError('Write the note before saving.');
    // TODO: api(`/social/cases/${selectedId}/notes`, { method: 'POST', body: form })
    setNotes((n) => ({
      ...n,
      [selectedId]: [{ id: Date.now(), date: 'Today', type: form.type, author: user.name, text: form.text.trim() }, ...(n[selectedId] ?? [])],
    }));
    setForm((f) => ({ ...f, text: '' }));
    setError('');
  };

  return (
    <>
      <PageHeader title="Social follow-up" subtitle={user.role === ROLES.SOCIAL_WORKER ? 'Your assigned cases only' : 'All cases'} />
      <div className="content">
        {visible.length === 0 ? (
          <div className="card"><p className="empty">No case is assigned to you yet.</p></div>
        ) : (
          <div className="row">
            <section className="card" style={{ flex: '1 1 300px' }}>
              <h2 style={{ fontSize: 17 }}>Cases ({visible.length})</h2>
              {visible.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  aria-pressed={c.id === selectedId}
                  className="list-item"
                  style={{
                    width: '100%', textAlign: 'left', cursor: 'pointer', border: 0,
                    background: c.id === selectedId ? 'var(--accent-select)' : 'transparent', borderRadius: 8, padding: '12px 10px',
                  }}
                >
                  <span className="stack">
                    <strong style={{ fontSize: 14 }}>{c.name}</strong>
                    <span className="mono muted" style={{ fontSize: 12 }}>{c.file}</span>
                  </span>
                  <span className="small muted">Next · {c.nextMeeting}</span>
                </button>
              ))}
            </section>

            {selected && (
              <section className="card" style={{ flex: '2 1 480px' }}>
                <div className="card__head">
                  <div className="stack">
                    <h2>{selected.name}</h2>
                    <span className="small muted">Social worker · {selected.socialWorker}</span>
                  </div>
                  <Link to="/reports" className="btn">Prepare report</Link>
                </div>
                <div className="two-cols">
                  <div className="stack"><span className="small muted">Next meeting</span><strong>{selected.nextMeeting}</strong></div>
                  <div className="stack"><span className="small muted">Family contact</span><strong>{selected.familyContact}</strong></div>
                  <div className="stack"><span className="small muted">Reintegration goal</span><strong>{selected.goal}</strong></div>
                </div>

                <form className="stack" style={{ gap: 10, paddingTop: 12, borderTop: '1px solid var(--line-soft)' }} onSubmit={addNote} noValidate>
                  <h3 style={{ fontSize: 15 }}>New follow-up note</h3>
                  <label className="field">Type
                    <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
                      {NOTE_TYPES.map((t) => <option key={t}>{t}</option>)}
                    </select>
                  </label>
                  <label className="field">Note
                    <textarea rows={3} value={form.text} onChange={(e) => { setForm((f) => ({ ...f, text: e.target.value })); setError(''); }} />
                    {error && <span className="field__error">{error}</span>}
                  </label>
                  <div><button type="submit" className="btn btn--primary">Save note</button></div>
                </form>

                <h3 style={{ fontSize: 15 }}>History</h3>
                {(notes[selected.id] ?? []).length === 0 && <p className="small muted" style={{ margin: 0 }}>No notes yet.</p>}
                {(notes[selected.id] ?? []).map((n) => (
                  <div key={n.id} className="stack" style={{ gap: 4, padding: 12, background: 'var(--surface-soft)', borderRadius: 8 }}>
                    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <StatusPill tone="neutral">{n.type}</StatusPill>
                      <span className="muted" style={{ fontSize: 12 }}>{n.author} · {n.date}</span>
                    </span>
                    <span style={{ fontSize: 14 }}>{n.text}</span>
                  </div>
                ))}
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}
