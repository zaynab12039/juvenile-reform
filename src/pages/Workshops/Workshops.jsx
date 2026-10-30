import { useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import AttendanceSheet from './AttendanceSheet.jsx';
import { skills, workshops } from './mockData.js';
import './Workshops.css';

export default function Workshops() {
  const [selectedId, setSelectedId] = useState(workshops[0].id);
  const selected = workshops.find((w) => w.id === selectedId);
  const groupSize = 8;

  return (
    <>
      <PageHeader
        title="Workshops"
        subtitle={`${workshops.length} workshops`}
        actions={<button type="button" className="btn">New workshop</button>}
      />
      <div className="content">
        <section aria-label="Workshops" className="grid-auto" style={{ '--min': '220px' }}>
          {workshops.map((w) => (
            <button
              key={w.id}
              type="button"
              className="workshop-card"
              aria-pressed={w.id === selectedId}
              onClick={() => setSelectedId(w.id)}
            >
              <strong style={{ fontSize: 16 }}>{w.name}</strong>
              <span className="small muted">{w.schedule}</span>
              <span className="small muted">Trainer · {w.trainer}</span>
              <strong className="small">{w.enrolled} enrolled · room {w.room}</strong>
            </button>
          ))}
        </section>

        <div className="row">
          {/* key resets the sheet when another workshop is selected */}
          <AttendanceSheet key={selected.id} workshop={selected} />

          <section className="card skills">
            <h2 style={{ fontSize: 17 }}>Skills in this workshop</h2>
            {skills.map((s) => (
              <div key={s.name} className="skill">
                <div className="skill__top">
                  <span style={{ fontWeight: 500 }}>{s.name}</span>
                  <span className="muted">{s.validated} / {groupSize} validated</span>
                </div>
                <ProgressBar value={s.validated} max={groupSize} label={`${s.name}: ${s.validated} of ${groupSize} validated`} />
              </div>
            ))}
            <button type="button" className="btn">Validate a skill</button>
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>
              Points for workshop tasks are awarded from the Points screen with a predefined rule.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
