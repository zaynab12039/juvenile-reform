import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import AttendanceSheet from './AttendanceSheet.jsx';
import WorkshopSkills from './WorkshopSkills.jsx';
import WorkshopEnrollment from './WorkshopEnrollment.jsx';
import WorkshopForm from './WorkshopForm.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { api } from '../../api/client.js';
import './Workshops.css';

// Workshops (FR-10): the administrator and the supervisor manage workshops and enrollments;
// each trainer takes attendance and validates skills in their own workshops.
export default function Workshops() {
  const { user } = useAuth();
  const canManage = ['ADMIN', 'SUPERVISOR'].includes(user?.role);

  const [workshops, setWorkshops] = useState([]);
  const [readers, setReaders] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // null | { initial: workshop | null }
  const [actionError, setActionError] = useState('');

  const fetchWorkshops = useCallback(async (selectId) => {
    try {
      const data = await api('/workshops');
      setWorkshops(data);
      setSelectedId((current) => {
        const wanted = selectId ?? current;
        if (data.some((w) => w.id === wanted)) return wanted;
        return data[0]?.id ?? null;
      });
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load workshops.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchReaders = useCallback(() => {
    api('/workshops/readers').then(setReaders).catch(() => setReaders([]));
  }, []);

  useEffect(() => {
    fetchWorkshops();
    fetchReaders();
  }, [fetchWorkshops, fetchReaders]);

  const readerOf = (code) => readers.find((r) => r.reader_code === code);
  const selected = workshops.find((w) => w.id === selectedId);

  const remove = async () => {
    if (!window.confirm(`Delete the workshop ${selected.name}?`)) return;
    setActionError('');
    try {
      await api(`/workshops/${selected.id}`, { method: 'DELETE' });
      await fetchWorkshops(null);
    } catch (err) {
      setActionError(err.message);
    }
  };

  if (loading) return <div className="content"><p className="muted">Loading workshops…</p></div>;

  if (error) {
    return (
      <div className="content">
        <p className="notice notice--danger" role="alert">{error}</p>
        <button type="button" className="btn" onClick={() => fetchWorkshops()}>Retry</button>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Workshops"
        subtitle={`${workshops.length} workshops`}
        actions={canManage && (
          <button type="button" className="btn" onClick={() => { fetchReaders(); setForm({ initial: null }); }}>
            + New workshop
          </button>
        )}
      />

      <div className="content">
        <section aria-label="Workshops" className="grid-auto" style={{ '--min': '220px' }}>
          {workshops.map((w) => {
            const reader = readerOf(w.reader);
            return (
              <button
                key={w.id}
                type="button"
                className="workshop-card"
                aria-pressed={w.id === selectedId}
                onClick={() => { setSelectedId(w.id); setActionError(''); }}
              >
                <strong style={{ fontSize: 16 }}>{w.name}</strong>
                <span className="small muted">{w.schedule}</span>
                <span className="small muted">Trainer · {w.trainer || 'not assigned'}</span>
                <strong className="small">{w.enrolled} enrolled · room {w.room}</strong>
                <span className="small" style={{ marginTop: 6, color: reader?.status === 'ONLINE' ? '#16a34a' : '#dc2626' }}>
                  RFID · {w.reader || 'Not assigned'} · {reader?.status || 'UNKNOWN'}
                </span>
              </button>
            );
          })}
        </section>

        {selected ? (
          <>
            {canManage && (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <span className="small muted" style={{ marginRight: 'auto' }}>{selected.name}</span>
                {actionError && <span className="notice notice--danger" role="alert" style={{ margin: 0 }}>{actionError}</span>}
                <button type="button" className="btn" onClick={() => { fetchReaders(); setForm({ initial: selected }); }}>Edit workshop</button>
                <button type="button" className="btn" onClick={remove}>Delete</button>
              </div>
            )}
            <div className="row">
              <AttendanceSheet
                key={`attendance-${selected.id}-${selected.enrolled}`}
                workshop={selected}
                readerStatus={readerOf(selected.reader)?.status}
              />
              <div className="stack" style={{ flex: '1 1 300px', gap: 16 }}>
                <WorkshopEnrollment key={`enrollment-${selected.id}`} workshop={selected} onChanged={() => fetchWorkshops()} />
                <WorkshopSkills key={`skills-${selected.id}-${selected.enrolled}`} workshop={selected} />
              </div>
            </div>
          </>
        ) : (
          <p className="muted">No workshops available yet.</p>
        )}
      </div>

      {form && (
        <WorkshopForm
          initial={form.initial}
          readers={readers}
          onClose={() => setForm(null)}
          onSaved={(w) => { setForm(null); fetchWorkshops(w.id); }}
        />
      )}
    </>
  );
}
