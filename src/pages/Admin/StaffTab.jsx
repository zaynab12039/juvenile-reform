import { useMemo, useState } from 'react';
import { ROLE_LABELS, ROLES } from '../../config/navigation.js';
import Modal from '../../components/Modal.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { SearchIcon } from '../../components/Icons.jsx';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import InviteLinkModal from './InviteLinkModal.jsx';

const STAFF_ROLES = Object.values(ROLES).filter((r) => r !== ROLES.GUARDIAN);
// Roles that see sensitive data always use the authenticator app (enforced by the API too).
const MFA_ROLES = [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.MEDICAL];

const fmtLogin = (t) => (t
  ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : 'Never');

function StaffModal({ initial, departments, me, onClose, onSaved, onInvite }) {
  const [form, setForm] = useState(() => ({
    name: initial?.name ?? '',
    email: initial?.email ?? '',
    role: initial?.role ?? ROLES.EDUCATOR,
    departmentId: initial?.departmentId ?? '',
    mfaRequired: initial?.mfaRequired ?? false,
  }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((er) => ({ ...er, [k]: undefined }));
    setError('');
  };

  const isSelf = initial?.id === me.id;
  // The supervisor cannot give the administrator role.
  const roles = STAFF_ROLES.filter((r) => r !== ROLES.ADMIN || me.role === ROLES.ADMIN || initial?.role === ROLES.ADMIN);
  const mfaForced = MFA_ROLES.includes(form.role);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const save = () => {
    const er = {};
    if (!form.name.trim()) er.name = 'Required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) er.email = 'Enter a valid email';
    setErrors(er);
    if (Object.keys(er).length) return;
    run(async () => {
      const body = { ...form, departmentId: form.departmentId ? Number(form.departmentId) : null, mfaRequired: mfaForced || form.mfaRequired };
      const result = await api(initial ? `/staff/${initial.id}` : '/staff', { method: initial ? 'PUT' : 'POST', body });
      onSaved(result.inviteUrl ? { url: result.inviteUrl, hours: result.inviteHours, name: result.staff.name } : null);
    });
  };

  const newLink = () => run(async () => {
    const result = await api(`/staff/${initial.id}/invite`, { method: 'POST' });
    onInvite({ url: result.inviteUrl, hours: result.inviteHours, name: initial.name });
  });

  const resetMfa = () => {
    if (!window.confirm(`${initial.name} will scan a new QR code at their next sign-in. Continue?`)) return;
    run(async () => {
      await api(`/staff/${initial.id}/reset-mfa`, { method: 'POST' });
      onSaved(null);
    });
  };

  return (
    <Modal
      title={initial ? `Edit ${initial.name}` : 'Add a staff account'}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : initial ? 'Save' : 'Create account'}</button>
        </>
      )}
    >
      <label className="field">Full name<input value={form.name} onChange={set('name')} maxLength={150} />{errors.name && <span className="field__error">{errors.name}</span>}</label>
      <label className="field">Email<input type="email" value={form.email} onChange={set('email')} maxLength={255} />{errors.email && <span className="field__error">{errors.email}</span>}</label>
      <div className="two-cols">
        <label className="field">Role
          <select value={form.role} onChange={set('role')} disabled={isSelf}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </label>
        <label className="field">Department
          <select value={form.departmentId} onChange={set('departmentId')}>
            <option value="">— None —</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
        <input type="checkbox" checked={mfaForced || form.mfaRequired} disabled={mfaForced} onChange={set('mfaRequired')} style={{ width: 18, height: 18 }} />
        {mfaForced ? 'Two-step verification is always on for this role' : 'Require two-step verification'}
      </label>
      {!initial && <p className="small muted" style={{ margin: 0 }}>You get a one-time link to send to the person. They choose their own password with it.</p>}
      {initial && !isSelf && (
        <div className="stack" style={{ gap: 8, paddingTop: 12, borderTop: '1px solid var(--line-soft)' }}>
          <span className="small muted">Access</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--sm" onClick={newLink} disabled={busy || !initial.active}>
              {initial.invitePending ? 'New invitation link' : 'Password reset link'}
            </button>
            {initial.mfaEnabled && (
              <button type="button" className="btn btn--sm" onClick={resetMfa} disabled={busy}>Reset two-step verification</button>
            )}
          </div>
        </div>
      )}
      {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
    </Modal>
  );
}

function statusPill(s) {
  if (!s.active) return <StatusPill tone="danger">Disabled</StatusPill>;
  if (s.locked) return <StatusPill tone="warning">Locked</StatusPill>;
  if (s.invitePending) return <StatusPill tone="neutral">Invited</StatusPill>;
  return <StatusPill tone="success">Active</StatusPill>;
}

function mfaPill(s) {
  if (s.mfaEnabled) return <StatusPill tone="success">On</StatusPill>;
  if (s.mfaRequired) return <StatusPill tone="warning">At next sign-in</StatusPill>;
  return <StatusPill tone="neutral">Off</StatusPill>;
}

export default function StaffTab({ staff, departments, reload }) {
  const { user: me } = useAuth();
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('ALL');
  const [editing, setEditing] = useState(null); // null | 'new' | staff object
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter((s) => (role === 'ALL' || s.role === role)
      && (!q || s.name.toLowerCase().includes(q) || s.email.includes(q) || (s.departmentName || '').toLowerCase().includes(q)));
  }, [staff, query, role]);

  // The supervisor cannot manage an administrator account (the API refuses it too).
  const canManage = (s) => s.role !== ROLES.ADMIN || me.role === ROLES.ADMIN;

  const saved = async (newInvite) => {
    setEditing(null);
    if (newInvite) setInvite(newInvite);
    await reload();
  };

  const toggleActive = async (s) => {
    if (s.active && !window.confirm(`Disable ${s.name}? They are signed out and cannot sign in until enabled again.`)) return;
    setError('');
    try {
      await api(`/staff/${s.id}/active`, { method: 'PATCH', body: { active: !s.active } });
      await reload();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="card">
      <div className="filter-bar">
        <label className="search">
          <SearchIcon />
          <span className="sr-only">Search staff</span>
          <input type="search" placeholder="Name, email or department" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="field">Role
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="ALL">All roles</option>
            {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn--primary" onClick={() => setEditing('new')}>Add staff</button>
      </div>
      {error && <p className="notice notice--danger" role="alert">{error}</p>}
      <div className="table-wrap">
        <table className="table" style={{ minWidth: 820 }}>
          <thead>
            <tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Department</th><th scope="col">Two-step</th><th scope="col">Last sign-in</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id}>
                <td><div className="stack"><strong>{s.name}{s.id === me.id ? ' (you)' : ''}</strong><span className="muted" style={{ fontSize: 12 }}>{s.email}</span></div></td>
                <td>{ROLE_LABELS[s.role]}</td>
                <td>{s.departmentName || '—'}</td>
                <td>{mfaPill(s)}</td>
                <td className="mono muted">{fmtLogin(s.lastLoginAt)}</td>
                <td>{statusPill(s)}</td>
                <td>
                  {canManage(s) && (
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button type="button" className="btn btn--sm" onClick={() => setEditing(s)}>Edit</button>
                      {s.id !== me.id && (
                        <button type="button" className="btn btn--sm" onClick={() => toggleActive(s)}>{s.active ? 'Disable' : 'Enable'}</button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="empty">No staff account matches.</p>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Accounts are disabled, never deleted, so the audit history stays complete. Every change is in the audit log.</p>
      {editing && (
        <StaffModal
          initial={editing === 'new' ? null : editing}
          departments={departments}
          me={me}
          onClose={() => setEditing(null)}
          onSaved={saved}
          onInvite={(i) => { setEditing(null); setInvite(i); }}
        />
      )}
      {invite && <InviteLinkModal invite={invite} onClose={() => setInvite(null)} />}
    </section>
  );
}
