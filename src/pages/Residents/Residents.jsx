import { useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import ResidentList from './ResidentList.jsx';
import ResidentProfile from './ResidentProfile.jsx';
import { residents } from './mockData.js';
import './Residents.css';

export default function Residents() {
  const [selectedId, setSelectedId] = useState(residents[0].id);
  const selected = residents.find((r) => r.id === selectedId) ?? residents[0];

  return (
    <>
      <PageHeader
        title="Residents"
        subtitle={`${residents.length} residents`}
        actions={<button type="button" className="btn btn--primary">New resident record</button>}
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
