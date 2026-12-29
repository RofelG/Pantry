import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { request } from '../lib/api.ts'

export default function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <main className="page login">
    <img src="/icon.svg" alt="" width="88" height="88" />
    <h1>Pantry</h1>
    <form className="card form" onSubmit={async (e) => {
      e.preventDefault()
      setBusy(true)
      setError('')
      try {
        await request('POST', '/api/login', { password })
        onDone()
      } catch (err) {
        setError((err as Error).message)
        setBusy(false)
      }
    }}>
      <div className="field">
        <label htmlFor="password">Password</label>
        <div className="password">
          <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" required autoFocus
            value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} aria-describedby={error ? 'login-error' : undefined} />
          <button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button>
        </div>
        {error && <p id="login-error" className="form-error" role="alert">{error}</p>}
      </div>
      <button className="btn primary wide" disabled={busy || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </main>
}
