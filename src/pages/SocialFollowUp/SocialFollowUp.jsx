import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { api } from '../../api/client.js';

// Social follow-up: case, rehabilitation plan (3 to 5 goals reviewed monthly) and confidential notes.
// A social worker sees only their assigned cases (enforced by the API). Opening a case is logged.
// API: workshops-backend/routes/social.js

const NOTE_TYPES = {
  MEETING: 'Individual meeting',
  FAMILY: 'Family contact',
  COORDINATION: 'Coordination with staff',
  PLAN: 'Reintegration plan',
  WELLBEING: 'Wellbeing',
};
const GOAL_CATEGORIES = { EDUCATION: 'Education', BEHAVIOR: 'Behavior', SKILLS: 'Skills', FAMILY: 'Family', HEALTH: 'Health and wellbeing' };
const GOAL_STATUS = {
  IN_PROGRESS: { label: 'In progress', tone: 'neutral' },
  ACHIEVED: { label: 'Achieved', tone: 'success' },
  DROPPED: { label: 'Dropped', tone: 'warning' },
};

const fmtDay = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtTime = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function CaseInfo({ data, canAssign, socialWorkers, onSaved }) {
  const [form, setForm] = useState({ familyContact: data.familyContact ?? '', nextMeeting: data.nextMeeting ?? '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const d = await api(`/social/cases/${data.residentId}`, { method: 'PUT', body: form });
      onSaved(d.case);
      setMessage('Saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const assign = async (value) => {
    setError('');
    try {
      const d = await api(`/social/cases/${data.residentId}/assign`, { method: 'PUT', body: { socialWorkerId: value ? Number(value) : null } });
      onSaved(d.case, { reloadList: true });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="stack" style={{ gap: 10 }} onSubmit={save} noValidate>
      <div className="two-cols">
        <label className="field">Social worker
          {canAssign ? (
            <select value={data.socialWorkerId ?? ''} onChange={(e) => assign(e.target.value)}>
              <option value="">— Not assigned —</option>
              {socialWorkers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          ) : <input value={data.socialWorker ?? '—'} readOnly />}
        </label>
        <label className="field">Next meeting
          <input type="date" value={form.nextMeeting} onChange={(e) => { setForm((f) => ({ ...f, nextMeeting: e.target.value })); setMessage(''); }} />
        </label>
      </div>
      <label className="field">Family contact
        <input value={form.familyContact} maxLength={200} placeholder="e.g. Mother · weekly call"
          onChange={(e) => { setForm((f) => ({ ...f, familyContact: e.target.value })); setMessage(''); }} />
      </label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <button type="submit" className="btn">Save case details</button>
        {message && <span className="small muted">{message}</span>}
      </div>
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </form>
  );
}

function Plan({ data, onSaved }) {
  const [form, setForm] = useState({ category: 'EDUCATION', title: '', targetDate: '' });
  const [review, setReview] = useState({});
  const [error, setError] = useState('');
  const openGoals = data.goals.filter((g) => g.status === 'IN_PROGRESS').length;

  const add = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setError('Write the goal.');
    setError('');
    try {
      const d = await api(`/social/cases/${data.residentId}/goals`, { method: 'POST', body: form });
      setForm((f) => ({ ...f, title: '', targetDate: '' }));
      onSaved(d.case, { reloadList: true });
    } catch (err) {
      setError(err.message);
    }
  };

  const setStatus = async (goal, status) => {
    setError('');
    try {
      const d = await api(`/social/goals/${goal.id}`, { method: 'PATCH', body: { status, reviewNote: review[goal.id] || undefined } });
      setReview((r) => ({ ...r, [goal.id]: '' }));
      onSaved(d.case, { reloadList: true });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="card__head">
        <h3 style={{ fontSize: 15 }}>Rehabilitation plan</h3>
        <span className="small muted">{openGoals} open · 3 to 5 goals, reviewed monthly</span>
      </div>
      {data.goals.length === 0 && <p className="small muted" style={{ margin: 0 }}>No goal yet.</p>}
      {data.goals.map((g) => (
        <div key={g.id} className="stack" style={{ gap: 6, padding: 12, background: 'var(--surface-soft)', borderRadius: 8 }}>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <StatusPill tone={GOAL_STATUS[g.status].tone}>{GOAL_STATUS[g.status].label}</StatusPill>
            <span className="small muted">{GOAL_CATEGORIES[g.category]}{g.targetDate ? ` · by ${fmtDay(g.targetDate)}` : ''}</span>
          </span>
          <strong style={{ fontSize: 14 }}>{g.title}</strong>
          {g.lastReviewedAt && (
            <span className="small muted">Reviewed {fmtDay(g.lastReviewedAt)}{g.lastReviewNote ? ` · ${g.lastReviewNote}` : ''}</span>
          )}
          {g.status === 'IN_PROGRESS' && (
            <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
              <label className="field" style={{ flex: '1 1 220px' }}>Review note
                <input value={review[g.id] ?? ''} maxLength={500} onChange={(e) => setReview((r) => ({ ...r, [g.id]: e.target.value }))} />
              </label>
              <button type="button" className="btn btn--sm" onClick={() => setStatus(g, 'IN_PROGRESS')}>Reviewed</button>
              <button type="button" className="btn btn--sm" onClick={() => setStatus(g, 'ACHIEVED')}>Achieved</button>
              <button type="button" className="btn btn--sm" onClick={() => setStatus(g, 'DROPPED')}>Drop</button>
            </div>
          )}
        </div>
      ))}
      {openGoals < 5 && (
        <form className="row" style={{ gap: 8, alignItems: 'flex-end' }} onSubmit={add} noValidate>
          <label className="field" style={{ flex: '1 1 140px' }}>Area
            <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
              {Object.entries(GOAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field" style={{ flex: '3 1 240px' }}>New goal
            <input value={form.title} maxLength={200} placeholder="e.g. Read a short text alone" onChange={(e) => { setForm((f) => ({ ...f, title: e.target.value })); setError(''); }} />
          </label>
          <label className="field" style={{ flex: '1 1 140px' }}>Target date
            <input type="date" value={form.targetDate} onChange={(e) => setForm((f) => ({ ...f, targetDate: e.target.value }))} />
          </label>
          <button type="submit" className="btn btn--primary">Add goal</button>
        </form>
      )}
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </div>
  );
}

function Notes({ data, onSaved }) {
  const [form, setForm] = useState({ type: 'MEETING', body: '' });
  const [error, setError] = useState('');

  const add = async (e) => {
    e.preventDefault();
    if (form.body.trim().length < 5) return setError('Write the note before saving.');
    setError('');
    try {
      const d = await api(`/social/cases/${data.residentId}/notes`, { method: 'POST', body: form });
      setForm((f) => ({ ...f, body: '' }));
      onSaved(d.case, { reloadList: true });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <form className="stack" style={{ gap: 10 }} onSubmit={add} noValidate>
        <h3 style={{ fontSize: 15 }}>New follow-up note</h3>
        <label className="field">Type
          <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
            {Object.entries(NOTE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="field">Note
          <textarea rows={3} maxLength={4000} value={form.body} onChange={(e) => { setForm((f) => ({ ...f, body: e.target.value })); setError(''); }} />
        </label>
        {error && <span className="field__error" role="alert">{error}</span>}
        <div><button type="submit" className="btn btn--primary">Save note</button></div>
      </form>

      <h3 style={{ fontSize: 15 }}>History</h3>
      {data.notes.length === 0 && <p className="small muted" style={{ margin: 0 }}>No notes yet.</p>}
      {data.notes.map((n) => (
        <div key={n.id} className="stack" style={{ gap: 4, padding: 12, background: 'var(--surface-soft)', borderRadius: 8 }}>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <StatusPill tone="neutral">{NOTE_TYPES[n.type]}</StatusPill>
            <span className="muted" style={{ fontSize: 12 }}>{n.author || 'Former staff'} · {fmtTime(n.createdAt)}</span>
          </span>
          <span style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{n.body}</span>
        </div>
      ))}
    </div>
  );
}

export default function SocialFollowUp() {
  const { user } = useAuth();
  const [list, setList] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');

  const loadList = useCallback(async () => {
    try {
      const d = await api('/social/cases');
      setList(d);
      setSelectedId((id) => (d.cases.some((c) => c.residentId === id) ? id : d.cases[0]?.residentId ?? null));
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => {
    if (!selectedId) return;
    setDetail(null);
    api(`/social/cases/${selectedId}`).then((d) => setDetail(d.case)).catch((err) => setError(err.message));
  }, [selectedId]);

  const saved = (c, { reloadList = false } = {}) => {
    setDetail(c);
    if (reloadList) loadList();
  };

  const isSocialWorker = user.role === ROLES.SOCIAL_WORKER;

  return (
    <>
      <PageHeader title="Social follow-up" subtitle={isSocialWorker ? 'Your assigned cases only · confidential' : 'All cases · confidential'} />
      <div className="content">
        {error && <p className="notice notice--danger" role="alert">{error}</p>}
        {list && list.cases.length === 0 ? (
          <div className="card"><p className="empty">No case is assigned to you yet. The supervisor assigns cases.</p></div>
        ) : (
          <div className="row">
            <section className="card" style={{ flex: '1 1 280px', alignSelf: 'flex-start' }}>
              <h2 style={{ fontSize: 17 }}>Cases ({list?.cases.length ?? '…'})</h2>
              {list?.cases.map((c) => (
                <button
                  key={c.residentId}
                  type="button"
                  onClick={() => setSelectedId(c.residentId)}
                  aria-pressed={c.residentId === selectedId}
                  className="list-item"
                  style={{
                    width: '100%', textAlign: 'left', cursor: 'pointer', border: 0,
                    background: c.residentId === selectedId ? 'var(--accent-select)' : 'transparent', borderRadius: 8, padding: '12px 10px',
                  }}
                >
                  <span className="stack">
                    <strong style={{ fontSize: 14 }}>{c.name}</strong>
                    <span className="mono muted" style={{ fontSize: 12 }}>{c.fileNumber}{!isSocialWorker && ` · ${c.socialWorker || 'not assigned'}`}</span>
                  </span>
                  <span className="small muted" style={{ textAlign: 'right' }}>
                    {c.nextMeeting ? `Next · ${fmtDay(c.nextMeeting)}` : 'No meeting set'}
                    <br />{c.openGoals} open goals
                  </span>
                </button>
              ))}
            </section>

            <section className="card" style={{ flex: '2 1 520px' }}>
              {!detail ? <p className="muted">{selectedId ? 'Loading…' : 'Choose a case.'}</p> : (
                <>
                  <div className="card__head">
                    <div className="stack">
                      <h2>{detail.name}</h2>
                      <span className="small muted">{detail.fileNumber}{detail.admittedAt ? ` · admitted ${fmtDay(detail.admittedAt)}` : ''}</span>
                    </div>
                    <Link to={`/reports?resident=${detail.residentId}`} className="btn">Prepare report</Link>
                  </div>
                  <CaseInfo key={`info-${detail.residentId}`} data={detail} canAssign={list.canAssign} socialWorkers={list.socialWorkers} onSaved={saved} />
                  <div style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 12 }}>
                    <Plan key={`plan-${detail.residentId}`} data={detail} onSaved={saved} />
                  </div>
                  <div style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 12 }}>
                    <Notes key={`notes-${detail.residentId}`} data={detail} onSaved={saved} />
                  </div>
                  <p className="small muted" style={{ margin: 0 }}>Confidential: never shown to families. Opening this case is recorded in the audit log.</p>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </>
  );
}
