// Synthetic data. Replace with: api('/incidents'), api('/incidents', { method: 'POST' }), etc.

export const residentOptions = [
  { id: 14, label: 'Youssef B. · R-2026-014' },
  { id: 9, label: 'Amine K. · R-2026-009' },
  { id: 22, label: 'Rayen T. · R-2026-022' },
  { id: 31, label: 'Skander M. · R-2026-031' },
  { id: 47, label: 'Wassim O. · R-2026-047' },
];

export const LOCATIONS = ['Carpentry workshop', 'Classroom A', 'Dining hall', 'Courtyard', 'Dormitory B'];
export const SEVERITIES = ['Low', 'Medium', 'High'];

export const incidents = [
  { id: 1043, date: '29 Oct 2026 · 10:20', resident: 'Skander M. · R-2026-031', location: 'Carpentry workshop', severity: 'Medium', status: 'OPEN', reportedBy: 'F. Zitouni', description: 'Argument with another resident over a tool; separated by staff, no injury.', followUp: [] },
  { id: 1042, date: '27 Oct 2026 · 16:05', resident: 'Wassim O. · R-2026-047', location: 'Courtyard', severity: 'Low', status: 'UNDER_REVIEW', reportedBy: 'F. Zitouni', description: 'Refused to return inside after recreation time.', followUp: [{ by: 'Salma M.', when: '28 Oct', text: 'Talked with the resident; social worker informed.' }] },
  { id: 1039, date: '21 Oct 2026 · 13:40', resident: 'Youssef B. · R-2026-014', location: 'Dining hall', severity: 'High', status: 'CLOSED', reportedBy: 'N. Saidi', description: 'Pushed another resident; minor scratch treated by the nurse.', followUp: [{ by: 'Salma M.', when: '22 Oct', text: 'Meeting held with both residents; case closed.' }] },
];

export const STATUS = {
  OPEN: { label: 'Open', tone: 'warning' },
  UNDER_REVIEW: { label: 'Under review', tone: 'neutral' },
  CLOSED: { label: 'Closed', tone: 'success' },
};
