import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ setup, onDone }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    setBusy(true);
    setError('');
    try {
      await api(setup ? '/setup' : '/login', { method: 'POST', body: { email: form.get('email'), password: form.get('password') } });
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <div className="login">
      <form onSubmit={submit}>
        <div className="logo">Onaira</div>
        <div>
          <h1>{setup ? 'Create your account' : 'Log in'}</h1>
          <p className="muted">{setup ? 'This is the owner account. You only do this once.' : 'Use your username and password.'}</p>
        </div>
        <label>Username or email<input name="email" autoComplete="username" autoCapitalize="none" spellCheck={false} minLength={setup ? 3 : undefined} required /></label>
        <label>Password<input name="password" type="password" autoComplete={setup ? 'new-password' : 'current-password'} minLength={setup ? 8 : undefined} required />
          {setup && <small className="muted">At least 8 characters</small>}
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{setup ? 'Create account' : 'Log in'}</button>
      </form>
      <div className="login-side">
        <p>See which parties are buying, and which have stopped.</p>
        <div aria-hidden>{[45, 85, 67, 46, 46, 17, 33, 32, 20, 34, 33, 22, 12, 10, 4, 4].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>
      </div>
    </div>
  );
}
