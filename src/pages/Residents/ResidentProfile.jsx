import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import { LockIcon } from '../../components/Icons.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import { latestNotes, weekSummary } from './mockData.js';

const TABS = ['Overview', 'Education', 'Workshops', 'Points', 'Incidents', 'Social follow-up'];

function Overview({ resident }) {
  const fields = [
    ['Date of birth', resident.birthDate],
    ['Admission date', resident.admitted],
    ['Department', resident.dept],
    ['Assigned educator', resident.educator],
    ['Social worker', resident.socialWorker],
    ['Main workshop', resident.workshop],
  ];
  const remaining = resident.nextLevelAt - resident.points;

  return (
    <>
      <div className="grid-auto" style={{ '--min': '180px' }}>
        {fields.map(([label, value]) => (
          <div key={label} className="info-field">
            <span className="small muted" style={{ fontSize: 12 }}>{label}</span>
            <span>{value}</span>
          </div>
        ))}
      </div>

      <div className="grid-auto" style={{ '--min': '240px' }}>
        <div className="mini-card">
          <span className="small muted">Points balance</span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 32, fontWeight: 600 }}>{resident.points}</span>
            <span className="muted" style={{ fontSize: 14 }}>pts · {resident.level} level</span>
          </div>
          <ProgressBar value={resident.points} max={resident.nextLevelAt} label="Progress to next level" />
          <span className="muted" style={{ fontSize: 12 }}>
            {remaining} pts to the next level ({resident.nextLevelAt} pts)
          </span>
          <Link to="/points" style={{ fontSize: 14, fontWeight: 500 }}>Open points history</Link>
        </div>
        <div className="mini-card">
          <span className="small muted">This week</span>
          {weekSummary.map((w) => (
            <div key={w.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
              <span>{w.label}</span>
              <strong>{w.value}</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="stack" style={{ gap: 8 }}>
        <h3 style={{ fontSize: 15 }}>Latest notes</h3>
        {latestNotes.map((n) => (
          <div key={n.id} className="note">
            <span className="muted" style={{ fontSize: 12 }}>{n.meta}</span>
            <span>{n.text}</span>
          </div>
        ))}
      </div>
    </>
  );
}

export default function ResidentProfile({ resident }) {
  const { user } = useAuth();
  const [tab, setTab] = useState('Overview');
  const canSeeMedical = user.role === ROLES.MEDICAL;
  const canEdit = [ROLES.ADMIN, ROLES.SUPERVISOR].includes(user.role);

  return (
    <section className="card resident-profile" aria-label="Resident profile">
      <div className="profile-head">
        <div className="profile-head__who">
          <span className="avatar avatar--lg" aria-hidden="true">{resident.initials}</span>
          <div className="stack">
            <h2>{resident.name}</h2>
            <span className="small muted">
              <span className="mono">{resident.file}</span> · Admitted {resident.admitted} · {resident.dept}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {canEdit && <Link to={`/residents/${resident.id}/edit`} className="btn">Edit record</Link>}
          {/* TODO: call api(`/residents/${resident.id}/report`) and download the PDF */}
          <button type="button" className="btn btn--primary">Generate PDF report</button>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Profile sections">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            className="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
        {canSeeMedical ? (
          <Link to="/medical" className="tab">Medical</Link>
        ) : (
          <button type="button" className="tab" disabled title="Medical staff only">
            <LockIcon size={14} /> Medical · restricted
          </button>
        )}
      </div>

      <div className="profile-body" role="tabpanel">
        {tab === 'Overview' ? (
          <Overview resident={resident} />
        ) : (
          <p className="muted">The “{tab}” section goes here.</p>
        )}
      </div>
    </section>
  );
}
