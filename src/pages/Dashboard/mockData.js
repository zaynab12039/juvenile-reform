// Synthetic data. Replace with: api('/dashboard/summary') etc.

export const kpis = [
  { label: 'Residents present', value: '46', sub: 'of 48 enrolled' },
  { label: 'Points awarded this week', value: '+312', sub: '84 transactions' },
  { label: 'Pending deductions', value: '3', sub: 'Waiting for approval' },
  { label: 'Workshop attendance', value: '91%', sub: 'Average this week' },
];

export const actions = [
  { id: 1, title: 'Deduction request · −20 pts', meta: 'R-2026-014 · by educator K. Haddad · 2 h ago', to: '/points', cta: 'Review' },
  { id: 2, title: 'Deduction request · −10 pts', meta: 'R-2026-031 · by trainer N. Saidi · 5 h ago', to: '/points', cta: 'Review' },
  { id: 3, title: 'Incident needs follow-up', meta: 'Carpentry workshop · reported yesterday', to: '/residents', cta: 'Open' },
];

export const attendanceByDay = [
  { day: 'Mon', value: 94 },
  { day: 'Tue', value: 89 },
  { day: 'Wed', value: 92 },
  { day: 'Thu', value: 88 },
  { day: 'Fri', value: 91 },
];

export const activity = [
  { id: 1, time: '10:42', staff: 'K. Haddad (Educator)', action: 'Awarded +10 · Class participation', resident: 'R-2026-022' },
  { id: 2, time: '10:15', staff: 'RFID reader WS-02', action: 'Attendance recorded · Carpentry', resident: 'R-2026-009' },
  { id: 3, time: '09:58', staff: 'N. Saidi (Trainer)', action: 'Requested deduction −10', resident: 'R-2026-031' },
  { id: 4, time: '09:30', staff: 'Dr. L. Ferchichi (Medical)', action: 'Opened medical record', resident: 'R-2026-014' },
  { id: 5, time: '08:47', staff: 'Salma M. (Supervisor)', action: 'Approved deduction −5', resident: 'R-2026-040' },
];
