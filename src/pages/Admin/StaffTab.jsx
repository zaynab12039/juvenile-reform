import { useMemo, useState } from 'react';
import { ROLE_LABELS, ROLES } from '../../config/navigation.js';
import Modal from '../../components/Modal.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { SearchIcon } from '../../components/Icons.jsx';

const EMPTY = { name: '', email: '', role: ROLES.EDUCATOR, departmentId: 2, mfa: false, active: true };

function StaffModal({ initial, departments, onClose, onSave }) {
  const [form, setForm] = useState(initial ?? EMPTY);
  const [errors, setErrors] = useState({});
  const set = (k, transform = (v) => v) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : transform(e.target.value);
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const save = () => {
    const er = {};
    if (!form.name.trim()) er.name = 'Required';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) er.email = 'Enter a valid email';
    setErrors(er);
    if (Object.keys(er).length) return;
    // TODO: api(initial ? `/staff/${initial.id}` : '/staff', { method: initial ? 'PUT' : 'POST', body: form })
    // The backend sends an invitation email; the admin never sets the password.
    onSave(form);
  };

  return (
    <Modal
      title={initial ? `Edit ${initial.name}` : 'Add a staff account'}
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn btn--primary" onClick={save}>{initial ? 'Save' : 'Create account'}</button></>}
    >
      <label className="field">Full name<input value={form.name} onChange={set('name')} />{errors.name && <span className="field__error">{errors.name}</span>}</label>
      <label className="field">Email<input type="email" value={form.email} onChange={set('email')} />{errors.email && <span className="field__error">{errors.email}</span>}</label>
      <div className="two-cols">
        <label className="field">Role
          <select value={form.role} onChange={set('role')}>
            {Object.values(ROLES).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </label>
        <label className="field">Department
          <select value={form.departmentId} onChange={set('departmentId', Number)}>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
        <input type="checkbox" checked={form.mfa} onChange={set('mfa')} style={{ width: 18, height: 18 }} />
        Require two-step verification (recommended for admin, supervisor and medical roles)
      </label>
      {!initial && <p className="small muted" style={{ margin: 0 }}>The person receives an email to set their own password.</p>}
    </Modal>
  );
}

export default function StaffTab({ staff, setStaff, departments }) {
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('ALL');
  const [editing, setEditing] = useState(null); // null | 'new' | staff object
  const deptName = (id) => departments.find((d) => d.id === id)?.name ?? '—';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter((s) => (role === 'ALL' || s.role === role) && (!q || s.name.toLowerCase().includes(q) || s.email.includes(q)));
  }, [staff, query, role]);

  const save = (form) => {
    if (editing === 'new') {
      setStaff((xs) => [...xs, { ...form, id: Date.now(), lastLogin: 'Never' }]);
    } else {
      setStaff((xs) => xs.map((x) => (x.id === editing.id ? { ...x, ...form } : x)));
    }
    setEditing(null);
  };

  const toggleActive = (s) => setStaff((xs) => xs.map((x) => (x.id === s.id ? { ...x, active: !x.active } : x)));

  return (
    <section className="card">
      <div className="filter-bar">
        <label className="search">
          <SearchIcon />
          <span className="sr-only">Search staff</span>
          <input type="search" placeholder="Name or email" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="field">Role
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="ALL">All roles</option>
            {Object.values(ROLES).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn--primary" onClick={() => setEditing('new')}>Add staff</button>
      </div>
      <div className="table-wrap">
        <table className="table" style={{ minWidth: 760 }}>
          <thead>
            <tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Department</th><th scope="col">MFA</th><th scope="col">Last sign-in</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id}>
                <td><div className="stack"><strong>{s.name}</strong><span className="muted" style={{ fontSize: 12 }}>{s.email}</span></div></td>
                <td>{ROLE_LABELS[s.role]}</td>
                <td>{deptName(s.departmentId)}</td>
                <td>{s.mfa ? <StatusPill tone="success">On</StatusPill> : <StatusPill tone="neutral">Off</StatusPill>}</td>
                <td className="mono muted">{s.lastLogin}</td>
                <td>{s.active ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="danger">Disabled</StatusPill>}</td>
                <td>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn--sm" onClick={() => setEditing(s)}>Edit</button>
                    <button type="button" className="btn btn--sm" onClick={() => toggleActive(s)}>{s.active ? 'Disable' : 'Enable'}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="empty">No staff account matches.</p>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Accounts are disabled, never deleted, so the audit history stays complete.</p>
      {editing && (
        <StaffModal
          initial={editing === 'new' ? null : editing}
          departments={departments}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
    </section>
  );
}
