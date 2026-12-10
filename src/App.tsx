import { HashRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { ErrorBox, Spinner } from './components/ui'
import { signOut } from './lib/data'
import { SessionProvider, useSession } from './lib/session'
import { isConfigured } from './lib/supabase'
import AuthScreen from './screens/AuthScreen'
import DiscoverScreen from './screens/DiscoverScreen'
import ExchangeScreen from './screens/ExchangeScreen'
import ExchangesScreen from './screens/ExchangesScreen'
import MatchesScreen from './screens/MatchesScreen'
import ProfileScreen from './screens/ProfileScreen'
import SkillsScreen from './screens/SkillsScreen'

export default function App() {
  if (!isConfigured) return <NotConfigured />
  return (
    <SessionProvider>
      <HashRouter>
        <Shell />
      </HashRouter>
    </SessionProvider>
  )
}

function Shell() {
  const { loading, session, profile, profileError, reloadProfile } = useSession()

  if (loading) return <main className="main"><Spinner /></main>
  if (!session) return <main className="main"><AuthScreen /></main>
  if (profileError) {
    return (
      <main className="main">
        <ErrorBox message={`Couldn't load your profile: ${profileError}`} onRetry={reloadProfile} />
      </main>
    )
  }
  if (!profile) return <main className="main"><ProfileScreen onboarding /></main>

  return (
    <>
      <header className="topbar">
        <NavLink to="/matches" className="brand">Human Exchange</NavLink>
        <nav aria-label="Main">
          <NavLink to="/matches">Matches</NavLink>
          <NavLink to="/exchanges">Exchanges</NavLink>
          <NavLink to="/discover">Discover</NavLink>
          <NavLink to="/skills">My skills</NavLink>
          <NavLink to="/profile">Profile</NavLink>
        </nav>
        <div className="me">
          <span>{profile.displayName}</span>
          <button className="btn btn-ghost btn-small" onClick={() => void signOut()}>Sign out</button>
        </div>
      </header>
      <main className="main">
        <Routes>
          <Route path="/matches" element={<MatchesScreen />} />
          <Route path="/exchanges" element={<ExchangesScreen />} />
          <Route path="/exchanges/:id" element={<ExchangeScreen />} />
          <Route path="/discover" element={<DiscoverScreen />} />
          <Route path="/skills" element={<SkillsScreen />} />
          <Route path="/profile" element={<ProfileScreen />} />
          <Route path="*" element={<Navigate to="/matches" replace />} />
        </Routes>
      </main>
    </>
  )
}

function NotConfigured() {
  return (
    <main className="main narrow">
      <h1>Human Exchange</h1>
      <div className="card">
        <h2>Connect a Supabase project</h2>
        <p>
          Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (in{' '}
          <code>.env.local</code> or your host's environment) and rebuild. See{' '}
          <code>docs/frontend-contract.md</code>.
        </p>
        <p className="hint">Use the anon/publishable key only. Never a service-role key.</p>
      </div>
    </main>
  )
}
