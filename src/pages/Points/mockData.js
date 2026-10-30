// Synthetic data. Replace with: api('/point-rules'), api('/point-transactions?status=PENDING'), etc.

export const residentOptions = [
  { id: 14, label: 'Youssef B. · R-2026-014' },
  { id: 9, label: 'Amine K. · R-2026-009' },
  { id: 22, label: 'Rayen T. · R-2026-022' },
];

// Amounts come from the rule: staff never type a free amount.
export const pointRules = [
  { id: 1, type: 'AWARD', label: 'Class participation', points: 10 },
  { id: 2, type: 'AWARD', label: 'Workshop task completed', points: 15 },
  { id: 3, type: 'AWARD', label: 'Helping another resident', points: 20 },
  { id: 4, type: 'DEDUCTION', label: 'Late to workshop', points: -10 },
  { id: 5, type: 'DEDUCTION', label: 'Disrespectful language', points: -5 },
  { id: 6, type: 'DEDUCTION', label: 'Damage to equipment', points: -20 },
];

export const pendingDeductions = [
  { id: 101, resident: 'Youssef B. · R-2026-014', amount: -20, rule: 'Damage to equipment', reason: 'Broke a tool holder during the session', by: 'K. Haddad (Educator)', when: '2 h ago', status: 'PENDING' },
  { id: 102, resident: 'Skander M. · R-2026-031', amount: -10, rule: 'Late to workshop', reason: 'Arrived 25 minutes after the start', by: 'N. Saidi (Trainer)', when: '5 h ago', status: 'PENDING' },
  { id: 103, resident: 'Wassim O. · R-2026-047', amount: -5, rule: 'Disrespectful language', reason: 'Insulted another resident in class', by: 'S. Trabelsi (Educator)', when: 'Yesterday', status: 'PENDING' },
];

export const history = [
  { id: 1, date: '30 Oct', rule: 'Class participation', amount: 10, by: 'K. Haddad', approver: '—' },
  { id: 2, date: '29 Oct', rule: 'Workshop task completed', amount: 15, by: 'N. Saidi', approver: '—' },
  { id: 3, date: '27 Oct', rule: 'Late to workshop', amount: -10, by: 'N. Saidi', approver: 'Salma M.' },
  { id: 4, date: '25 Oct', rule: 'Helping another resident', amount: 20, by: 'S. Trabelsi', approver: '—' },
  { id: 5, date: '22 Oct', rule: 'Reward redeemed · Book of choice', amount: -60, by: 'Salma M.', approver: '—' },
];

export const levels = [
  { name: 'Bronze', min: 0, max: 199 },
  { name: 'Silver', min: 200, max: 299 },
  { name: 'Gold', min: 300, max: null },
];

export const rewards = [
  { id: 1, name: 'Extra recreation hour', desc: 'One additional hour of supervised sport or games.', cost: 40 },
  { id: 2, name: 'Extra phone call', desc: 'An additional call to family, within visiting rules.', cost: 50 },
  { id: 3, name: 'Book of choice', desc: 'A book chosen from the approved library list.', cost: 60 },
  { id: 4, name: 'Tournament place', desc: 'A place in the monthly football tournament.', cost: 80 },
];
