
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import { LockIcon } from '../../components/Icons.jsx';

const TABS = [
  'Overview',
  'Education',
  'Workshops',
  'Points',
  'Incidents',
  'Social follow-up'
];

function Overview({ resident }) {
  const fields = [
    ['Resident ID', resident.id],
    ['Full name', resident.name],
    ['File number', resident.file_number],
    ['Initials', resident.initials || 'Not provided'],
    ['Department', resident.department || 'Not assigned'],
    [
      'Registration date',
      resident.created_at
        ? new Date(resident.created_at).toLocaleDateString()
        : 'Not available'
    ]
  ];

  return (
    <div className="grid-auto" style={{ '--min': '180px' }}>
      {fields.map(([label, value]) => (
        <div key={label} className="info-field">
          <span className="small muted" style={{ fontSize: 12 }}>
            {label}
          </span>
          <span>{value}</span>
        </div>
      ))}
    </div>
  );
}

export default function ResidentProfile({ resident }) {
  const { user } = useAuth();
  const [tab, setTab] = useState('Overview');

  const canSeeMedical = user.role === ROLES.MEDICAL;
  const canEdit = [
    ROLES.ADMIN,
    ROLES.SUPERVISOR
  ].includes(user.role);

  return (
    <section
      className="card resident-profile"
      aria-label="Resident profile"
    >
      <div className="profile-head">
        <div className="profile-head__who">
          <span className="avatar avatar--lg" aria-hidden="true">
            {resident.initials ||
              (resident.name || '?').slice(0, 2).toUpperCase()}
          </span>

          <div className="stack">
            <h2>{resident.name}</h2>

            <span className="small muted">
              <span className="mono">
                {resident.file_number}
              </span>
              {' · '}
              {resident.department || 'No department assigned'}
            </span>
          </div>
        </div>

        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8
        }}>
          {canEdit && (
            <Link
              to={`/residents/${resident.id}/edit`}
              className="btn"
            >
              Edit record
            </Link>
          )}

          <button
            type="button"
            className="btn btn--primary"
            disabled
            title="PDF report generation is not implemented yet"
          >
            Generate PDF report
          </button>
        </div>
      </div>

      <div
        className="tabs"
        role="tablist"
        aria-label="Profile sections"
      >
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
          <Link to="/medical" className="tab">
            Medical
          </Link>
        ) : (
          <button
            type="button"
            className="tab"
            disabled
            title="Medical staff only"
          >
            <LockIcon size={14} /> Medical · restricted
          </button>
        )}
      </div>

      <div className="profile-body" role="tabpanel">
        {tab === 'Overview' ? (
          <Overview resident={resident} />
        ) : (
          <p className="muted">
            The "{tab}" section is not connected yet.
          </p>
        )}
      </div>
    </section>
  );
}
