// Synthetic data. Replace with: api('/education/classes'), api(`/classes/${id}/sessions`), api(`/classes/${id}/results`).

export const classes = [
  { id: 1, name: 'Reading and writing', level: 'Level 1', teacher: 'K. Haddad', schedule: 'Mon–Thu · 08:30 – 10:00', students: 7 },
  { id: 2, name: 'Mathematics', level: 'Level 2', teacher: 'S. Trabelsi', schedule: 'Mon, Wed · 10:30 – 12:00', students: 6 },
  { id: 3, name: 'French', level: 'Level 1', teacher: 'K. Haddad', schedule: 'Tue, Thu · 10:30 – 12:00', students: 8 },
  { id: 4, name: 'Civic education', level: 'All levels', teacher: 'S. Trabelsi', schedule: 'Fri · 08:30 – 10:00', students: 12 },
];

export const students = [
  { id: 14, name: 'Youssef B.', file: 'R-2026-014' },
  { id: 22, name: 'Rayen T.', file: 'R-2026-022' },
  { id: 40, name: 'Hamza J.', file: 'R-2026-040' },
  { id: 31, name: 'Skander M.', file: 'R-2026-031' },
  { id: 47, name: 'Wassim O.', file: 'R-2026-047' },
  { id: 9, name: 'Amine K.', file: 'R-2026-009' },
];

export const results = [
  { id: 1, residentId: 14, assessment: 'Reading test 2', date: '24 Oct', score: 14, max: 20, comment: 'Clear progress in fluency' },
  { id: 2, residentId: 22, assessment: 'Reading test 2', date: '24 Oct', score: 11, max: 20, comment: 'Needs work on long words' },
  { id: 3, residentId: 40, assessment: 'Reading test 2', date: '24 Oct', score: 16, max: 20, comment: 'Very good' },
  { id: 4, residentId: 31, assessment: 'Reading test 2', date: '24 Oct', score: 9, max: 20, comment: 'Missed two sessions' },
];

export const activities = [
  { id: 1, date: '29 Oct', title: 'Group reading: short stories', note: 'All students took part; good discussion.' },
  { id: 2, date: '27 Oct', title: 'Writing a letter to family', note: 'Letters reviewed and returned with comments.' },
];
