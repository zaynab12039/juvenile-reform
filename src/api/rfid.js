
// Relative URL: the Vite dev server forwards /api to the backend (vite.config.js),
// so this works on any machine and any backend port.
const RFID_API_URL = '/api/rfid';

// Reusable request function for the RFID backend
async function rfidRequest(path, options = {}) {
  const response = await fetch(`${RFID_API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message || `RFID API error: ${response.status}`
    );
  }

  return data;
}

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
    body: JSON.stringify({ uid, resident_id }),
  });
}

// Activate or block an RFID card
export async function updateRfidCardStatus(id, status) {
  return rfidRequest(`/cards/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}


// Get residents for the RFID card registration form
export async function getRfidResidents() {
  const data = await rfidRequest('/residents');
  return data.residents;
}
