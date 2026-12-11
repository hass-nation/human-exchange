/**
 * Public XP for whoever is on screen. Fetches the server's counts once per
 * student (cached for the visit, refreshed when an exchange changes) and
 * renders a small level chip next to names.
 */
import { useEffect, useState } from 'react'
import { getXpStats } from './data'
import type { XpStats } from './game'
import { levelFor, xpOf } from './game'
import { useLive } from './live'

const cache = new Map<string, XpStats>()
let cacheVersion = -1
/** False once the server says the game functions aren't deployed. */
let serverHasXp = true

export function useXp(ids: string[]): { get: (id: string) => XpStats | undefined; available: boolean } {
  const { version } = useLive()
  const [, setTick] = useState(0)
  const key = [...new Set(ids)].sort().join(',')

  useEffect(() => {
    if (!serverHasXp || !key) return
    if (version !== cacheVersion) {
      cache.clear()
      cacheVersion = version
    }
    const missing = key.split(',').filter((id) => !cache.has(id))
    if (!missing.length) return
    let live = true
    getXpStats(missing)
      .then((m) => {
        if (m === null) serverHasXp = false
        else for (const [id, s] of m) cache.set(id, s)
        if (live) setTick((t) => t + 1)
      })
      .catch(() => {
        /* XP is decoration: a failed read just leaves the chip off */
      })
    return () => {
      live = false
    }
  }, [key, version])

  return { get: (id) => cache.get(id), available: serverHasXp }
}

export function XpChip({ stats, compact }: { stats: XpStats | undefined; compact?: boolean }) {
  if (!stats) return null
  const xp = xpOf(stats)
  const lv = levelFor(xp)
  const swaps = `${stats.completedSwaps} completed ${stats.completedSwaps === 1 ? 'swap' : 'swaps'}`
  return (
    <span className={`xp-chip lv-${lv.level}`} title={`Level ${lv.level} ${lv.name} · ${xp} XP · ${swaps}`}>
      <b>Lv {lv.level}</b>
      {!compact && (
        <>
          {' '}
          {lv.name} · {xp} XP
        </>
      )}
      <span className="sr-only">
        {compact ? ` ${lv.name}, ${xp} XP` : ''}, {swaps}
      </span>
    </span>
  )
}
