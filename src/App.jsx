import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import { NAV_ITEMS } from './config/navigation.js';

import Dashboard from './pages/Dashboard/Dashboard.jsx';
import Residents from './pages/Residents/Residents.jsx';
import Points from './pages/Points/Points.jsx';
import Workshops from './pages/Workshops/Workshops.jsx';
import Medical from './pages/Medical/Medical.jsx';

const PAGES = {
  dashboard: Dashboard,
  residents: Residents,
  points: Points,
  workshops: Workshops,
  medical: Medical,
};

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        {NAV_ITEMS.map((item) => {
          const Page = PAGES[item.key];
          return (
            <Route
              key={item.key}
              path={item.path}
              element={
                <RequireRole roles={item.roles}>
                  <Page />
                </RequireRole>
              }
            />
          );
        })}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
