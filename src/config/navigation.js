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
};

export const ROLE_LABELS = {
  ADMIN: 'Administrator',
  SUPERVISOR: 'Supervisor',
  MEDICAL: 'Medical staff',
  EDUCATOR: 'Educator',
  TRAINER: 'Workshop trainer',
  SOCIAL_WORKER: 'Social worker',
  SUPERVISION: 'Supervision staff',
};

const ALL = Object.values(ROLES);

export const NAV_ITEMS = [
  { key: 'dashboard', path: '/dashboard', label: 'Dashboard', roles: ALL },
  { key: 'residents', path: '/residents', label: 'Residents', roles: ALL },
  {
    key: 'points',
    path: '/points',
    label: 'Points and rewards',
    roles: [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.EDUCATOR, ROLES.TRAINER],
  },
  {
    key: 'workshops',
    path: '/workshops',
    label: 'Workshops',
    roles: [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.TRAINER, ROLES.EDUCATOR, ROLES.SUPERVISION],
  },
  { key: 'medical', path: '/medical', label: 'Medical', roles: [ROLES.MEDICAL] },
];
