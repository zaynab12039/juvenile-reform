import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './Login.css';

// Opened from the one-time link given when a staff account is created (FR-05):
// the person chooses their own password. API: POST /api/auth/invite/check and /api/auth/invite.

async function post(path, body) {
  const res = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Something went wrong.');
  return data;
}

export default function Welcome() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [account, setAccount] = useState(null);
  const [linkError, setLinkError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) {
      setLinkError('This link is incomplete. Open the full link you received.');
      return;
    }
    post('invite/check', { token }).then(setAccount).catch((err) => setLinkError(err.message));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 10) return setError('Use at least 10 characters.');
    if (password !== confirm) return setError('The two passwords are different.');
    setBusy(true);
    try {
      await post('invite', { token, password });
      setDone(true);
      // Remove the token from the address bar and the browser history.
      window.history.replaceState(null, '', '/welcome');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <section className="login__brand">
        <span className="login__logo">Renova</span>
        <div className="stack" style={{ gap: 16 }}>
          <h1>Welcome to the team</h1>
          <p>Choose your password to open your staff account. Nobody at the center can see it.</p>
        </div>
      </section>
      <main className="login__main">
        <div className="login__card">
          {done ? (
            <>
              <h2>Your password is set</h2>
              <p className="small muted" style={{ margin: 0 }}>Sign in with {account?.email}. If your role needs two-step verification, you will scan a QR code with an authenticator app.</p>
              <Link className="btn btn--primary" to="/">Go to sign in</Link>
            </>
          ) : linkError ? (
            <>
              <h2>Link not valid</h2>
              <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{linkError}</p>
              <Link className="btn" to="/">Back to sign in</Link>
            </>
          ) : !account ? (
            <p className="muted">Checking your link…</p>
          ) : (
            <>
              <div className="stack" style={{ gap: 6 }}>
                <h2>Choose your password</h2>
                <span className="small muted">{account.name} · {account.email}</span>
              </div>
              <form onSubmit={submit} noValidate>
                <input type="email" autoComplete="username" value={account.email} readOnly hidden />
                <label className="field">New password
                  <input type="password" autoComplete="new-password" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} />
                  <span className="small muted">At least 10 characters.</span>
                </label>
                <label className="field">Repeat the password
                  <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => { setConfirm(e.target.value); setError(''); }} />
                </label>
                {error && <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>{error}</p>}
                <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Set my password'}</button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
