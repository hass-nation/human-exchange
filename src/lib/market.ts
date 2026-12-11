/**
 * The skills market: the board of listings read like a stock exchange.
 * No money and no prices. Each skill category trades as a ticker. Requests
 * ("wants") are its bids and offers are its asks; the gap between them
 * shows where teachers or learners are scarce.
 *
 * Everything here is a pure function of listings, so it works the same on
 * live data and on the sample market, and is unit-tested.
 */
import type { Listing, Profile } from './types'
import { CATEGORIES, categoryKey, categoryLabel } from './types'

/** A ticker's identity: its category, lower-cased (see `categoryKey`). */
export type TickerKey = string

const KNOWN_SYMBOLS: Record<string, string> = {
  programming: 'CODE',
  maths: 'MATH',
  languages: 'LANG',
  writing: 'WRIT',
  design: 'DSGN',
  music: 'MUSC',
  science: 'SCI',
  careers: 'CARR',
  'study skills': 'STDY',
  other: 'OTHR',
}

/** Ticker symbol for a category; free-text categories get their first letters. */
export function symbolFor(category: string): string {
  const key = categoryKey(category)
  return KNOWN_SYMBOLS[key] ?? (key.replace(/[^a-z0-9]/g, '').slice(0, 4).toUpperCase() || 'OTHR')
}

/** Days of history in each ticker's activity sparkline. */
export const HISTORY_DAYS = 14
const DAY = 86_400_000

export type Signal = 'teachers_needed' | 'balanced' | 'learners_needed' | 'quiet'

export const SIGNAL_LABELS: Record<Signal, string> = {
  teachers_needed: 'Teachers needed',
  balanced: 'Balanced',
  learners_needed: 'Learners needed',
  quiet: 'No activity',
}

export interface TagCount {
  tag: string
  count: number
}

export interface Ticker {
  /** Lower-cased category (the grouping key). */
  category: TickerKey
  symbol: string
  label: string
  /** Open requests: students who want to learn this. */
  wants: number
  /** Open offers: students who can teach this. */
  offers: number
  /** Distinct students with a listing in this skill. */
  traders: number
  /** Wants per offer. Null when nobody offers it yet. */
  demandRatio: number | null
  signal: Signal
  /** New listings per day, oldest first, ending today. */
  activity: number[]
  thisWeek: number
  lastWeek: number
  topTags: TagCount[]
  newestAt: string | null
}

export function signalFor(wants: number, offers: number): Signal {
  if (wants === 0 && offers === 0) return 'quiet'
  if (offers === 0 || wants / offers >= 1.5) return 'teachers_needed'
  if (wants === 0 || wants / offers <= 2 / 3) return 'learners_needed'
  return 'balanced'
}

/** Start of the local day `t` falls in. */
const dayStart = (t: number) => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function topTags(listings: Listing[], n = 4): TagCount[] {
  const counts = new Map<string, number>()
  for (const l of listings) for (const t of l.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, n)
}

/**
 * One ticker per category (the suggested ones plus any typed by students),
 * active listings only. Activity counts listings created per day over the
 * last HISTORY_DAYS days.
 */
export function buildTickers(listings: Listing[], now = Date.now()): Ticker[] {
  const active = listings.filter((l) => l.status === 'active')
  const today = dayStart(now)
  const firstDay = today - (HISTORY_DAYS - 1) * DAY
  const labels = new Map<TickerKey, string>(CATEGORIES.map((c) => [categoryKey(c), c]))
  for (const l of active) {
    const key = categoryKey(l.category)
    if (key && !labels.has(key)) labels.set(key, categoryLabel(l.category))
  }

  return [...labels].map(([id, label]) => {
    const mine = active.filter((l) => categoryKey(l.category) === id)
    const wants = mine.filter((l) => l.kind === 'request').length
    const offers = mine.length - wants
    const activity = new Array<number>(HISTORY_DAYS).fill(0)
    let thisWeek = 0
    let lastWeek = 0
    let newestAt: string | null = null
    for (const l of mine) {
      const t = Date.parse(l.createdAt)
      if (Number.isNaN(t)) continue
      if (!newestAt || t > Date.parse(newestAt)) newestAt = l.createdAt
      const day = Math.round((dayStart(t) - firstDay) / DAY)
      if (day >= 0 && day < HISTORY_DAYS) activity[day] += 1
      const age = now - t
      if (age < 7 * DAY) thisWeek += 1
      else if (age < 14 * DAY) lastWeek += 1
    }
    return {
      category: id,
      symbol: symbolFor(id),
      label,
      wants,
      offers,
      traders: new Set(mine.map((l) => l.ownerId)).size,
      demandRatio: offers ? wants / offers : null,
      signal: signalFor(wants, offers),
      activity,
      thisWeek,
      lastWeek,
      topTags: topTags(mine),
      newestAt,
    }
  })
}

export type SortKey = 'demand' | 'activity' | 'depth' | 'name'

export const SORT_LABELS: Record<SortKey, string> = {
  demand: 'Most wanted',
  activity: 'Most new this week',
  depth: 'Most listings',
  name: 'A to Z',
}

/** Sort tickers; quiet tickers always sink to the bottom. */
export function sortTickers(tickers: Ticker[], key: SortKey): Ticker[] {
  const score = (t: Ticker): number => {
    switch (key) {
      case 'demand':
        // Shortfall first (wants with no matching offers), then ratio.
        return (t.wants - t.offers) * 1000 + (t.demandRatio ?? t.wants * 10)
      case 'activity':
        return t.thisWeek * 1000 + t.thisWeek - t.lastWeek
      case 'depth':
        return t.wants + t.offers
      case 'name':
        return 0
    }
  }
  return [...tickers].sort((a, b) => {
    const qa = a.signal === 'quiet' ? 1 : 0
    const qb = b.signal === 'quiet' ? 1 : 0
    if (qa !== qb) return qa - qb
    if (key === 'name') return a.label.localeCompare(b.label)
    return score(b) - score(a) || a.label.localeCompare(b.label)
  })
}

export interface MarketSummary {
  listings: number
  wants: number
  offers: number
  traders: number
  newThisWeek: number
  /** The skill with the biggest unmet demand, if any. */
  hottest: Ticker | null
}

export function summarize(tickers: Ticker[], listings: Listing[], now = Date.now()): MarketSummary {
  const active = listings.filter((l) => l.status === 'active')
  const wants = tickers.reduce((n, t) => n + t.wants, 0)
  const offers = tickers.reduce((n, t) => n + t.offers, 0)
  const short = sortTickers(tickers, 'demand').find((t) => t.wants > t.offers)
  return {
    listings: wants + offers,
    wants,
    offers,
    traders: new Set(active.map((l) => l.ownerId)).size,
    newThisWeek: active.filter((l) => now - Date.parse(l.createdAt) < 7 * DAY).length,
    hottest: short ?? null,
  }
}

/** The order book for one skill: wants and offers, newest first. */
export function orderBook(listings: Listing[], category: TickerKey) {
  const rows = listings
    .filter((l) => l.status === 'active' && categoryKey(l.category) === categoryKey(category))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  return {
    wants: rows.filter((l) => l.kind === 'request'),
    offers: rows.filter((l) => l.kind === 'offer'),
  }
}

export interface TapeItem {
  id: string
  side: 'want' | 'offer'
  symbol: string
  title: string
  who: string
  at: string
}

/** The newest listings across the market, like a trade tape. */
export function tape(
  listings: Listing[],
  profiles: Map<string, Profile>,
  limit = 12,
  me: string | null = null,
): TapeItem[] {
  return listings
    .filter((l) => l.status === 'active')
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit)
    .map((l) => ({
      id: l.id,
      side: l.kind === 'request' ? 'want' : 'offer',
      symbol: symbolFor(l.category),
      title: l.title,
      who: l.ownerId === me ? 'You' : (profiles.get(l.ownerId)?.displayName ?? 'A student'),
      at: l.createdAt,
    }))
}

export interface Position {
  listing: Listing
  ticker: Ticker
  /** Other students on the opposite side of this skill. */
  counterparties: number
  /** Of those, how many share at least one tag with this listing. */
  closeFits: number
}

/**
 * The viewer's own listings as positions: for each of my offers, how many
 * other students want that skill; for each request, how many can teach it.
 */
export function positions(me: string, listings: Listing[], tickers: Ticker[]): Position[] {
  const byCat = new Map(tickers.map((t) => [t.category, t]))
  return listings
    .filter((l) => l.ownerId === me && l.status === 'active')
    .map((l) => {
      const other = listings.filter(
        (o) =>
          o.status === 'active' &&
          o.ownerId !== me &&
          categoryKey(o.category) === categoryKey(l.category) &&
          o.kind !== l.kind,
      )
      const tags = new Set(l.tags)
      return {
        listing: l,
        ticker: byCat.get(categoryKey(l.category))!,
        counterparties: new Set(other.map((o) => o.ownerId)).size,
        closeFits: new Set(other.filter((o) => o.tags.some((t) => tags.has(t))).map((o) => o.ownerId))
          .size,
      }
    })
}

/**
 * Skills where the viewer could help most: most unmet demand, excluding
 * skills they already offer. Up to `n`.
 */
export function opportunities(me: string | null, listings: Listing[], tickers: Ticker[], n = 3) {
  const offered = new Set(
    listings
      .filter((l) => me && l.ownerId === me && l.kind === 'offer' && l.status === 'active')
      .map((l) => categoryKey(l.category)),
  )
  return sortTickers(tickers, 'demand')
    .filter((t) => t.wants > t.offers && !offered.has(t.category))
    .slice(0, n)
}

/** "3m ago", "5h ago", "2d ago". */
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return '—'
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

export function ratioText(t: Pick<Ticker, 'wants' | 'offers' | 'demandRatio'>): string {
  if (t.demandRatio === null) return t.wants ? `${t.wants} : 0` : '—'
  if (t.wants === 0) return `0 : ${t.offers}`
  return `${t.demandRatio.toFixed(1)}×`
}

const WATCH_KEY = (user: string | null) => `hx:watch2:${user ?? 'guest'}`

export function loadWatchlist(user: string | null): Set<TickerKey> {
  try {
    const raw = localStorage.getItem(WATCH_KEY(user))
    return new Set(raw ? (JSON.parse(raw) as TickerKey[]) : [])
  } catch {
    return new Set()
  }
}

export function saveWatchlist(user: string | null, list: Set<TickerKey>) {
  try {
    localStorage.setItem(WATCH_KEY(user), JSON.stringify([...list]))
  } catch {
    // Storage full or blocked: the watchlist just won't persist.
  }
}
