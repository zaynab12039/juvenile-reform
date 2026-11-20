
import { useCallback, useEffect, useState } from 'react';

import PageHeader from '../../components/PageHeader.jsx';
import StatusPill from '../../components/StatusPill.jsx';

import {
  getRfidCards,
  getRfidAccessLogs,
  getRfidResidents,
  registerRfidCard,
  updateRfidCardStatus,
} from '../../api/rfid.js';

import './RFID.css';

// ==========================================
// KPI CARD
// ==========================================

function KpiCard({ label, value, detail }) {
  return (
    <section className="card rfid-kpi">
      <span className="rfid-kpi__label">{label}</span>
      <strong className="rfid-kpi__value">{value}</strong>
      <span className="rfid-kpi__detail">{detail}</span>
    </section>
  );
}

// ==========================================
// DATE FORMAT
// ==========================================

function formatDate(value) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ==========================================
// RFID PAGE
// ==========================================

export default function RFID() {
  const [cards, setCards] = useState([]);
  const [logs, setLogs] = useState([]);
  const [residents, setResidents] = useState([]);

  const [uid, setUid] = useState('');
  const [residentId, setResidentId] = useState('');

  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // ==========================================
  // LOAD DATA FROM BACKEND
  // ==========================================

  const loadData = useCallback(async () => {
    try {
      setError('');

      const [cardsData, logsData, residentsData] =
        await Promise.all([
          getRfidCards(),
          getRfidAccessLogs(),
          getRfidResidents(),
        ]);

      setCards(cardsData || []);
      setLogs(logsData || []);
      setResidents(residentsData || []);
    } catch (err) {
      setError(err.message || 'Unable to load RFID data.');
    } finally {
      setLoading(false);
    }
  }, []);

  // ==========================================
  // INITIAL LOAD + AUTOMATIC REFRESH
  // ==========================================

  useEffect(() => {
    loadData();

    const intervalId = window.setInterval(() => {
      loadData();
    }, 5000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [loadData]);

  // ==========================================
  // REGISTER RFID CARD
  // ==========================================

  async function handleRegister(event) {
    event.preventDefault();

    if (!uid.trim() || !residentId) {
      setError('Please enter a card UID and select a resident.');
      return;
    }

    try {
      setRegistering(true);
      setError('');
      setSuccess('');

      await registerRfidCard(
        uid.trim(),
        Number(residentId)
      );

      setUid('');
      setResidentId('');

      setSuccess('RFID card registered successfully.');

      await loadData();
    } catch (err) {
      setError(err.message || 'Unable to register RFID card.');
    } finally {
      setRegistering(false);
    }
  }

  // ==========================================
  // ACTIVATE / BLOCK RFID CARD
  // ==========================================

  async function handleStatusChange(card) {
    const newStatus =
      card.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE';

    try {
      setUpdatingId(card.id);
      setError('');
      setSuccess('');

      await updateRfidCardStatus(card.id, newStatus);

      setCards((currentCards) =>
        currentCards.map((item) =>
          item.id === card.id
            ? { ...item, status: newStatus }
            : item
        )
      );

      setSuccess(
        `Card ${newStatus.toLowerCase()} successfully.`
      );
    } catch (err) {
      setError(err.message || 'Unable to update card status.');
    } finally {
      setUpdatingId(null);
    }
  }

  // ==========================================
  // STATISTICS
  // ==========================================

  const activeCards = cards.filter(
    (card) => card.status === 'ACTIVE'
  ).length;

  const blockedCards = cards.filter(
    (card) => card.status === 'BLOCKED'
  ).length;

  // ==========================================
  // PAGE DISPLAY
  // ==========================================

  return (
    <>
      <PageHeader
        title="RFID Access Management"
        subtitle="Card registration, access control and monitoring"
        actions={
          <button
            type="button"
            className="btn"
            onClick={loadData}
            disabled={loading}
          >
            ↻ Refresh
          </button>
        }
      />

      <div className="content rfid-content">
        <div className="rfid-page">

          {/* ERROR MESSAGE */}

          {error && (
            <div
              className="rfid-message rfid-message--error"
              role="alert"
            >
              {error}
            </div>
          )}

          {/* SUCCESS MESSAGE */}

          {success && (
            <div
              className="rfid-message rfid-message--success"
              role="status"
            >
              {success}
            </div>
          )}

          {/* ======================================
              RFID STATISTICS
          ====================================== */}

          <section
            className="grid-auto rfid-kpis"
            aria-label="RFID statistics"
          >
            <KpiCard
              label="Total registered cards"
              value={cards.length}
              detail="All registered RFID cards"
            />

            <KpiCard
              label="Active cards"
              value={activeCards}
              detail="Cards allowed to access"
            />

            <KpiCard
              label="Blocked cards"
              value={blockedCards}
              detail="Cards denied access"
            />

            <KpiCard
              label="Access records"
              value={logs.length}
              detail="Recorded access events"
            />
          </section>

          {/* ======================================
              REGISTER NEW RFID CARD
          ====================================== */}

          <section className="card rfid-section">
            <div className="card__head">
              <div className="stack">
                <h2>Register a new RFID card</h2>

                <span className="small muted">
                  Assign an RFID card to a resident
                </span>
              </div>

              <span className="pill pill--neutral">
                Card management
              </span>
            </div>

            <form
              className="rfid-form"
              onSubmit={handleRegister}
            >
              <label className="field">
                RFID card UID

                <input
                  type="text"
                  value={uid}
                  onChange={(event) =>
                    setUid(event.target.value)
                  }
                  placeholder="Example: A1B2C3D4"
                  required
                />
              </label>

              <label className="field">
                Select resident

                <select
                  value={residentId}
                  onChange={(event) =>
                    setResidentId(event.target.value)
                  }
                  required
                >
                  <option value="">
                    Choose a resident
                  </option>

                  {residents.map((resident) => (
                    <option
                      key={resident.id}
                      value={resident.id}
                    >
                      {resident.name ||
                        `Resident #${resident.id}`}
                    </option>
                  ))}
                </select>
              </label>

              <div className="rfid-form__action">
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={registering}
                >
                  {registering
                    ? 'Registering...'
                    : '+ Register card'}
                </button>
              </div>
            </form>
          </section>

          {/* ======================================
              REGISTERED RFID CARDS
          ====================================== */}

          <section className="card rfid-section">
            <div className="card__head">
              <div className="stack">
                <h2>Registered RFID cards</h2>

                <span className="small muted">
                  Manage resident cards and their access permissions
                </span>
              </div>

              <span className="pill pill--neutral">
                {cards.length} cards
              </span>
            </div>

            {loading ? (
              <div className="rfid-loading">
                Loading RFID cards...
              </div>
            ) : cards.length === 0 ? (
              <div className="rfid-empty">
                No RFID cards registered yet.
              </div>
            ) : (
              <div className="table-wrap">
                <table
                  className="table"
                  style={{ minWidth: 680 }}
                >
                  <thead>
                    <tr>
                      <th>Card UID</th>
                      <th>Resident</th>
                      <th>Status</th>
                      <th>Registered</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    {cards.map((card) => (
                      <tr key={card.id}>
                        <td className="rfid-card-uid">
                          {card.uid}
                        </td>

                        <td>
                          {card.resident_name || '—'}
                        </td>

                        <td>
                          <StatusPill
                            tone={
                              card.status === 'ACTIVE'
                                ? 'success'
                                : 'danger'
                            }
                          >
                            {card.status}
                          </StatusPill>
                        </td>

                        <td className="small muted">
                          {formatDate(card.created_at)}
                        </td>

                        <td>
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() =>
                              handleStatusChange(card)
                            }
                            disabled={updatingId === card.id}
                          >
                            {updatingId === card.id
                              ? 'Updating...'
                              : card.status === 'ACTIVE'
                                ? 'Block'
                                : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* ======================================
              RFID ACCESS HISTORY
          ====================================== */}

          <section className="card rfid-section">
            <div className="card__head">
              <div className="stack">
                <h2>Recent access history</h2>

                <span className="small muted">
                  Monitor recent RFID access attempts
                </span>
              </div>

              <span className="pill pill--neutral">
                {logs.length} records
              </span>
            </div>

            {loading ? (
              <div className="rfid-loading">
                Loading access history...
              </div>
            ) : logs.length === 0 ? (
              <div className="rfid-empty">
                No access records available yet.
              </div>
            ) : (
              <div className="table-wrap">
                <table
                  className="table"
                  style={{ minWidth: 680 }}
                >
                  <thead>
                    <tr>
                      <th>Date and time</th>
                      <th>Card UID</th>
                      <th>Resident</th>
                      <th>Reader / Department</th>
                      <th>Result</th>
                    </tr>
                  </thead>

                  <tbody>
                    {logs.map((log) => {
                      // Correct field returned by backend
                      const granted =
                        log.access_result === 'GRANTED';

                      return (
                        <tr key={log.id}>
                          {/* Scan date */}
                          <td className="small muted">
                            {formatDate(log.scanned_at)}
                          </td>

                          {/* RFID UID */}
                          <td className="rfid-card-uid">
                            {log.uid || '—'}
                          </td>

                          {/* Resident */}
                          <td>
                            {log.resident_name || 'Unknown'}
                          </td>

                          {/* RFID reader */}
                          <td>
                            {log.device_name ||
                              log.reader_code ||
                              '—'}
                          </td>

                          {/* Access decision */}
                          <td>
                            <span
                              className={`rfid-history-status ${
                                granted
                                  ? 'rfid-history-status--granted'
                                  : 'rfid-history-status--denied'
                              }`}
                            >
                              {granted
                                ? 'GRANTED'
                                : 'DENIED'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

        </div>
      </div>
    </>
  );
}
