import { useState, type FormEvent } from 'react'
import { Avatar, ErrorBox, Notice, useTitle } from '../components/ui'
import { signIn, signUp } from '../lib/data'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../lib/demo'

export function WelcomeArt() {
  return (
    <div className="welcome-art" aria-hidden="true">
      <div className="orbit orbit-one" />
      <div className="orbit orbit-two" />
      <div className="art-card art-card-top">
        <span className="art-icon">✳</span>
        <span>teach a little</span>
      </div>
      <div className="art-swap">
        ↗<br />
        <span>↙</span>
      </div>
      <div className="art-card art-card-bottom">
        <span className="art-icon">✦</span>
        <span>learn a lot</span>
      </div>
    </div>
  )
}

export default function AuthScreen() {
  useTitle('Sign in')
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await fn()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.')
    if (!password) return setError('Enter your password.')
    if (mode === 'signup') {
      if (password.length < 8) return setError('Choose a password with at least 8 characters.')
      if (password !== confirm) return setError('The two passwords don’t match.')
    }
    void run(async () => {
      if (mode === 'signin') {
        await signIn(email.trim(), password)
      } else {
        const { needsConfirmation } = await signUp(email.trim(), password)
        if (needsConfirmation) setNotice('Check your inbox to confirm your email, then sign in.')
      }
    })
  }

  function pickDemo(demoEmail: string) {
    setMode('signin')
    setEmail(demoEmail)
    if (DEMO_PASSWORD) {
      setPassword(DEMO_PASSWORD)
      void run(() => signIn(demoEmail, DEMO_PASSWORD!))
    } else {
      setNotice('Demo email filled in. Enter the demo password to continue.')
    }
  }

  return (
    <>
      <section className="welcome">
        <div>
          <p className="eyebrow">A campus community built on give and take</p>
          <h1>
            Trade what you know.
            <br />
            <span>Learn what you don’t.</span>
          </h1>
          <p className="welcome-copy">
            Post one thing you can teach and one thing you want to learn. We find a student whose
            needs mirror yours, explain why it fits, and give you both a private place to arrange
            the swap.
          </p>
        </div>
        <WelcomeArt />
      </section>

      <div className="auth-grid">
        <form className="panel auth-card" onSubmit={submit} noValidate>
          <div className="filter-pills segmented" role="tablist" aria-label="Account">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className={mode === 'signin' ? 'pill selected' : 'pill'}
              onClick={() => setMode('signin')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={mode === 'signup' ? 'pill selected' : 'pill'}
              onClick={() => setMode('signup')}
            >
              Create account
            </button>
          </div>
          <label className="field">
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field">
            Password
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {mode === 'signup' && (
            <label className="field">
              Confirm password
              <input
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          )}
          {error && <ErrorBox message={error} />}
          {notice && <Notice>{notice}</Notice>}
          <button className="button button-dark button-wide" disabled={busy}>
            {busy ? (mode === 'signin' ? 'Signing in…' : 'Creating account…') : mode === 'signin' ? 'Sign in' : 'Create account'}
            <span>→</span>
          </button>
          <p className="hint">Other students never see your email, only your display name and profile.</p>
        </form>

        <div className="panel demo-card">
          <p className="eyebrow">Judging the demo?</p>
          <h3>Switch between demo students</h3>
          <p className="hint">Synthetic accounts only. Sign in as Aisha in one window and Maya in another.</p>
          <div className="demo-accounts">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                className="demo-account"
                disabled={busy}
                onClick={() => pickDemo(a.email)}
              >
                <Avatar name={a.label} size="small" />
                <span>
                  <strong>{a.label}</strong>
                  <small>{a.note}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
