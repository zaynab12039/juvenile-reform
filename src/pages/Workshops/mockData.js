// Synthetic data. Replace with: api('/workshops'), api(`/sessions/${id}/attendance`).
// RFID scans are sent by the ESP32 to POST /api/iot/attendance (device API key),
// and this page refreshes the list (polling every few seconds is enough for the demo).

export const workshops = [
  { id: 1, name: 'Carpentry', schedule: 'Mon, Wed, Fri · 09:00 – 11:00', trainer: 'Nour S.', enrolled: 8, room: 'B1', reader: 'WS-02' },
  { id: 2, name: 'Electrical basics', schedule: 'Tue, Thu · 09:00 – 11:30', trainer: 'Nour S.', enrolled: 6, room: 'B2', reader: 'WS-03' },
  { id: 3, name: 'Cooking', schedule: 'Mon, Thu · 14:00 – 16:00', trainer: 'A. Mabrouk', enrolled: 7, room: 'C1', reader: 'WS-04' },
  { id: 4, name: 'IT basics', schedule: 'Wed, Fri · 14:00 – 15:30', trainer: 'A. Mabrouk', enrolled: 9, room: 'A3', reader: 'WS-05' },
];

export const attendance = [
  { id: 14, name: 'Youssef B.', file: 'R-2026-014', present: true, method: 'RFID', time: '08:57' },
  { id: 9, name: 'Amine K.', file: 'R-2026-009', present: true, method: 'RFID', time: '08:58' },
  { id: 31, name: 'Skander M.', file: 'R-2026-031', present: true, method: 'MANUAL', time: '09:25' },
  { id: 40, name: 'Hamza J.', file: 'R-2026-040', present: true, method: 'RFID', time: '09:01' },
  { id: 47, name: 'Wassim O.', file: 'R-2026-047', present: false, method: null, time: null },
  { id: 22, name: 'Rayen T.', file: 'R-2026-022', present: true, method: 'RFID', time: '08:59' },
  { id: 52, name: 'Omar H.', file: 'R-2026-052', present: false, method: null, time: null },
  { id: 55, name: 'Firas D.', file: 'R-2026-055', present: true, method: 'RFID', time: '09:02' },
];

export const skills = [
  { name: 'Measuring and marking', validated: 7 },
  { name: 'Safe tool handling', validated: 8 },
  { name: 'Basic joinery', validated: 4 },
  { name: 'Sanding and finishing', validated: 2 },
];
