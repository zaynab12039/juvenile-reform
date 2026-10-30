import { useState } from 'react';
import Modal from '../../components/Modal.jsx';

function DepartmentModal({ initial, staff, onClose, onSave }) {
  const [form, setForm] = useState(initial ?? { name: '', manager: '', description: '' });
  const [error, setError] = useState('');

  const save = () => {
    if (!form.name.trim()) return setError('Name is required');
    // TODO: api(initial ? `/departments/${initial.id}` : '/departments', { method: initial ? 'PUT' : 'POST', body: form })
    onSave(form);
  };

  return (
    <Modal
      title={initial ? `Edit ${initial.name}` : 'Add a department'}
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn btn--primary" onClick={save}>Save</button></>}
    >
      <label className="field">Name
        <input value={form.name} onChange={(e) => { setForm((f) => ({ ...f, name: e.target.value })); setError(''); }} />
        {error && <span className="field__error">{error}</span>}
      </label>
      <label className="field">Manager
        <select value={form.manager} onChange={(e) => setForm((f) => ({ ...f, manager: e.target.value }))}>
          <option value="">— None —</option>
          {staff.filter((s) => s.active).map((s) => <option key={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="field">Description
        <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </label>
    </Modal>
  );
}

export default function DepartmentsTab({ departments, setDepartments, staff }) {
  const [editing, setEditing] = useState(null);
  const countFor = (id) => staff.filter((s) => s.departmentId === id && s.active).length;

  const save = (form) => {
    if (editing === 'new') setDepartments((ds) => [...ds, { ...form, id: Date.now() }]);
    else setDepartments((ds) => ds.map((d) => (d.id === editing.id ? { ...d, ...form } : d)));
    setEditing(null);
  };

  return (
    <section className="stack" style={{ gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn--primary" onClick={() => setEditing('new')}>Add department</button>
      </div>
      <div className="grid-auto" style={{ '--min': '260px' }}>
        {departments.map((d) => (
          <div key={d.id} className="card" style={{ gap: 8 }}>
            <div className="card__head">
              <h2>{d.name}</h2>
              <button type="button" className="btn btn--sm" onClick={() => setEditing(d)}>Edit</button>
            </div>
            <span className="small muted">{d.description}</span>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, paddingTop: 8, borderTop: '1px solid var(--line-soft)' }}>
              <span>Manager · <strong>{d.manager || '—'}</strong></span>
              <span className="muted">{countFor(d.id)} staff</span>
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <DepartmentModal initial={editing === 'new' ? null : editing} staff={staff} onClose={() => setEditing(null)} onSave={save} />
      )}
    </section>
  );
}
