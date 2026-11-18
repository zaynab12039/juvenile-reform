import { useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import StaffTab from './StaffTab.jsx';
import DepartmentsTab from './DepartmentsTab.jsx';
import { departments as initialDepartments, staff as initialStaff } from './mockData.js';

export default function Admin() {
  const [tab, setTab] = useState('staff');
  const [staff, setStaff] = useState(initialStaff);
  const [departments, setDepartments] = useState(initialDepartments);

  return (
    <>
      <PageHeader
        title="Staff and departments"
        subtitle={`${staff.filter((s) => s.active).length} active accounts · ${departments.length} departments`}
      />
      <div className="content">
        <div className="tabbar" role="tablist" aria-label="Administration">
          <button type="button" role="tab" aria-selected={tab === 'staff'} onClick={() => setTab('staff')}>Staff accounts</button>
          <button type="button" role="tab" aria-selected={tab === 'departments'} onClick={() => setTab('departments')}>Departments</button>
        </div>
        {tab === 'staff'
          ? <StaffTab staff={staff} setStaff={setStaff} departments={departments} />
          : <DepartmentsTab departments={departments} setDepartments={setDepartments} staff={staff} />}
      </div>
    </>
  );
}
