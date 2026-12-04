import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar.jsx';
import { AlertsProvider } from '../alerts/AlertsProvider.jsx';
import AlertBanner from '../alerts/AlertBanner.jsx';

export default function Layout() {
  const { pathname } = useLocation();
  return (
    <AlertsProvider>
      <div className="app">
        <Sidebar />
        <main className="main">
          {/* Live emergency alerts on every page, except the Alerts page which lists them itself. */}
          {pathname !== '/alerts' && <AlertBanner />}
          <Outlet />
        </main>
      </div>
    </AlertsProvider>
  );
}
