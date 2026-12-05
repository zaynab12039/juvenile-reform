// Single source of truth for the sidebar and the routes.
// The roles listed here only hide screens in the interface:
// the Node.js API must check the same roles on every request.

export const ROLES = {
  ADMIN: 'ADMIN',
  SUPERVISOR: 'SUPERVISOR',
  MEDICAL: 'MEDICAL',
  EDUCATOR: 'EDUCATOR',
  TRAINER: 'TRAINER',
  SOCIAL_WORKER: 'SOCIAL_WORKER',
  SUPERVISION: 'SUPERVISION',
  GUARDIAN: 'GUARDIAN',
};

export const ROLE_LABELS = {
  ADMIN: 'System administrator',
  SUPERVISOR: 'Supervisor',
  MEDICAL: 'Medical staff',
  EDUCATOR: 'Educator',
  TRAINER: 'Workshop trainer',
  SOCIAL_WORKER: 'Social worker',
  SUPERVISION: 'Supervision staff',
  GUARDIAN: 'Family',
};

const { ADMIN, SUPERVISOR, MEDICAL, EDUCATOR, TRAINER, SOCIAL_WORKER, SUPERVISION, GUARDIAN } = ROLES;

// `section` groups the sidebar. `hidden` routes exist but are not in the sidebar.
export const NAV_ITEMS = [
  { key: 'family', path: '/family', label: 'My child', section: 'Family', roles: [GUARDIAN] },
  { key: 'dashboard', path: '/dashboard', label: 'Dashboard', section: 'Overview', roles: [ADMIN, SUPERVISOR] },
  { key: 'residents', path: '/residents', label: 'Residents', section: 'Residents', roles: [ADMIN, SUPERVISOR, EDUCATOR, TRAINER, SOCIAL_WORKER, SUPERVISION] },
  { key: 'residentForm', path: '/residents/new', label: 'New resident', hidden: true, roles: [ADMIN, SUPERVISOR] },
  { key: 'residentForm', path: '/residents/:id/edit', label: 'Edit resident', hidden: true, roles: [ADMIN, SUPERVISOR] },
  { key: 'education', path: '/education', label: 'Education', section: 'Follow-up', roles: [ADMIN, SUPERVISOR, EDUCATOR] },
  { key: 'workshops', path: '/workshops', label: 'Workshops', section: 'Follow-up', roles: [ADMIN, SUPERVISOR, TRAINER, SUPERVISION] },
  { key: 'points', path: '/points', label: 'Points and rewards', section: 'Follow-up', roles: [ADMIN, SUPERVISOR, EDUCATOR, TRAINER] },
  { key: 'incidents', path: '/incidents', label: 'Incidents', section: 'Follow-up', roles: [ADMIN, SUPERVISOR, EDUCATOR, TRAINER, SUPERVISION] },
  { key: 'social', path: '/social', label: 'Social follow-up', section: 'Follow-up', roles: [SUPERVISOR, SOCIAL_WORKER] },
  { key: 'risk', path: '/early-warning', label: 'Early warning', section: 'Follow-up', roles: [ADMIN, SUPERVISOR, SOCIAL_WORKER] },
  { key: 'medical', path: '/medical', label: 'Medical', section: 'Follow-up', roles: [MEDICAL] },
  { key: 'alerts', path: '/alerts', label: 'Emergency alerts', section: 'Security', roles: [ADMIN, SUPERVISOR, MEDICAL, SUPERVISION] },
  { key: 'rfid', path: '/rfid', label: 'RFID Access', section: 'Security', roles: [ADMIN, SUPERVISOR, SUPERVISION] },
  { key: 'reports', path: '/reports', label: 'Reports', section: 'Follow-up', roles: [ADMIN, SUPERVISOR, SOCIAL_WORKER] },
  { key: 'admin', path: '/admin', label: 'Staff and departments', section: 'Administration', roles: [ADMIN, SUPERVISOR] },
  { key: 'familyAccess', path: '/family-access', label: 'Family access', section: 'Administration', roles: [ADMIN, SUPERVISOR, SOCIAL_WORKER] },
  { key: 'audit', path: '/audit', label: 'Audit log', section: 'Administration', roles: [ADMIN, SUPERVISOR] },
];

export function firstPathFor(role) {
  const item = NAV_ITEMS.find((i) => !i.hidden && i.roles.includes(role));
  return item ? item.path : '/residents';
}
