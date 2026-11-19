// Synthetic data. Replace with: api('/residents') and api(`/residents/${id}`).

export const residents = [
  { id: 14, initials: 'YB', name: 'Youssef B.', file: 'R-2026-014', dept: 'Education', points: 245, level: 'Silver', nextLevelAt: 300, admitted: '12 Mar 2026', birthDate: '04 May 2010', educator: 'K. Haddad', socialWorker: 'I. Gharbi', workshop: 'Carpentry', status: 'Active' },
  { id: 9, initials: 'AK', name: 'Amine K.', file: 'R-2026-009', dept: 'Workshops', points: 310, level: 'Gold', nextLevelAt: 400, admitted: '02 Feb 2026', birthDate: '19 Jan 2009', educator: 'K. Haddad', socialWorker: 'I. Gharbi', workshop: 'Electrical basics', status: 'Active' },
  { id: 22, initials: 'RT', name: 'Rayen T.', file: 'R-2026-022', dept: 'Education', points: 180, level: 'Bronze', nextLevelAt: 200, admitted: '27 Apr 2026', birthDate: '08 Sep 2010', educator: 'S. Trabelsi', socialWorker: 'M. Jlassi', workshop: 'IT basics', status: 'Active' },
  { id: 31, initials: 'SM', name: 'Skander M.', file: 'R-2026-031', dept: 'Workshops', points: 95, level: 'Bronze', nextLevelAt: 200, admitted: '15 Jun 2026', birthDate: '30 Nov 2009', educator: 'S. Trabelsi', socialWorker: 'M. Jlassi', workshop: 'Carpentry', status: 'Active' },
  { id: 40, initials: 'HJ', name: 'Hamza J.', file: 'R-2026-040', dept: 'Education', points: 260, level: 'Silver', nextLevelAt: 300, admitted: '03 Jul 2026', birthDate: '11 Feb 2010', educator: 'K. Haddad', socialWorker: 'I. Gharbi', workshop: 'Cooking', status: 'Active' },
  { id: 47, initials: 'WO', name: 'Wassim O.', file: 'R-2026-047', dept: 'Workshops', points: 140, level: 'Bronze', nextLevelAt: 200, admitted: '21 Aug 2026', birthDate: '25 Jun 2009', educator: 'S. Trabelsi', socialWorker: 'M. Jlassi', workshop: 'Electrical basics', status: 'Active' },
];

export const weekSummary = [
  { label: 'Class attendance', value: '5 / 5' },
  { label: 'Workshop sessions', value: '3 / 3' },
  { label: 'Incidents reported', value: '0' },
];

export const latestNotes = [
  { id: 1, meta: 'Education · K. Haddad · 28 Oct', text: 'Good progress in reading; ready for the next module.' },
  { id: 2, meta: 'Workshop · N. Saidi · 27 Oct', text: 'Completed the first assembly exercise on time.' },
];
