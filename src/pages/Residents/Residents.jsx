
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import PageHeader from '../../components/PageHeader.jsx';
import { api } from '../../api/client.js';
import ResidentList from './ResidentList.jsx';
import ResidentProfile from './ResidentProfile.jsx';
import './Residents.css';

export default function Residents() {
  const { user } = useAuth();

  const [residents, setResidents] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const canEdit = [
    ROLES.ADMIN,
    ROLES.SUPERVISOR
  ].includes(user.role);

  useEffect(() => {
    async function loadResidents() {
      try {
        setLoading(true);
        setError('');

        const result = await api('/residents');

        const records = result.data || [];

        setResidents(records);

        if (records.length > 0) {
          setSelectedId(records[0].id);
        }
      } catch (err) {
        console.error('Failed to load residents:', err);
        setError(err.message || 'Failed to load residents.');
      } finally {
        setLoading(false);
      }
    }

    loadResidents();
  }, []);

  const selected = residents.find(
    (resident) => resident.id === selectedId
  );

  return (
    <>
      <PageHeader
        title="Residents"
        subtitle={`${residents.length} residents`}
        actions={
          canEdit && (
            <Link
              to="/residents/new"
              className="btn btn--primary"
            >
              New resident record
            </Link>
          )
        }
      />

      <div className="content">
        {loading && (
          <p className="muted">Loading residents...</p>
        )}

        {error && (
          <p className="error">
            {error}
          </p>
        )}

        {!loading && !error && residents.length === 0 && (
          <p className="muted">
            No residents found in the database.
          </p>
        )}

        {!loading && !error && residents.length > 0 && (
          <div className="row">
            <ResidentList
              residents={residents}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            {selected && (
              <ResidentProfile
                key={selected.id}
                resident={selected}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}
