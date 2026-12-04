import { useCallback, useEffect, useState } from 'react';
import ProgressBar from '../../components/ProgressBar.jsx';
import Modal from '../../components/Modal.jsx';
import { api } from '../../api/client.js';

function ValidateModal({ skills, residents, onClose, onSave }) {
  const [skillId, setSkillId] = useState(skills[0]?.id ?? '');
  const [residentId, setResidentId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const skill = skills.find((s) => s.id === Number(skillId));
  const remaining = residents.filter((r) => !skill?.residentIds.includes(r.id));

  const save = async () => {
    if (!skillId || !residentId) {
      setError('Choose a skill and a resident.');
      return;
    }
    setBusy(true);
    try {
      await onSave(Number(skillId), Number(residentId));
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Validate a skill"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Validate'}</button>
        </>
      )}
    >
      <label className="field">Skill
        <select value={skillId} onChange={(e) => { setSkillId(e.target.value); setResidentId(''); setError(''); }}>
          {skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="field">Resident
        <select value={residentId} onChange={(e) => { setResidentId(e.target.value); setError(''); }}>
          <option value="">{remaining.length ? 'Choose a resident' : 'Everyone has validated this skill'}</option>
          {remaining.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </Modal>
  );
}

export default function WorkshopSkills({ workshop }) {
  const canRecord = workshop.canRecord;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [newSkill, setNewSkill] = useState('');
  const [adding, setAdding] = useState(false);
  const [validating, setValidating] = useState(false);

  const load = useCallback(() =>
    api(`/workshops/${workshop.id}/skills`).then(setData).catch((err) => setError(err.message)), [workshop.id]);

  useEffect(() => { load(); }, [load]);

  const addSkill = async (e) => {
    e.preventDefault();
    if (!newSkill.trim()) return;
    setAdding(true);
    try {
      await api(`/workshops/${workshop.id}/skills`, { method: 'POST', body: { name: newSkill } });
      setNewSkill('');
      setError('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setAdding(false);
    }
  };

  const validate = (skillId, residentId) =>
    api(`/workshops/skills/${skillId}/validations`, { method: 'POST', body: { residentId } }).then(load);

  const groupSize = data?.residents.length ?? 0;

  return (
    <section className="card skills">
      <h2 style={{ fontSize: 17 }}>Skills in this workshop</h2>

      {!data && !error && <p className="muted">Loading skills…</p>}
      {data && data.skills.length === 0 && <p className="empty">No skill defined yet. Add the first one below.</p>}

      {data?.skills.map((s) => (
        <div key={s.id} className="skill">
          <div className="skill__top">
            <span style={{ fontWeight: 500 }}>{s.name}</span>
            <span className="muted">{s.validated} / {groupSize} validated</span>
          </div>
          <ProgressBar value={s.validated} max={groupSize || 1} label={`${s.name}: ${s.validated} of ${groupSize} validated`} />
        </div>
      ))}

      {canRecord && (
      <form onSubmit={addSkill} style={{ display: 'flex', gap: 8 }}>
        <input
          value={newSkill}
          onChange={(e) => setNewSkill(e.target.value)}
          placeholder="New skill, e.g. Safe tool handling"
          maxLength={150}
          aria-label="New skill name"
          style={{ flex: 1, minWidth: 0, padding: '6px 10px' }}
        />
        <button type="submit" className="btn btn--sm" disabled={adding || !newSkill.trim()}>Add</button>
      </form>
      )}

      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}

      {canRecord ? (
        <button
          type="button"
          className="btn"
          onClick={() => setValidating(true)}
          disabled={!data || data.skills.length === 0 || groupSize === 0}
        >
          Validate a skill
        </button>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>Only the trainer of this workshop adds and validates skills.</p>
      )}

      <p className="muted" style={{ margin: 0, fontSize: 12 }}>
        Points for workshop tasks are awarded from the Points screen with a predefined rule.
      </p>

      {validating && (
        <ValidateModal skills={data.skills} residents={data.residents} onClose={() => setValidating(false)} onSave={validate} />
      )}
    </section>
  );
}
