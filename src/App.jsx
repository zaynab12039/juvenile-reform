import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import { NAV_ITEMS, firstPathFor } from './config/navigation.js';

import Login from './pages/Login/Login.jsx';
import Welcome from './pages/Login/Welcome.jsx';
import Dashboard from './pages/Dashboard/Dashboard.jsx';
import Residents from './pages/Residents/Residents.jsx';
import ResidentForm from './pages/ResidentForm/ResidentForm.jsx';
import Education from './pages/Education/Education.jsx';
import Workshops from './pages/Workshops/Workshops.jsx';
import Points from './pages/Points/Points.jsx';
import Incidents from './pages/Incidents/Incidents.jsx';
import SocialFollowUp from './pages/SocialFollowUp/SocialFollowUp.jsx';
import Risk from './pages/Risk/Risk.jsx';
import Medical from './pages/Medical/Medical.jsx';
import Reports from './pages/Reports/Reports.jsx';
import Admin from './pages/Admin/Admin.jsx';
import AuditLog from './pages/AuditLog/AuditLog.jsx';
import RFID from './pages/RFID/RFID.jsx';
import Alerts from './pages/Alerts/Alerts.jsx';
import FamilyPortal from './pages/Family/FamilyPortal.jsx';
import FamilyAccess from './pages/Family/FamilyAccess.jsx';

const PAGES = {
  dashboard: Dashboard,
  residents: Residents,
  residentForm: ResidentForm,
  education: Education,
  workshops: Workshops,
  points: Points,
  incidents: Incidents,
  social: SocialFollowUp,
  risk: Risk,
  medical: Medical,
  reports: Reports,
  admin: Admin,
  audit: AuditLog,
  rfid: RFID,
  alerts: Alerts,
  family: FamilyPortal,
  familyAccess: FamilyAccess,
};

export default function App() {
  const { user, restoring } = useAuth();

  // Checking the refresh cookie after a reload: show nothing rather than flash the sign-in page.
  if (restoring) return null;

  if (!user) {
    return (
      <Routes>
        <Route path="/welcome" element={<Welcome />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  const home = firstPathFor(user.role);

  return (
    <Routes>
      <Route path="/welcome" element={<Welcome />} />
      <Route element={<Layout />}>
        <Route index element={<Navigate to={home} replace />} />
        {NAV_ITEMS.map((item) => {
          const Page = PAGES[item.key];
          return (
            <Route
              key={item.path}
              path={item.path}
              element={
                <RequireRole roles={item.roles}>
                  <Page />
                </RequireRole>
              }
            />
          );
        })}
        <Route path="*" element={<Navigate to={home} replace />} />
      </Route>
    </Routes>
  );
}
