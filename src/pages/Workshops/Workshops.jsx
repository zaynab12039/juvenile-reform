
import { useEffect, useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import { api } from '../../api/client.js';
import { skills } from './mockData.js';
import './Workshops.css';

export default function Workshops() {
  const [workshops, setWorkshops] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const groupSize = 8;

  useEffect(() => {
    async function loadWorkshops() {
      try {
        setLoading(true);
        setError('');

        const result = await api('/workshops');
        const data = Array.isArray(result) ? result : result.data;

        setWorkshops(data || []);

        if (data?.length > 0) {
          setSelectedId(data[0].id);
        }
      } catch (err) {
        setError(err.message || 'Could not load workshops.');
      } finally {
        setLoading(false);
      }
    }

    loadWorkshops();
  }, []);

  return (
    <>
      <PageHeader
        title="Workshops"
        subtitle={`${workshops.length} workshops`}
        actions={
          <button type="button" className="btn">
            New workshop
          </button>
        }
      />

      <div className="content">
        {loading && <p>Loading workshops...</p>}

        {error && <p className="error">{error}</p>}

        {!loading && !error && workshops.length === 0 && (
          <p>No workshops found.</p>
        )}

        {!loading && !error && workshops.length > 0 && (
          <section
            aria-label="Workshops"
            className="grid-auto"
            style={{ '--min': '220px' }}
          >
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
                <span className="small muted">
                  Trainer · {w.trainer}
                </span>
                <strong className="small">
                  {w.enrolled} enrolled · room {w.room}
                </strong>
              </button>
            ))}
          </section>
        )}

        <section className="card skills">
          <h2 style={{ fontSize: 17 }}>Skills in this workshop</h2>

          {skills.map((s) => (
            <div key={s.name} className="skill">
              <div className="skill__top">
                <span style={{ fontWeight: 500 }}>{s.name}</span>
                <span className="muted">
                  {s.validated} / {groupSize} validated
                </span>
              </div>

              <ProgressBar
                value={s.validated}
                max={groupSize}
                label={`${s.name}: ${s.validated} of ${groupSize} validated`}
              />
            </div>
          ))}

          <button type="button" className="btn">
            Validate a skill
          </button>

          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            Points for workshop tasks are awarded from the Points screen
            with a predefined rule.
          </p>
        </section>
      </div>
    </>
  );
}
