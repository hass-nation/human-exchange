import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { getMyProfile } from './data'
import { db } from './supabase'
import type { Profile } from './types'

interface SessionState {
  loading: boolean
  session: Session | null
  userId: string | null
  profile: Profile | null
  profileError: string | null
  setProfile: (p: Profile) => void
  reloadProfile: () => Promise<void>
}

const Ctx = createContext<SessionState | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const userId = session?.user.id ?? null

  const reloadProfile = useCallback(async () => {
    try {
      setProfileError(null)
      setProfile(await getMyProfile())
    } catch (e) {
      setProfileError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    const client = db()
    void client.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setLoading(false)
    })
    const { data } = client.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!userId) {
      setProfile(null)
      return
    }
    setLoading(true)
    void reloadProfile().finally(() => setLoading(false))
  }, [userId, reloadProfile])

  return (
    <Ctx.Provider
      value={{ loading, session, userId, profile, profileError, setProfile, reloadProfile }}
    >
      {children}
    </Ctx.Provider>
  )
}

export function useSession(): SessionState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSession outside SessionProvider')
  return v
}

/** For screens rendered only when signed in with a profile. */
export function useMe(): { userId: string; profile: Profile } {
  const { userId, profile } = useSession()
  if (!userId || !profile) throw new Error('useMe requires a signed-in user with a profile')
  return { userId, profile }
}
