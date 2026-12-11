/**
 * One realtime subscription for the signed-in student's exchanges.
 * - `version` bumps on every change so screens can reload (useLoad deps).
 * - `pending` counts proposals waiting for my answer (nav badge).
 * - Toasts announce what the OTHER student did, so the two-window demo shows
 *   each step arriving live.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getProfiles, listMyExchanges, subscribeToExchanges } from './data'
import type { Exchange } from './types'

interface Toast {
  id: number
  text: string
  href?: string
}

interface LiveState {
  version: number
  pending: number
  refresh: () => void
}

const Ctx = createContext<LiveState>({ version: 0, pending: 0, refresh: () => {} })

export const useLive = () => useContext(Ctx)

/** What to tell `me` about a change, or null if I caused it / it's not news. */
export function describeChange(
  me: string,
  e: Exchange,
  before: Exchange | undefined,
  name: string,
): string | null {
  if (!before) return e.recipientId === me && e.status === 'proposed' ? `${name} proposed a swap with you.` : null
  if (before.status !== e.status) {
    if (e.status === 'accepted' && e.proposerId === me) return `${name} accepted your swap. Chat is open.`
    if (e.status === 'declined' && e.proposerId === me) return `${name} declined your swap.`
    if (e.status === 'cancelled') return `The swap with ${name} was cancelled.`
    if (e.status === 'completed') return `Swap with ${name} completed. Nice work!`
    return null
  }
  const theyConfirmed =
    e.proposerId === me
      ? !before.recipientConfirmedAt && !!e.recipientConfirmedAt
      : !before.proposerConfirmedAt && !!e.proposerConfirmedAt
  return theyConfirmed ? `${name} confirmed the sessions happened.` : null
}

export function LiveProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [version, setVersion] = useState(0)
  const [pending, setPending] = useState(0)
  const [toasts, setToasts] = useState<Toast[]>([])
  const known = useRef(new Map<string, Exchange>())
  const nextId = useRef(0)

  const recount = useCallback(() => {
    setPending(
      [...known.current.values()].filter((e) => e.recipientId === userId && e.status === 'proposed').length,
    )
  }, [userId])

  const load = useCallback(async () => {
    try {
      const all = await listMyExchanges()
      known.current = new Map(all.map((e) => [e.id, e]))
      recount()
    } catch {
      // Screens show their own load errors; the badge just stays as it was.
    }
  }, [recount])

  useEffect(() => {
    void load()
    return subscribeToExchanges((e) => {
      if (e.proposerId !== userId && e.recipientId !== userId) return
      const before = known.current.get(e.id)
      known.current.set(e.id, e)
      recount()
      setVersion((v) => v + 1)
      const otherId = e.proposerId === userId ? e.recipientId : e.proposerId
      void getProfiles([otherId]).then((ps) => {
        const text = describeChange(userId, e, before, ps.get(otherId)?.displayName ?? 'Your partner')
        if (!text) return
        const id = ++nextId.current
        setToasts((t) => [...t, { id, text, href: `/exchanges/${e.id}` }])
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 7000)
      }).catch(() => {})
    })
  }, [userId, load, recount])

  const refresh = useCallback(() => {
    setVersion((v) => v + 1)
    void load()
  }, [load])

  return (
    <Ctx.Provider value={{ version, pending, refresh }}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast" role="status">
            <span className="toast-dot" aria-hidden="true" />
            {t.href ? (
              <Link to={t.href} onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}>
                {t.text}
              </Link>
            ) : (
              t.text
            )}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
