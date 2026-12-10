import { useState, type FormEvent } from 'react'
import { ErrorBox } from '../components/ui'
import { signIn, signUp } from '../lib/data'

export default function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (password.length < 8) {
      setError('Passwords need at least 8 characters.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'signin') {
        await signIn(email.trim(), password)
      } else {
        const { needsConfirmation } = await signUp(email.trim(), password)
        if (needsConfirmation) setNotice('Check your inbox to confirm your email, then sign in.')
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <div className="auth-intro">
        <h1>Human Exchange</h1>
        <p className="lead">Skills traded, not bought.</p>
        <p>
          Post one thing you can teach and one thing you want to learn. We find a student whose
          needs mirror yours, explain why it fits, and give you both a private place to arrange the
          swap.
        </p>
      </div>

      <form className="card auth-card" onSubmit={submit} noValidate>
        <div className="segmented" role="tablist" aria-label="Account">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => setMode('signin')}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => setMode('signup')}
          >
            Create account
          </button>
        </div>

        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {error && <ErrorBox message={error} />}
        {notice && (
          <p className="success" role="status">
            {notice}
          </p>
        )}

        <button className="btn btn-primary" disabled={busy || !email || !password}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
        <p className="hint">
          Your email is never shown to other students. Only your display name and profile are.
        </p>
      </form>
    </div>
  )
}
