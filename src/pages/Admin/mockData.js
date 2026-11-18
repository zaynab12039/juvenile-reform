// Synthetic data. Replace with: api('/staff'), api('/departments').

export const departments = [
  { id: 1, name: 'Administration', manager: 'Admin R.', description: 'Accounts, roles and configuration' },
  { id: 2, name: 'Education', manager: 'K. Haddad', description: 'Classes and educational follow-up' },
  { id: 3, name: 'Workshops', manager: 'Nour S.', description: 'Vocational training' },
  { id: 4, name: 'Medical', manager: 'Dr. L. Ferchichi', description: 'Health care and medical records' },
  { id: 5, name: 'Social services', manager: 'I. Gharbi', description: 'Family contact and reintegration' },
  { id: 6, name: 'Supervision', manager: 'Salma M.', description: 'Daily supervision and incidents' },
];

export const staff = [
  { id: 1, name: 'Admin R.', email: 'admin@renova.demo', role: 'ADMIN', departmentId: 1, mfa: true, active: true, lastLogin: '30 Oct 08:12' },
  { id: 2, name: 'Salma M.', email: 'supervisor@renova.demo', role: 'SUPERVISOR', departmentId: 6, mfa: true, active: true, lastLogin: '30 Oct 08:40' },
  { id: 3, name: 'Dr. L. Ferchichi', email: 'medical@renova.demo', role: 'MEDICAL', departmentId: 4, mfa: true, active: true, lastLogin: '30 Oct 09:28' },
  { id: 4, name: 'K. Haddad', email: 'educator@renova.demo', role: 'EDUCATOR', departmentId: 2, mfa: false, active: true, lastLogin: '30 Oct 08:25' },
  { id: 5, name: 'Nour S.', email: 'trainer@renova.demo', role: 'TRAINER', departmentId: 3, mfa: false, active: true, lastLogin: '30 Oct 08:51' },
  { id: 6, name: 'I. Gharbi', email: 'social@renova.demo', role: 'SOCIAL_WORKER', departmentId: 5, mfa: false, active: true, lastLogin: '29 Oct 15:02' },
  { id: 7, name: 'F. Zitouni', email: 'supervision@renova.demo', role: 'SUPERVISION', departmentId: 6, mfa: false, active: true, lastLogin: '30 Oct 07:58' },
  { id: 8, name: 'S. Trabelsi', email: 'strabelsi@renova.demo', role: 'EDUCATOR', departmentId: 2, mfa: false, active: false, lastLogin: '02 Oct 11:20' },
];
