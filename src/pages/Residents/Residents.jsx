import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import PageHeader from '../../components/PageHeader.jsx';
import ResidentList from './ResidentList.jsx';
import ResidentProfile from './ResidentProfile.jsx';
import { residents } from './mockData.js';
import './Residents.css';

export default function Residents() {
  const { user } = useAuth();
  const canEdit = [ROLES.ADMIN, ROLES.SUPERVISOR].includes(user.role);
  const [selectedId, setSelectedId] = useState(residents[0].id);
  const selected = residents.find((r) => r.id === selectedId) ?? residents[0];

  return (
    <>
      <PageHeader
        title="Residents"
        subtitle={`${residents.length} residents`}
        actions={canEdit && <Link to="/residents/new" className="btn btn--primary">New resident record</Link>}
      />
      <div className="content">
        <div className="row">
          <ResidentList residents={residents} selectedId={selected.id} onSelect={setSelectedId} />
          <ResidentProfile key={selected.id} resident={selected} />
        </div>
      </div>
    </>
  );
}
