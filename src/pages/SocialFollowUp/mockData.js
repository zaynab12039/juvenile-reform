// Synthetic data. Replace with: api('/social/cases') — the API returns ONLY the cases
// assigned to the logged-in social worker (supervisors see all).

export const cases = [
  { id: 14, name: 'Youssef B.', file: 'R-2026-014', socialWorker: 'I. Gharbi', nextMeeting: '04 Nov 2026', familyContact: 'Mother · weekly call', goal: 'Return to school in September' },
  { id: 9, name: 'Amine K.', file: 'R-2026-009', socialWorker: 'I. Gharbi', nextMeeting: '06 Nov 2026', familyContact: 'Uncle · monthly visit', goal: 'Vocational certificate in electrical work' },
  { id: 40, name: 'Hamza J.', file: 'R-2026-040', socialWorker: 'I. Gharbi', nextMeeting: '12 Nov 2026', familyContact: 'Both parents · visits', goal: 'Rebuild family relationship' },
  { id: 22, name: 'Rayen T.', file: 'R-2026-022', socialWorker: 'M. Jlassi', nextMeeting: '05 Nov 2026', familyContact: 'Grandmother · weekly call', goal: 'Improve reading level' },
];

export const NOTE_TYPES = ['Individual meeting', 'Family contact', 'Coordination with staff', 'Reintegration plan'];

export const notes = {
  14: [
    { id: 2, date: '28 Oct', type: 'Individual meeting', author: 'I. Gharbi', text: 'Motivated by the carpentry workshop. Talked about school options after release.' },
    { id: 1, date: '20 Oct', type: 'Family contact', author: 'I. Gharbi', text: 'Phone call with the mother; she plans to visit next month.' },
  ],
  9: [{ id: 3, date: '25 Oct', type: 'Reintegration plan', author: 'I. Gharbi', text: 'Contacted a vocational center for a possible placement.' }],
  40: [],
  22: [{ id: 4, date: '26 Oct', type: 'Individual meeting', author: 'M. Jlassi', text: 'Discussed reading progress with his educator.' }],
};
