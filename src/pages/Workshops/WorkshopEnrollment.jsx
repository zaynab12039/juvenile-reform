import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';

// Residents enrolled in the workshop. The administrator and the supervisor add or remove them;
// removing someone keeps their past attendance.
export default function WorkshopEnrollment({ workshop, onChanged }) {
  const [enrolled, setEnrolled] = useState(null);
  const [residents, setResidents] = useState([]);
  const [pick, setPick] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canManage = workshop.canManage;

  const load = useCallback(async () => {
    try {
      const d = await api(`/workshops/${workshop.id}/enrollments`);
      setEnrolled(d.residents);
    } catch (err) {
      setError(err.message);
    }
  }, [workshop.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!canManage) return;
    api('/residents').then((d) => setResidents(d.data.filter((r) => r.status === 'Active'))).catch(() => {});
  }, [canManage]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await load();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const add = () => run(async () => {
    await api(`/workshops/${workshop.id}/enroll`, { method: 'POST', body: { resident_id: Number(pick) } });
    setPick('');
  });
  const remove = (r) => {
    if (!window.confirm(`Remove ${r.name} from ${workshop.name}? Past attendance is kept.`)) return;
    run(() => api(`/workshops/${workshop.id}/enroll/${r.id}`, { method: 'DELETE' }));
  };

  const available = residents.filter((r) => !enrolled?.some((e) => e.id === r.id));

  return (
    <section className="card skills">
      <h2 style={{ fontSize: 17 }}>Enrolled residents</h2>
      {!enrolled && !error && <p className="muted">Loading…</p>}
      {enrolled?.length === 0 && <p className="empty">Nobody is enrolled yet.</p>}
      {enrolled?.map((r) => (
        <div key={r.id} className="skill" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="stack">
            <strong style={{ fontSize: 14 }}>{r.name}</strong>
            <span className="mono muted" style={{ fontSize: 12 }}>{r.fileNumber} · since {r.enrolledAt}</span>
          </div>
          {canManage && (
            <button type="button" className="btn btn--sm" onClick={() => remove(r)} disabled={busy} aria-label={`Remove ${r.name}`}>
              Remove
            </button>
          )}
        </div>
      ))}
      {canManage && (
        <div style={{ display: 'flex', gap: 8 }}>
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Resident to enroll" style={{ flex: 1, minWidth: 0, padding: '6px 10px' }}>
            <option value="">{available.length ? 'Choose a resident' : 'Every active resident is enrolled'}</option>
            {available.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.file_number}</option>)}
          </select>
          <button type="button" className="btn btn--sm" onClick={add} disabled={busy || !pick}>Enroll</button>
        </div>
      )}
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </section>
  );
}
