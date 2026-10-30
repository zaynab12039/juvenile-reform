// Synthetic data only — never put real medical information here.
// Replace with: api(`/residents/${id}/medical`) (the API must check the MEDICAL role
// and write an AuditLog row on every read and change).

export const patient = {
  initials: 'YB',
  name: 'Youssef B.',
  file: 'R-2026-014',
  birthDate: '04 May 2010',
  bloodGroup: 'A+',
  allergies: ['Penicillin', 'Peanuts'],
};

export const consultations = [
  { id: 3, date: '28 Oct', type: 'Follow-up', doctor: 'Dr. L. Ferchichi', summary: 'Wrist healing well after the sports injury. Light workshop activity allowed.' },
  { id: 2, date: '14 Oct', type: 'Injury', doctor: 'Dr. L. Ferchichi', summary: 'Sprained right wrist during football. Bandage applied, rest for 10 days.' },
  { id: 1, date: '12 Mar', type: 'Admission check-up', doctor: 'Dr. R. Ben Ali', summary: 'General health good. Vaccination record verified.' },
];

export const treatments = [
  { id: 1, name: 'Paracetamol', dose: '500 mg', schedule: 'If pain, max 3 per day', until: '05 Nov' },
  { id: 2, name: 'Wrist support', dose: '—', schedule: 'During workshop sessions', until: '15 Nov' },
];

export const accessLog = [
  { id: 4, who: 'Dr. L. Ferchichi', action: 'Opened record', when: '30 Oct 09:30' },
  { id: 3, who: 'Dr. L. Ferchichi', action: 'Added consultation', when: '28 Oct 11:02' },
  { id: 2, who: 'Nurse A. Kefi', action: 'Updated treatment', when: '20 Oct 16:45' },
  { id: 1, who: 'Dr. L. Ferchichi', action: 'Added consultation', when: '14 Oct 10:12' },
];
