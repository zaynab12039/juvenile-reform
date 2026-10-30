import { useState } from 'react';
import { DEMO_ACCOUNTS, DEMO_MFA_CODE, DEMO_PASSWORD, useAuth } from '../../auth/AuthContext.jsx';
import { ROLE_LABELS } from '../../config/navigation.js';
import './Login.css';

function CredentialsForm({ onDone }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    // TODO: api('/auth/login', { method: 'POST', body: { email, password } })
    const result = login(email, password);
    if (!result.ok) setError(result.message);
    else onDone();
  };

  const fill = (account) => {
    setEmail(account.email);
    setPassword(DEMO_PASSWORD);
    setError('');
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
        <button type="submit" className="btn btn--primary">Sign in</button>
      </form>

      <div className="demo-accounts">
        <span className="small muted">Demo accounts (synthetic) · password {DEMO_PASSWORD}</span>
        <div className="demo-accounts__list">
          {DEMO_ACCOUNTS.map((a) => (
            <button key={a.email} type="button" onClick={() => fill(a)}>
              <strong>{ROLE_LABELS[a.role]}</strong>
              <span className="muted">{a.email}{a.mfa ? ' · MFA' : ''}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function MfaForm() {
  const { verifyMfa, cancelMfa, pendingMfa } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit code.');
      return;
    }
    // TODO: api('/auth/mfa', { method: 'POST', body: { code } })
    const result = verifyMfa(code);
    if (!result.ok) setError(result.message);
  };

  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h2>Two-step verification</h2>
        <span className="small muted">
          Enter the 6-digit code from the authenticator app for {pendingMfa.email}.
        </span>
      </div>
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
          <span className="field__hint">Demo code: {DEMO_MFA_CODE}</span>
        </label>
        {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
        <button type="submit" className="btn btn--primary">Verify</button>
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
