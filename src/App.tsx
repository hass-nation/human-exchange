import { HashRouter, Link, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { Avatar, ErrorBox, Spinner } from './components/ui'
import { signOut } from './lib/data'
import { LiveProvider, useLive } from './lib/live'
import { SessionProvider, useSession } from './lib/session'
import { isConfigured } from './lib/supabase'
import { useXp, XpChip } from './lib/xp'
import AuthScreen from './screens/AuthScreen'
import GuestDemoScreen from './screens/GuestDemoScreen'
import MarketScreen, { SampleMarketScreen } from './screens/MarketScreen'
import DiscoverScreen from './screens/DiscoverScreen'
import ExchangeScreen from './screens/ExchangeScreen'
import ExchangesScreen from './screens/ExchangesScreen'
import MatchesScreen from './screens/MatchesScreen'
import ProfileScreen from './screens/ProfileScreen'
import ProgressScreen from './screens/ProgressScreen'
import SkillsScreen from './screens/SkillsScreen'

export default function App() {
  return (
    <HashRouter>
      {isConfigured ? (
        <SessionProvider>
          <Shell />
        </SessionProvider>
      ) : (
        <Frame nav={<GuestNav signIn={false} />}>
          <Routes>
            <Route path="/" element={<GuestDemoScreen signInAvailable={false} />} />
            <Route path="/setup" element={<NotConfigured />} />
            <Route
              path="/market"
              element={
                <SampleMarketScreen note="Sign-in isn't connected on this deployment yet, so this is the sample market with fictional students." />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Frame>
      )}
    </HashRouter>
  )
}

export function Brand() {
  return (
    <Link className="brand" to="/">
      <span className="brand-mark" aria-hidden="true">
        h
      </span>
      <span>
        human<span className="brand-light">exchange</span>
      </span>
      <span className="sr-only"> home</span>
    </Link>
  )
}

/** Signed-out / setup layout: brand bar, content, footer. */
function Frame({ children, nav }: { children: React.ReactNode; nav?: React.ReactNode }) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />
        {nav}
      </header>
      <main className="page">{children}</main>
      <Footer />
    </div>
  )
}

function GuestNav({ signIn = true }: { signIn?: boolean }) {
  return (
    <nav className="main-nav" aria-label="Main navigation">
      <NavLink to="/" end className="nav-link">
        Tour
      </NavLink>
      <NavLink to="/market" end className="nav-link">
        Market
      </NavLink>
      {signIn && (
        <NavLink to="/signin" className="nav-link">
          Sign in
        </NavLink>
      )}
    </nav>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <Brand />
      <span>Skills traded, not bought.</span>
      <span>Built for students, with privacy in mind.</span>
    </footer>
  )
}

function Shell() {
  const { loading, session, profile, profileError, reloadProfile } = useSession()

  if (loading) return <Frame><Spinner /></Frame>
  if (!session) {
    return (
      <Frame nav={<GuestNav />}>
        <Routes>
          <Route path="/" element={<GuestDemoScreen />} />
          <Route path="/market" element={<SampleMarketScreen />} />
          <Route path="/signin" element={<AuthScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Frame>
    )
  }
  if (profileError) {
    return (
      <Frame>
        <ErrorBox message={`Couldn't load your profile: ${profileError}`} onRetry={reloadProfile} />
      </Frame>
    )
  }
  if (!profile) return <Frame><ProfileScreen onboarding /></Frame>

  return (
    <LiveProvider userId={profile.id}>
      <SignedIn />
    </LiveProvider>
  )
}

function SignedIn() {
  const { profile } = useSession()
  const { pending } = useLive()
  const xp = useXp([profile!.id])
  const nav = (to: string, label: string, badge = 0) => (
    <NavLink to={to} end={to === '/'} className="nav-link">
      {label}
      {badge > 0 && (
        <span className="nav-count" aria-label={`${badge} waiting for you`}>
          {badge}
        </span>
      )}
    </NavLink>
  )

  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />
        <nav className="main-nav" aria-label="Main navigation">
          {nav('/', 'Discover')}
          {nav('/matches', 'Matches')}
          {nav('/market', 'Market')}
          {nav('/exchanges', 'Exchanges', pending)}
          {nav('/skills', 'My listings')}
          {nav('/progress', 'Progress')}
        </nav>
        <div className="account-chip">
          <Link to="/profile" className="account-link">
            <Avatar name={profile!.displayName} size="small" />
            <span>{profile!.displayName}</span>
            <XpChip stats={xp.get(profile!.id)} compact />
            <span className="sr-only">, your profile</span>
          </Link>
          <button className="text-button" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<DiscoverScreen />} />
          <Route path="/matches" element={<MatchesScreen />} />
          <Route path="/market" element={<MarketScreen />} />
          <Route path="/exchanges" element={<ExchangesScreen />} />
          <Route path="/exchanges/:id" element={<ExchangeScreen />} />
          <Route path="/skills" element={<SkillsScreen />} />
          <Route path="/profile" element={<ProfileScreen />} />
          <Route path="/progress" element={<ProgressScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
    </div>
  )
}

function NotConfigured() {
  return (
    <div className="narrow panel">
      <p className="eyebrow">Setup</p>
      <h2>Connect a Supabase project</h2>
      <p>
        Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (in{' '}
        <code>.env.local</code> or your host's environment) and rebuild. See{' '}
        <code>docs/frontend-contract.md</code>.
      </p>
      <p className="hint">Use the anon/publishable key only. Never a service-role key.</p>
    </div>
  )
}
