
import { useEffect, useState } from 'react';

import {
  getRfidCards,
  getRfidAccessLogs,
  getRfidResidents,
  registerRfidCard,
  updateRfidCardStatus,
} from '../../api/rfid.js';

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

  async function loadData() {
    try {
      setError('');

      const [cardsData, logsData, residentsData] = await Promise.all([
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
  }

  useEffect(() => {
    loadData();
  }, []);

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

      await registerRfidCard(uid.trim(), Number(residentId));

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

  async function handleStatusChange(card) {
    const newStatus = card.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE';

    try {
      setUpdatingId(card.id);
      setError('');
      setSuccess('');

      await updateRfidCardStatus(card.id, newStatus);

      setCards((currentCards) =>
        currentCards.map((item) =>
          item.id === card.id ? { ...item, status: newStatus } : item
        )
      );

      setSuccess(`Card ${newStatus.toLowerCase()} successfully.`);
    } catch (err) {
      setError(err.message || 'Unable to update card status.');
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) {
    return (
      <main className="page">
        <p>Loading RFID data...</p>
      </main>
    );
  }

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <h1>RFID Access Management</h1>
          <p>Manage resident cards and monitor access activity.</p>
        </div>

        <button type="button" onClick={loadData}>
          Refresh
        </button>
      </header>

      {error && (
        <p role="alert" style={{ color: 'crimson' }}>
          {error}
        </p>
      )}

      {success && (
        <p role="status" style={{ color: 'green' }}>
          {success}
        </p>
      )}

      {/* REGISTER NEW RFID CARD */}
      <section>
        <h2>Register a New RFID Card</h2>

        <form onSubmit={handleRegister}>
          <div>
            <label htmlFor="rfid-uid">Card UID</label>
            <input
              id="rfid-uid"
              type="text"
              value={uid}
              onChange={(event) => setUid(event.target.value)}
              placeholder="Example: A1B2C3D4"
              required
            />
          </div>

          <div>
            <label htmlFor="rfid-resident">Select Resident</label>
            <select
              id="rfid-resident"
              value={residentId}
              onChange={(event) => setResidentId(event.target.value)}
              required
            >
              <option value="">Choose a resident</option>

              {residents.map((resident) => (
                <option key={resident.id} value={resident.id}>
                  {resident.name} ({resident.file_number})
                </option>
              ))}
            </select>
          </div>

          <button type="submit" disabled={registering}>
            {registering ? 'Registering...' : 'Register Card'}
          </button>
        </form>
      </section>

      {/* REGISTERED CARDS */}
      <section>
        <h2>Registered RFID Cards ({cards.length})</h2>

        {cards.length === 0 ? (
          <p>No RFID cards registered.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Card UID</th>
                  <th>Resident</th>
                  <th>File Number</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {cards.map((card) => (
                  <tr key={card.id}>
                    <td>{card.uid}</td>
                    <td>{card.resident_name || 'Unassigned'}</td>
                    <td>{card.file_number || '-'}</td>
                    <td>{card.status}</td>
                    <td>
                      <button
                        type="button"
                        disabled={updatingId === card.id}
                        onClick={() => handleStatusChange(card)}
                      >
                        {updatingId === card.id
                          ? 'Updating...'
                          : card.status === 'ACTIVE'
                            ? 'Block card'
                            : 'Activate card'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ACCESS HISTORY */}
      <section>
        <h2>Recent Access History ({logs.length})</h2>

        {logs.length === 0 ? (
          <p>No access records available.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Resident</th>
                  <th>Card UID</th>
                  <th>Reader</th>
                  <th>Result</th>
                  <th>Reason</th>
                </tr>
              </thead>

              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td>
                      {log.scanned_at
                        ? new Date(log.scanned_at).toLocaleString()
                        : '-'}
                    </td>
                    <td>{log.resident_name || 'Unknown card'}</td>
                    <td>{log.uid}</td>
                    <td>{log.reader_code || '-'}</td>
                    <td>{log.access_result}</td>
                    <td>{log.reason || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
