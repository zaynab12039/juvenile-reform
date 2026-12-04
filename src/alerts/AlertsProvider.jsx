import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { WATCHERS, listAlerts, playAlarm, subscribeAlerts } from '../api/alerts.js';

const AlertsContext = createContext(null);

// The administrator is the backup: alerts reach them only once escalated twice (FR-17).
export function concernsRole(alert, role) {
  if (alert.status === 'CLOSED') return false;
  if (role === 'ADMIN') return alert.escalationLevel >= 2;
  return true;
}

// Keeps the open alerts live for the roles that watch them, and rings while one is unacknowledged.
export function AlertsProvider({ children }) {
  const { user } = useAuth();
  const watching = WATCHERS.includes(user.role);
  const [alerts, setAlerts] = useState([]);
  const [live, setLive] = useState('connecting');
  const [muted, setMuted] = useState(false);
  const [version, setVersion] = useState(0); // bumps on every event, so pages can reload history
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const reload = useCallback(async () => {
    try {
      setAlerts(await listAlerts('active'));
    } catch {
      // The banner keeps the last known list; the stream retries on its own.
    }
  }, []);

  useEffect(() => {
    if (!watching) return undefined;
    reload();
    return subscribeAlerts((event, alert) => {
      if (event === 'ready') {
        reload(); // catch up on anything missed while disconnected
        return;
      }
      setVersion((v) => v + 1);
      setAlerts((current) => {
        const others = current.filter((a) => a.id !== alert.id);
        return alert.status === 'CLOSED' ? others : [alert, ...others].sort((a, b) => b.raisedAt.localeCompare(a.raisedAt));
      });
      if ((event === 'raised' || event === 'escalated') && concernsRole(alert, user.role) && !mutedRef.current) {
        playAlarm(event === 'escalated');
      }
    }, setLive);
  }, [watching, reload, user.role]);

  // Ring again every 5 s while an alert that concerns this role is still OPEN.
  const ringing = alerts.some((a) => a.status === 'OPEN' && concernsRole(a, user.role));
  const urgent = alerts.some((a) => a.status === 'OPEN' && a.escalationLevel > 0 && concernsRole(a, user.role));
  useEffect(() => {
    if (!ringing || muted) return undefined;
    const timer = setInterval(() => playAlarm(urgent), 5000);
    return () => clearInterval(timer);
  }, [ringing, urgent, muted]);

  const replace = useCallback((alert) => {
    setAlerts((current) => {
      const others = current.filter((a) => a.id !== alert.id);
      return alert.status === 'CLOSED' ? others : [alert, ...others].sort((a, b) => b.raisedAt.localeCompare(a.raisedAt));
    });
    setVersion((v) => v + 1);
  }, []);

  const value = useMemo(
    () => ({ watching, alerts, live, muted, setMuted, ringing, version, replace, reload }),
    [watching, alerts, live, muted, ringing, version, replace, reload]
  );
  return <AlertsContext.Provider value={value}>{children}</AlertsContext.Provider>;
}

export function useAlerts() {
  return useContext(AlertsContext);
}
