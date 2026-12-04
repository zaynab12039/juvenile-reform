
import { api } from './client.js';

// Signed-in requests (Bearer token, refresh on expiry) to /api/rfid.
const rfidRequest = (path, options = {}) => api(`/rfid${path}`, options);

// Get all registered RFID cards
export async function getRfidCards() {
  const data = await rfidRequest('/cards');
  return data.cards;
}

// Get RFID access history
export async function getRfidAccessLogs() {
  const data = await rfidRequest('/access-logs');
  return data.logs;
}

// Register a new RFID card
export async function registerRfidCard(uid, resident_id) {
  return rfidRequest('/cards', {
    method: 'POST',
    body: { uid, resident_id },
  });
}

// Activate or block an RFID card
export async function updateRfidCardStatus(id, status) {
  return rfidRequest(`/cards/${id}/status`, {
    method: 'PATCH',
    body: { status },
  });
}


// Get residents for the RFID card registration form
export async function getRfidResidents() {
  const data = await rfidRequest('/residents');
  return data.residents;
}
