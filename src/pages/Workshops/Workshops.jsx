
import { useState, useEffect } from 'react';
import PageHeader from '../../components/PageHeader.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import AttendanceSheet from './AttendanceSheet.jsx';
import { skills } from './mockData.js';
import './Workshops.css';

// Relative URL: the Vite dev server forwards /api to the backend (vite.config.js).
const API_URL = '/api/workshops';
const READERS_API_URL = `${API_URL}/readers`;

export default function Workshops() {
  const [workshops, setWorkshops] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  // RFID readers
  const [readers, setReaders] = useState([]);
  const [readersLoading, setReadersLoading] = useState(true);
  const [readersError, setReadersError] = useState('');

  // Loading and errors
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form states
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [formData, setFormData] = useState({
    name: '',
    schedule: '',
    trainer: '',
    room: '',
    reader_code: ''
  });

  const groupSize = 8;

  // ==========================================
  // FETCH WORKSHOPS
  // ==========================================

  const fetchWorkshops = async () => {
    try {
      setLoading(true);
      setError('');

      const response = await fetch(API_URL);

      if (!response.ok) {
        throw new Error('Failed to retrieve workshops');
      }

      const data = await response.json();

      setWorkshops(data);

      setSelectedId(currentId => {
        if (data.some(w => w.id === currentId)) {
          return currentId;
        }

        return data.length > 0 ? data[0].id : null;
      });

    } catch (err) {
      console.error('Workshops API error:', err);
      setError('Unable to load workshops. Please check your backend.');
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // FETCH RFID READERS
  // ==========================================

  const fetchReaders = async () => {
    try {
      setReadersLoading(true);
      setReadersError('');

      const response = await fetch(READERS_API_URL);

      if (!response.ok) {
        throw new Error('Failed to retrieve RFID readers');
      }

      const data = await response.json();

      setReaders(data);

    } catch (err) {
      console.error('RFID Readers API error:', err);
      setReadersError('Unable to load RFID readers.');
    } finally {
      setReadersLoading(false);
    }
  };

  // ==========================================
  // INITIAL DATA LOADING
  // ==========================================

  useEffect(() => {
    fetchWorkshops();
    fetchReaders();
  }, []);

  // ==========================================
  // FIND WORKSHOP RFID READER
  // ==========================================

  const getWorkshopReader = (readerCode) => {
    return readers.find(
      reader => reader.reader_code === readerCode
    );
  };

  // ==========================================
  // HANDLE FORM INPUTS
  // ==========================================

  const handleInputChange = (e) => {
    const { name, value } = e.target;

    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  // ==========================================
  // CREATE WORKSHOP
  // ==========================================

  const handleCreateWorkshop = async (e) => {
    e.preventDefault();

    setSaving(true);
    setFormError('');

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(formData)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Failed to create workshop');
      }

      setFormData({
        name: '',
        schedule: '',
        trainer: '',
        room: '',
        reader_code: ''
      });

      setShowForm(false);

      await fetchWorkshops();

      setSelectedId(data.workshop.id);

    } catch (err) {
      console.error('Create workshop error:', err);
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  // ==========================================
  // SELECTED WORKSHOP
  // ==========================================

  const selected = workshops.find(
    w => w.id === selectedId
  );

  // ==========================================
  // LOADING STATE
  // ==========================================

  if (loading) {
    return (
      <div className="content">
        Loading workshops...
      </div>
    );
  }

  // ==========================================
  // ERROR STATE
  // ==========================================

  if (error) {
    return (
      <div className="content">
        <p>{error}</p>

        <button
          type="button"
          className="btn"
          onClick={fetchWorkshops}
        >
          Retry
        </button>
      </div>
    );
  }

  // ==========================================
  // MAIN INTERFACE
  // ==========================================

  return (
    <>
      <PageHeader
        title="Workshops"
        subtitle={`${workshops.length} workshops`}
        actions={
          <button
            type="button"
            className="btn"
            onClick={() => {
              setShowForm(true);
              setFormError('');
              fetchReaders();
            }}
          >
            + New workshop
          </button>
        }
      />

      <div className="content">

        {/* CREATE WORKSHOP FORM */}

        {showForm && (
          <section
            className="card"
            style={{ marginBottom: 24, padding: 24 }}
          >
            <h2 style={{ fontSize: 20, marginTop: 0 }}>
              Create New Workshop
            </h2>

            <form onSubmit={handleCreateWorkshop}>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 18
                }}
              >

                <label>
                  <span className="small muted">
                    Workshop name
                  </span>

                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    placeholder="e.g. Carpentry"
                    required
                    maxLength={100}
                    style={{
                      width: '100%',
                      padding: 10,
                      marginTop: 6
                    }}
                  />
                </label>

                <label>
                  <span className="small muted">
                    Schedule
                  </span>

                  <input
                    type="text"
                    name="schedule"
                    value={formData.schedule}
                    onChange={handleInputChange}
                    placeholder="Mon, Wed · 09:00 – 11:00"
                    required
                    style={{
                      width: '100%',
                      padding: 10,
                      marginTop: 6
                    }}
                  />
                </label>

                <label>
                  <span className="small muted">
                    Trainer
                  </span>

                  <input
                    type="text"
                    name="trainer"
                    value={formData.trainer}
                    onChange={handleInputChange}
                    placeholder="Trainer name"
                    required
                    maxLength={100}
                    style={{
                      width: '100%',
                      padding: 10,
                      marginTop: 6
                    }}
                  />
                </label>

                <label>
                  <span className="small muted">
                    Room
                  </span>

                  <input
                    type="text"
                    name="room"
                    value={formData.room}
                    onChange={handleInputChange}
                    placeholder="e.g. B1"
                    required
                    maxLength={50}
                    style={{
                      width: '100%',
                      padding: 10,
                      marginTop: 6
                    }}
                  />
                </label>

                {/* RFID READER DROPDOWN */}

                <label>
                  <span className="small muted">
                    RFID Reader
                  </span>

                  <select
                    name="reader_code"
                    value={formData.reader_code}
                    onChange={handleInputChange}
                    required
                    disabled={
                      readersLoading ||
                      readersError !== '' ||
                      readers.length === 0
                    }
                    style={{
                      width: '100%',
                      padding: 10,
                      marginTop: 6
                    }}
                  >
                    <option value="">
                      {readersLoading
                        ? 'Loading RFID readers...'
                        : readersError
                          ? 'Unable to load readers'
                          : readers.length === 0
                            ? 'No readers available'
                            : 'Select an RFID reader'}
                    </option>

                    {readers.map(reader => (
                      <option
                        key={reader.id}
                        value={reader.reader_code}
                      >
                        {reader.reader_code} - {reader.device_name}
                        {' '}({reader.status})
                      </option>
                    ))}
                  </select>

                  {readersError && (
                    <p style={{
                      color: '#dc2626',
                      fontSize: 12,
                      marginTop: 6
                    }}>
                      {readersError}
                    </p>
                  )}

                </label>

              </div>

              {formError && (
                <p style={{ color: '#dc2626', marginTop: 16 }}>
                  {formError}
                </p>
              )}

              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  marginTop: 24
                }}
              >
                <button
                  type="submit"
                  className="btn"
                  disabled={
                    saving ||
                    readersLoading ||
                    readersError !== '' ||
                    readers.length === 0
                  }
                >
                  {saving ? 'Saving...' : 'Save Workshop'}
                </button>

                <button
                  type="button"
                  className="btn"
                  disabled={saving}
                  onClick={() => {
                    setShowForm(false);
                    setFormError('');
                  }}
                >
                  Cancel
                </button>
              </div>

            </form>
          </section>
        )}

        {/* WORKSHOP CARDS */}

        <section
          aria-label="Workshops"
          className="grid-auto"
          style={{ '--min': '220px' }}
        >
          {workshops.map(w => {
            const reader = getWorkshopReader(w.reader);

            return (
              <button
                key={w.id}
                type="button"
                className="workshop-card"
                aria-pressed={w.id === selectedId}
                onClick={() => setSelectedId(w.id)}
              >
                <strong style={{ fontSize: 16 }}>
                  {w.name}
                </strong>

                <span className="small muted">
                  {w.schedule}
                </span>

                <span className="small muted">
                  Trainer · {w.trainer}
                </span>

                <strong className="small">
                  {w.enrolled} enrolled · room {w.room}
                </strong>

                <span
                  className="small"
                  style={{
                    marginTop: 6,
                    color: reader?.status === 'ONLINE'
                      ? '#16a34a'
                      : '#dc2626'
                  }}
                >
                  RFID · {w.reader || 'Not assigned'} ·{' '}
                  {reader?.status || 'UNKNOWN'}
                </span>

              </button>
            );
          })}
        </section>

        {/* WORKSHOP DETAILS */}

        {selected ? (
          <div className="row">

            <AttendanceSheet
              key={selected.id}
              workshop={selected}
            />

            <section className="card skills">

              <h2 style={{ fontSize: 17 }}>
                Skills in this workshop
              </h2>

              {skills.map(s => (
                <div key={s.name} className="skill">

                  <div className="skill__top">
                    <span style={{ fontWeight: 500 }}>
                      {s.name}
                    </span>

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

              <p
                className="muted"
                style={{ margin: 0, fontSize: 12 }}
              >
                Points for workshop tasks are awarded from the
                Points screen with a predefined rule.
              </p>

            </section>

          </div>
        ) : (
          <p className="muted">
            No workshops available yet.
          </p>
        )}

      </div>
    </>
  );
}
