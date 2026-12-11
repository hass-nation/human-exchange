/**
 * Price-chart history for the skills market, rebuilt from when each listing
 * was posted. Nothing is stored: every point comes from listing timestamps.
 *
 * The "demand index" plays the part of a price:
 *   (open wants + 1) ÷ (open offers + 1)
 * The +1 keeps it defined when a skill has no offers yet. Above 1 means more
 * students want to learn it than can teach it.
 *
 * Each day is one candle. Open is the index at the start of the day, close at
 * the end, high and low the extremes reached as that day's listings arrived
 * one by one. Volume is how many listings were posted that day.
 *
 * Limitation (said in the UI too): only listings that are active now are
 * known, so a listing that was paused or archived never appears, and the
 * history shows today's open listings by the day they were posted.
 */
import type { Listing } from './types'
import { categoryKey } from './types'

const DAY = 86_400_000

export interface Candle {
  /** Local midnight of the day, ms. */
  t: number
  open: number
  high: number
  low: number
  close: number
  /** Open wants and offers at the end of the day. */
  wants: number
  offers: number
  newWants: number
  newOffers: number
  volume: number
}

export const demandIndex = (wants: number, offers: number) => (wants + 1) / (offers + 1)

const dayStart = (t: number) => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Ranges offered above the chart, in days. `all` starts at the first listing. */
export const RANGES = [
  { id: '7d', label: '7D', days: 7 },
  { id: '14d', label: '14D', days: 14 },
  { id: '30d', label: '1M', days: 30 },
  { id: '90d', label: '3M', days: 90 },
  { id: 'all', label: 'All', days: null },
] as const
export type RangeId = (typeof RANGES)[number]['id']

/**
 * Daily candles for one category (or the whole market when `category` is
 * null), oldest first, ending today.
 */
export function candles(
  listings: Listing[],
  category: string | null,
  range: RangeId,
  now = Date.now(),
): Candle[] {
  const events = listings
    .filter((l) => l.status === 'active' && (category === null || categoryKey(l.category) === categoryKey(category)))
    .map((l) => ({ t: Date.parse(l.createdAt), want: l.kind === 'request' }))
    .filter((e) => !Number.isNaN(e.t) && e.t <= now)
    .sort((a, b) => a.t - b.t)

  const today = dayStart(now)
  const spec = RANGES.find((r) => r.id === range)!
  const first = events.length ? dayStart(events[0].t) : today
  const start = spec.days === null ? Math.min(first, today - 6 * DAY) : today - (spec.days - 1) * DAY
  const days = Math.round((today - start) / DAY) + 1

  let wants = 0
  let offers = 0
  let i = 0
  // Everything posted before the window sets the opening level.
  while (i < events.length && events[i].t < start) {
    if (events[i].want) wants += 1
    else offers += 1
    i += 1
  }

  const out: Candle[] = []
  for (let d = 0; d < days; d++) {
    const t = start + d * DAY
    const end = t + DAY
    const open = demandIndex(wants, offers)
    let high = open
    let low = open
    let newWants = 0
    let newOffers = 0
    while (i < events.length && events[i].t < end) {
      if (events[i].want) {
        wants += 1
        newWants += 1
      } else {
        offers += 1
        newOffers += 1
      }
      const v = demandIndex(wants, offers)
      high = Math.max(high, v)
      low = Math.min(low, v)
      i += 1
    }
    out.push({
      t,
      open,
      high,
      low,
      close: demandIndex(wants, offers),
      wants,
      offers,
      newWants,
      newOffers,
      volume: newWants + newOffers,
    })
  }
  return out
}

/** Trailing simple moving average of the close; null until `n` points exist. */
export function movingAverage(series: Candle[], n: number): (number | null)[] {
  return series.map((_, i) =>
    i + 1 < n ? null : series.slice(i + 1 - n, i + 1).reduce((s, c) => s + c.close, 0) / n,
  )
}

export interface Change {
  last: number
  first: number
  abs: number
  /** Percent change over the window; null when it started at 0. */
  pct: number | null
}

/** Change in the demand index across the window (first open → last close). */
export function change(series: Candle[]): Change {
  const first = series[0]?.open ?? 1
  const last = series.at(-1)?.close ?? 1
  return { first, last, abs: last - first, pct: first ? ((last - first) / first) * 100 : null }
}

export function fmtIndex(v: number) {
  return v.toFixed(2)
}

export function fmtChange(c: Change) {
  const sign = c.abs > 0 ? '+' : c.abs < 0 ? '−' : ''
  const pct = c.pct === null ? '' : ` (${sign}${Math.abs(c.pct).toFixed(1)}%)`
  return `${sign}${Math.abs(c.abs).toFixed(2)}${pct}`
}
