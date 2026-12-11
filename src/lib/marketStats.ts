/**
 * Extra market maths on top of the daily candles in marketHistory.ts:
 * indicator bands, a compare overlay, key stats for one skill, top movers
 * and breadth across skills, and in-browser price alerts. All derived from
 * listings; nothing is stored on the server.
 */
import type { Candle, Change } from './marketHistory'

/* ---------- Bands ---------- */

export interface Band {
  mid: number
  upper: number
  lower: number
}

/**
 * Bollinger-style bands: an n-day average of the close with k standard
 * deviations either side. Null until n days exist. The lower band never goes
 * below 0, since the demand index can't.
 */
export function bands(series: Candle[], n = 7, k = 2): (Band | null)[] {
  return series.map((_, i) => {
    if (i + 1 < n) return null
    const win = series.slice(i + 1 - n, i + 1).map((c) => c.close)
    const mid = win.reduce((s, v) => s + v, 0) / n
    const sd = Math.sqrt(win.reduce((s, v) => s + (v - mid) ** 2, 0) / n)
    return { mid, upper: mid + k * sd, lower: Math.max(0, mid - k * sd) }
  })
}

/* ---------- Compare ---------- */

/**
 * Rescales another skill's closes so it starts where the main series starts.
 * Both lines then share one axis and the gap between them is the difference
 * in percentage change over the window.
 */
export function rebase(main: Candle[], other: Candle[]): number[] {
  const base = main[0]?.open ?? 1
  const from = other[0]?.open || 1
  return other.map((c) => (c.close / from) * base)
}

/* ---------- Key stats ---------- */

export interface KeyStats {
  high: number
  low: number
  /** Days in the window whose close was above 1.00 (more wants than offers). */
  daysTeachersNeeded: number
  days: number
  newWants: number
  newOffers: number
  avgVolume: number
  /** The day with the most new listings, and how many. */
  busiestDay: { t: number; volume: number } | null
  /** Consecutive closing days in the same direction, ending today. */
  streak: { dir: 'up' | 'down' | 'flat'; days: number }
}

export function keyStats(series: Candle[]): KeyStats {
  const days = series.length
  const high = Math.max(...series.map((c) => c.high))
  const low = Math.min(...series.map((c) => c.low))
  const newWants = series.reduce((s, c) => s + c.newWants, 0)
  const newOffers = series.reduce((s, c) => s + c.newOffers, 0)
  const busy = series.reduce<Candle | null>((b, c) => (c.volume > (b?.volume ?? 0) ? c : b), null)

  const moves = series.map((c) => Math.sign(round(c.close - c.open)))
  const last = moves.at(-1) ?? 0
  let run = 0
  for (let i = moves.length - 1; i >= 0 && moves[i] === last; i--) run += 1

  return {
    high,
    low,
    daysTeachersNeeded: series.filter((c) => c.close > 1).length,
    days,
    newWants,
    newOffers,
    avgVolume: days ? (newWants + newOffers) / days : 0,
    busiestDay: busy ? { t: busy.t, volume: busy.volume } : null,
    streak: { dir: last > 0 ? 'up' : last < 0 ? 'down' : 'flat', days: run },
  }
}

const round = (v: number) => Math.round(v * 1e6) / 1e6

/* ---------- Movers and breadth ---------- */

export interface MoverInput {
  key: string
  change: Change
  series: Candle[]
}

export interface Movers<T> {
  gainers: T[]
  losers: T[]
  active: T[]
  breadth: { advancing: number; declining: number; unchanged: number }
}

/** Biggest risers and fallers by percentage, and the busiest by new listings. */
export function movers<T extends MoverInput>(quotes: T[], limit = 5): Movers<T> {
  const pct = (q: T) => q.change.pct ?? 0
  const vol = (q: T) => q.series.reduce((s, c) => s + c.volume, 0)
  const moved = (q: T) => Math.abs(round(q.change.abs)) > 0
  return {
    gainers: quotes.filter((q) => moved(q) && q.change.abs > 0).sort((a, b) => pct(b) - pct(a)).slice(0, limit),
    losers: quotes.filter((q) => moved(q) && q.change.abs < 0).sort((a, b) => pct(a) - pct(b)).slice(0, limit),
    active: quotes.filter((q) => vol(q) > 0).sort((a, b) => vol(b) - vol(a)).slice(0, limit),
    breadth: {
      advancing: quotes.filter((q) => moved(q) && q.change.abs > 0).length,
      declining: quotes.filter((q) => moved(q) && q.change.abs < 0).length,
      unchanged: quotes.filter((q) => !moved(q)).length,
    },
  }
}

export const volumeOf = (series: Candle[]) => series.reduce((s, c) => s + c.volume, 0)

/* ---------- Alerts ---------- */

export interface Alert {
  id: string
  key: string
  symbol: string
  label: string
  /** Fires when the demand index reaches the level from this side. */
  dir: 'above' | 'below'
  level: number
  createdAt: number
  firedAt?: number
  /** Index value when it fired. */
  firedValue?: number
}

/** A new alert, pointing away from where the index is now. */
export function makeAlert(
  q: { key: string; symbol: string; label: string },
  level: number,
  current: number,
  now = Date.now(),
): Alert {
  return {
    id: `${q.key}:${level}:${now}`,
    key: q.key,
    symbol: q.symbol,
    label: q.label,
    dir: level >= current ? 'above' : 'below',
    level,
    createdAt: now,
  }
}

/**
 * Marks alerts whose level has been reached. Returns the updated list and the
 * ones that fired just now. An alert fires once and then stays in the list as
 * triggered until removed.
 */
export function checkAlerts(
  alerts: Alert[],
  current: Map<string, number>,
  now = Date.now(),
): { alerts: Alert[]; fired: Alert[] } {
  const fired: Alert[] = []
  const next = alerts.map((a) => {
    if (a.firedAt) return a
    const v = current.get(a.key)
    if (v === undefined) return a
    const hit = a.dir === 'above' ? v >= a.level - 1e-9 : v <= a.level + 1e-9
    if (!hit) return a
    const done = { ...a, firedAt: now, firedValue: v }
    fired.push(done)
    return done
  })
  return { alerts: next, fired }
}

const alertKey = (me: string | null) => `hx:alerts:${me ?? 'guest'}`

export function loadAlerts(me: string | null): Alert[] {
  try {
    const raw = JSON.parse(localStorage.getItem(alertKey(me)) ?? '[]')
    return Array.isArray(raw)
      ? raw.filter((a) => a && typeof a.key === 'string' && typeof a.level === 'number' && (a.dir === 'above' || a.dir === 'below'))
      : []
  } catch {
    return []
  }
}

export function saveAlerts(me: string | null, alerts: Alert[]) {
  try {
    localStorage.setItem(alertKey(me), JSON.stringify(alerts.slice(-30)))
  } catch {
    /* private mode: alerts last for this visit only */
  }
}
