import { useAuth } from '../auth/AuthContext.jsx';
import PageHeader from './PageHeader.jsx';

// Hides a screen from roles that may not use it.
// This is for the interface only — the API must refuse the request too.
export default function RequireRole({ roles, children }) {
  const { user } = useAuth();
  if (roles.includes(user.role)) return children;

  return (
    <>
      <PageHeader title="Access restricted" />
      <div className="content">
        <div className="card">
          <h2>You don't have access to this screen</h2>
          <p className="muted">Your role does not allow this section. Ask an administrator if you think this is a mistake.</p>
        </div>
      </div>
    </>
  );
}
