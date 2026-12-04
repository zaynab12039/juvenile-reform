import { useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { api } from '../../api/client.js';

const DEPARTMENT_TYPE_LABELS = {
  ADMINISTRATION: 'Administration',
  EDUCATION: 'Education',
  WORKSHOP: 'Workshops',
  INFIRMARY: 'Infirmary',
  SOCIAL: 'Social services',
  SUPERVISION: 'Supervision',
  RESTAURANT: 'Kitchen and restaurant',
};

function DepartmentModal({ initial, types, staff, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: initial?.name ?? '',
    type: initial?.type ?? '',
    description: initial?.description ?? '',
    managerId: initial?.managerId ?? '',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };

  const save = async () => {
    if (!form.name.trim()) return setError('Enter the department name.');
    if (!form.type) return setError('Choose the department type.');
    setBusy(true);
    try {
      await api(initial ? `/departments/${initial.id}` : '/departments', {
        method: initial ? 'PUT' : 'POST',
        body: { ...form, managerId: form.managerId ? Number(form.managerId) : null },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete the ${initial.name} department?`)) return;
    setBusy(true);
    try {
      await api(`/departments/${initial.id}`, { method: 'DELETE' });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={initial ? `Edit ${initial.name}` : 'Add a department'}
      onClose={onClose}
      footer={(
        <>
          {initial && initial.staffCount === 0 && (
            <button type="button" className="btn" style={{ marginRight: 'auto', color: 'var(--danger-ink)' }} onClick={remove} disabled={busy}>Delete</button>
          )}
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      )}
    >
      <label className="field">Name
        <input value={form.name} onChange={set('name')} maxLength={100} />
      </label>
      <label className="field">Type
        <select value={form.type} onChange={set('type')}>
          <option value="">Choose a type</option>
          {types.map((t) => <option key={t} value={t}>{DEPARTMENT_TYPE_LABELS[t] || t}</option>)}
        </select>
      </label>
      <label className="field">Manager
        <select value={form.managerId} onChange={set('managerId')}>
          <option value="">— None —</option>
          {staff.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="field">Description
        <input value={form.description} onChange={set('description')} maxLength={255} />
      </label>
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </Modal>
  );
}

export default function DepartmentsTab({ departments, types, staff, reload }) {
  const [editing, setEditing] = useState(null); // null | 'new' | department

  const saved = async () => {
    setEditing(null);
    await reload();
  };

  return (
    <section className="stack" style={{ gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn--primary" onClick={() => setEditing('new')}>Add department</button>
      </div>
      {departments.length === 0 && <p className="empty">No department yet.</p>}
      <div className="grid-auto" style={{ '--min': '260px' }}>
        {departments.map((d) => (
          <div key={d.id} className="card" style={{ gap: 8 }}>
            <div className="card__head">
              <h2>{d.name}</h2>
              <button type="button" className="btn btn--sm" onClick={() => setEditing(d)}>Edit</button>
            </div>
            <span className="small muted">{DEPARTMENT_TYPE_LABELS[d.type] || d.type}{d.description ? ` · ${d.description}` : ''}</span>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, paddingTop: 8, borderTop: '1px solid var(--line-soft)' }}>
              <span>Manager · <strong>{d.managerName || '—'}</strong></span>
              <span className="muted">{d.staffCount} staff</span>
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <DepartmentModal
          initial={editing === 'new' ? null : editing}
          types={types}
          staff={staff}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </section>
  );
}
