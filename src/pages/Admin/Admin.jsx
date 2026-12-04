import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import StaffTab from './StaffTab.jsx';
import DepartmentsTab from './DepartmentsTab.jsx';
import { api } from '../../api/client.js';

// FR-05 / US-02 / US-03: departments and staff accounts, for the administrator and the supervisor.
// API: workshops-backend/routes/staff.js

export default function Admin() {
  const [tab, setTab] = useState('staff');
  const [staff, setStaff] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [types, setTypes] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([api('/staff'), api('/departments')]);
      setStaff(s.staff);
      setDepartments(d.departments);
      setTypes(d.types);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const activeCount = staff ? staff.filter((s) => s.active).length : 0;

  return (
    <>
      <PageHeader
        title="Staff and departments"
        subtitle={staff ? `${activeCount} active accounts · ${departments.length} departments` : 'Loading…'}
      />
      <div className="content">
        <div className="tabbar" role="tablist" aria-label="Administration">
          <button type="button" role="tab" aria-selected={tab === 'staff'} onClick={() => setTab('staff')}>Staff accounts</button>
          <button type="button" role="tab" aria-selected={tab === 'departments'} onClick={() => setTab('departments')}>Departments</button>
        </div>
        {error && <p className="notice notice--danger" role="alert">{error}</p>}
        {staff && (tab === 'staff'
          ? <StaffTab staff={staff} departments={departments} reload={load} />
          : <DepartmentsTab departments={departments} types={types} staff={staff} reload={load} />)}
      </div>
    </>
  );
}
