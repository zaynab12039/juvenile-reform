import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { LockIcon } from '../../components/Icons.jsx';
import ConsultationForm from './ConsultationForm.jsx';
import { accessLog as initialLog, consultations as initialConsultations, patient, treatments } from './mockData.js';
import './Medical.css';

const shortDate = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

export default function Medical() {
  const { user } = useAuth();
  const [consultations, setConsultations] = useState(initialConsultations);
  const [accessLog, setAccessLog] = useState(initialLog);

  const handleSave = ({ date, type, notes }) => {
    setConsultations((c) => [{ id: Date.now(), date: shortDate(date), type, doctor: user.name, summary: notes }, ...c]);
    // The real audit row is written by the backend; this only mirrors it on screen.
    setAccessLog((l) => [{ id: Date.now(), who: user.name, action: 'Added consultation', when: 'just now' }, ...l]);
  };

  return (
    <>
      <PageHeader title="Medical record" subtitle={`Residents › ${patient.name} › Medical`} />
      <div className="content">
        <div className="notice notice--danger" role="note">
          <LockIcon size={20} />
          <span><strong>Restricted record.</strong> Only medical staff can open it, and every view and change is written to the audit log.</span>
        </div>

        <section className="card patient">
          <div className="patient__who">
            <span className="avatar avatar--lg" aria-hidden="true">{patient.initials}</span>
            <div className="stack">
              <h2 style={{ fontSize: 20 }}>{patient.name}</h2>
              <span className="small muted">
                <span className="mono">{patient.file}</span> · born {patient.birthDate} · blood group {patient.bloodGroup}
              </span>
            </div>
          </div>
          <div className="patient__allergies">
            <span className="small muted">Allergies</span>
            {patient.allergies.map((a) => <StatusPill key={a} tone="warning">{a}</StatusPill>)}
            <button type="button" className="btn btn--sm">Edit</button>
          </div>
        </section>

        <div className="row">
          <section className="card consultations">
            <h2 style={{ fontSize: 17, marginBottom: 8 }}>Consultations</h2>
            {consultations.map((c) => (
              <div key={c.id} className="consultation">
                <span className="mono muted">{c.date}</span>
                <div className="stack" style={{ gap: 4 }}>
                  <strong style={{ fontSize: 14 }}>{c.type} · {c.doctor}</strong>
                  <span style={{ fontSize: 14, color: 'var(--ink-2)' }}>{c.summary}</span>
                </div>
              </div>
            ))}
          </section>
          <ConsultationForm onSave={handleSave} />
        </div>

        <div className="row">
          <section className="card treatments">
            <div className="card__head">
              <h2>Current treatments</h2>
              <button type="button" className="btn btn--sm">Add treatment</button>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 480 }}>
                <thead>
                  <tr>
                    <th scope="col">Treatment</th>
                    <th scope="col">Dose</th>
                    <th scope="col">Schedule</th>
                    <th scope="col">Until</th>
                  </tr>
                </thead>
                <tbody>
                  {treatments.map((t) => (
                    <tr key={t.id}>
                      <td style={{ fontWeight: 500 }}>{t.name}</td>
                      <td>{t.dose}</td>
                      <td>{t.schedule}</td>
                      <td className="mono muted">{t.until}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card access-log">
            <h2 style={{ fontSize: 17 }}>Who accessed this record</h2>
            {accessLog.map((x) => (
              <div key={x.id} className="access-row">
                <div className="stack">
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{x.who}</span>
                  <span className="muted" style={{ fontSize: 12 }}>{x.action}</span>
                </div>
                <span className="mono muted" style={{ flex: 'none' }}>{x.when}</span>
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
