import { api, getAccessToken, refreshSession } from './client.js';

export const ALERT_TYPES = {
  MEDICAL: 'Medical emergency',
  FIGHT: 'Fight',
  SELF_HARM: 'Self-harm risk',
  ESCAPE: 'Escape attempt',
  FIRE: 'Fire',
  SMOKE: 'Smoke detected',
  TEMPERATURE: 'High temperature',
  PANIC: 'Panic button',
  OTHER: 'Other',
};

export const SEVERITIES = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' };

// Roles that watch alerts, and roles that acknowledge and close them (same as the API).
export const WATCHERS = ['MEDICAL', 'SUPERVISOR', 'SUPERVISION', 'ADMIN'];
export const RESPONDERS = ['MEDICAL', 'SUPERVISOR', 'ADMIN'];

export const listAlerts = (status = 'active') => api(`/alerts?status=${status}`).then((d) => d.alerts);
export const raiseAlert = (body) => api('/alerts', { method: 'POST', body }).then((d) => d.alert);
export const acknowledgeAlert = (id) => api(`/alerts/${id}/acknowledge`, { method: 'POST' }).then((d) => d.alert);
export const closeAlert = (id, notes) => api(`/alerts/${id}/close`, { method: 'POST', body: { notes } }).then((d) => d.alert);

// Opens the live stream and calls onEvent(type, alert) for each event.
// EventSource cannot send the Authorization header, so the stream is read with fetch.
// Reconnects after an error (with a fresh token if it expired). Returns a stop function.
export function subscribeAlerts(onEvent, onStatus = () => {}) {
  let stopped = false;
  let controller = null;
  let retryTimer = null;

  const connect = async () => {
    if (stopped) return;
    controller = new AbortController();
    try {
      let res = await fetch('/api/alerts/stream', {
        headers: { Authorization: `Bearer ${getAccessToken()}` },
        signal: controller.signal,
      });
      if (res.status === 401 && (await refreshSession())) {
        res = await fetch('/api/alerts/stream', {
          headers: { Authorization: `Bearer ${getAccessToken()}` },
          signal: controller.signal,
        });
      }
      if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
      onStatus('live');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let end;
        while ((end = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const event = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (event && data && event !== 'ready') onEvent(event, JSON.parse(data));
          if (event === 'ready') onEvent('ready', null);
        }
      }
    } catch (error) {
      if (stopped || error.name === 'AbortError') return;
    }
    if (!stopped) {
      onStatus('reconnecting');
      retryTimer = setTimeout(connect, 3000);
    }
  };

  connect();
  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    controller?.abort();
  };
}

// Short two-tone siren with the Web Audio API (no sound file needed).
let audioContext = null;
export function playAlarm(urgent = false) {
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();
    const now = audioContext.currentTime;
    const tones = urgent ? [880, 660, 880, 660] : [880, 660];
    tones.forEach((freq, i) => {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.25);
      gain.gain.exponentialRampToValueAtTime(0.15, now + i * 0.25 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.25 + 0.22);
      osc.connect(gain).connect(audioContext.destination);
      osc.start(now + i * 0.25);
      osc.stop(now + i * 0.25 + 0.24);
    });
  } catch {
    // No audio available: the banner is still shown.
  }
}

export function timeAgo(iso) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
