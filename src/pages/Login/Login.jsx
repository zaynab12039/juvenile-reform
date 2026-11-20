import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import './Login.css';

function CredentialsForm({ onDone }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    const result = await login(email, password);
    setBusy(false);
    if (!result.ok) setError(result.message);
    else onDone();
  };

  
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h2>Sign in</h2>
        <span className="small muted">Staff access only. Every sign-in is recorded.</span>
      </div>
      <form onSubmit={submit} noValidate>
        <label className="field">Email
          <input type="email" autoComplete="username" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} />
        </label>
        <label className="field">Password
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} />
        </label>
        {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </>
  );
}

function MfaForm() {
  const { verifyMfa, cancelMfa, pendingMfa } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit code.');
      return;
    }
    setBusy(true);
    const result = await verifyMfa(code);
    setBusy(false);
    if (!result.ok) setError(result.message);
  };

  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h2>{pendingMfa.setup ? 'Set up two-step verification' : 'Two-step verification'}</h2>
        <span className="small muted">
          {pendingMfa.setup
            ? `Scan this code with an authenticator app (Google Authenticator, Microsoft Authenticator…) for ${pendingMfa.email}, then enter the 6-digit code it shows. You only do this once.`
            : `Enter the 6-digit code from the authenticator app for ${pendingMfa.email}.`}
        </span>
      </div>
      {pendingMfa.setup && (
        <div className="stack" style={{ gap: 8, alignItems: 'center' }}>
          <img src={pendingMfa.qr} width="180" height="180" alt="QR code to add this account to an authenticator app" />
          <span className="small muted">Can't scan? Enter this key: <code className="mono">{pendingMfa.secret}</code></span>
        </div>
      )}
      <form onSubmit={submit} noValidate>
        <label className="field">Verification code
          <input
            className="code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError(''); }}
            autoFocus
          />
        </label>
        {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Checking…' : 'Verify'}</button>
        <button type="button" className="btn" onClick={cancelMfa}>Back to sign in</button>
      </form>
    </>
  );
}

export default function Login() {
  const { pendingMfa } = useAuth();
  const [, refresh] = useState(0);

  return (
    <div className="login">
      <section className="login__brand">
        <span className="login__logo">Renova</span>
        <div className="stack" style={{ gap: 16 }}>
          <h1>Secure follow-up for a juvenile reform center</h1>
          <p>One place for residents' records, education, workshops, points and restricted medical information, with every sensitive action logged.</p>
        </div>
        <div className="login__rules">
          <span>Access depends on your role</span>
          <span>Medical records are for medical staff only</span>
          <span>Points never decide release or legal status</span>
        </div>
      </section>
      <main className="login__main">
        <div className="login__card">
          {pendingMfa ? <MfaForm /> : <CredentialsForm onDone={() => refresh((n) => n + 1)} />}
        </div>
      </main>
    </div>
  );
}
