/**
 * The game layer: XP and levels, badges, quests, the forecast challenge and
 * community goals.
 *
 * Rules of the game (kept in line with the README's no-cash rule):
 * - XP can't be spent, traded or turned into anything. It is only a record.
 * - XP comes only from activity the server can count (supabase/migrations/
 *   0004_xp.sql), so every student sees the same number for everyone.
 *   Things that only live in one browser (forecasts, alerts) earn badges,
 *   never XP.
 * - Badges and quests are private to the student; XP and level are public.
 */
import type { Candle } from './marketHistory'
import type { Ticker } from './market'
import type { Exchange, Listing, Profile } from './types'
import { categoryKey } from './types'

/* ---------- XP and levels ---------- */

export interface XpStats {
  completedSwaps: number
  activeSwaps: number
  activeListings: number
  taughtCategories: number
  profileComplete: boolean
}

export const XP_RULES = {
  completedSwap: 100,
  activeSwap: 25,
  taughtCategory: 50,
  listing: 10,
  listingCap: 6,
  profile: 20,
} as const

export interface XpLine {
  label: string
  xp: number
}

/** XP with a line-by-line breakdown, so the total is never a mystery. */
export function xpBreakdown(s: XpStats): { total: number; lines: XpLine[] } {
  const counted = Math.min(s.activeListings, XP_RULES.listingCap)
  const lines: XpLine[] = [
    { label: `${s.completedSwaps} completed ${s.completedSwaps === 1 ? 'swap' : 'swaps'} × ${XP_RULES.completedSwap}`, xp: s.completedSwaps * XP_RULES.completedSwap },
    { label: `${s.taughtCategories} ${s.taughtCategories === 1 ? 'skill area' : 'skill areas'} taught × ${XP_RULES.taughtCategory}`, xp: s.taughtCategories * XP_RULES.taughtCategory },
    { label: `${s.activeSwaps} ${s.activeSwaps === 1 ? 'swap' : 'swaps'} in progress × ${XP_RULES.activeSwap}`, xp: s.activeSwaps * XP_RULES.activeSwap },
    { label: `${counted} open ${counted === 1 ? 'listing' : 'listings'} × ${XP_RULES.listing} (up to ${XP_RULES.listingCap})`, xp: counted * XP_RULES.listing },
    { label: 'Profile with a bio and interests', xp: s.profileComplete ? XP_RULES.profile : 0 },
  ]
  return { total: lines.reduce((t, l) => t + l.xp, 0), lines }
}

export const xpOf = (s: XpStats) => xpBreakdown(s).total

export const LEVELS = [
  { level: 1, name: 'Newcomer', min: 0 },
  { level: 2, name: 'Explorer', min: 50 },
  { level: 3, name: 'Swapper', min: 150 },
  { level: 4, name: 'Mentor', min: 300 },
  { level: 5, name: 'Expert', min: 600 },
  { level: 6, name: 'Legend', min: 1000 },
] as const

export interface LevelInfo {
  level: number
  name: string
  xp: number
  /** XP where this level starts and the next begins (null at the top). */
  floor: number
  next: number | null
  /** 0–1 progress to the next level. */
  progress: number
}

export function levelFor(xp: number): LevelInfo {
  let i = 0
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].min) i += 1
  const cur = LEVELS[i]
  const next = LEVELS[i + 1]?.min ?? null
  return {
    level: cur.level,
    name: cur.name,
    xp,
    floor: cur.min,
    next,
    progress: next === null ? 1 : (xp - cur.min) / (next - cur.min),
  }
}

/** XP stats for the signed-in student from their own data, used when the
 * server function isn't deployed yet. Matches 0004_xp.sql. */
export function localXpStats(me: string, profile: Profile | null, listings: Listing[], exchanges: Exchange[], offerCategory: (id: string) => string | undefined): XpStats {
  const mine = exchanges.filter((e) => e.proposerId === me || e.recipientId === me)
  const completed = mine.filter((e) => e.status === 'completed')
  const taught = new Set(
    completed
      .map((e) => offerCategory(e.proposerId === me ? e.proposerOfferListingId : e.recipientOfferListingId))
      .filter((c): c is string => Boolean(c))
      .map(categoryKey),
  )
  return {
    completedSwaps: completed.length,
    activeSwaps: mine.filter((e) => e.status === 'accepted').length,
    activeListings: listings.filter((l) => l.ownerId === me && l.status === 'active').length,
    taughtCategories: taught.size,
    profileComplete: Boolean(profile && profile.bio.trim() && profile.interests.length),
  }
}

/* ---------- Badges ---------- */

export interface Badge {
  id: string
  icon: string
  name: string
  how: string
  earned: boolean
  /** [have, need] for badges that count up. */
  progress?: [number, number]
}

export interface GameInput {
  me: string
  profile: Profile | null
  myListings: Listing[]
  exchanges: Exchange[]
  tickers: Ticker[]
  stats: XpStats
  forecast: ForecastRecord
  alerts: number
  watching: number
}

const count = (have: number, need: number): Pick<Badge, 'earned' | 'progress'> => ({
  earned: have >= need,
  progress: [Math.min(have, need), need],
})

export function badges(g: GameInput): Badge[] {
  const active = g.myListings.filter((l) => l.status === 'active')
  const offers = active.filter((l) => l.kind === 'offer')
  const requests = active.filter((l) => l.kind === 'request')
  const hot = new Set(g.tickers.filter((t) => t.signal === 'teachers_needed').map((t) => t.category))
  const mine = g.exchanges.filter((e) => e.proposerId === g.me || e.recipientId === g.me)
  const offerCats = new Set(offers.map((l) => categoryKey(l.category)))
  return [
    { id: 'first-listing', icon: '📌', name: 'Open for business', how: 'Post your first listing', ...count(g.myListings.length, 1) },
    { id: 'two-way', icon: '🔁', name: 'Two-way street', how: 'Have an offer and a request open at once', earned: offers.length > 0 && requests.length > 0 },
    { id: 'market-maker', icon: '📈', name: 'Market maker', how: 'Offer a skill where teachers are needed', earned: offers.some((l) => hot.has(categoryKey(l.category))) },
    { id: 'polymath', icon: '🧠', name: 'Polymath', how: 'Offer skills in 3 different areas', ...count(offerCats.size, 3) },
    { id: 'deal-maker', icon: '🤝', name: 'Deal maker', how: 'Propose a swap', earned: mine.some((e) => e.proposerId === g.me) },
    { id: 'handshake', icon: '✅', name: 'Handshake', how: 'Get a swap accepted', earned: mine.some((e) => e.status === 'accepted' || e.status === 'completed') },
    { id: 'first-swap', icon: '🎓', name: 'First swap', how: 'Complete a swap', ...count(g.stats.completedSwaps, 1) },
    { id: 'regular', icon: '🔥', name: 'Regular', how: 'Complete 3 swaps', ...count(g.stats.completedSwaps, 3) },
    { id: 'teacher', icon: '🍎', name: 'Teacher of many', how: 'Teach in 2 different areas', ...count(g.stats.taughtCategories, 2) },
    { id: 'analyst', icon: '🔮', name: 'Analyst', how: 'Call 5 forecasts right', ...count(g.forecast.correct, 5) },
    { id: 'hot-hand', icon: '🎯', name: 'Hot hand', how: 'Call 3 forecasts right in a row', ...count(g.forecast.best, 3) },
    { id: 'watcher', icon: '⭐', name: 'Market watcher', how: 'Pin a skill or set a price alert', earned: g.watching + g.alerts > 0 },
  ]
}

/* ---------- Quests ---------- */

export interface Quest {
  id: string
  title: string
  detail: string
  done: boolean
  to: string
  reward: string
}

/** Next steps, in the order of the demo flow. Done quests sink to the end. */
export function quests(g: GameInput & { incoming: number }): Quest[] {
  const active = g.myListings.filter((l) => l.status === 'active')
  const hottest = g.tickers.filter((t) => t.signal === 'teachers_needed').sort((a, b) => b.wants - b.offers - (a.wants - a.offers))[0]
  const offersHot = active.some((l) => l.kind === 'offer' && hottest && categoryKey(l.category) === hottest.category)
  const mine = g.exchanges.filter((e) => e.proposerId === g.me || e.recipientId === g.me)
  const list: Quest[] = [
    {
      id: 'profile',
      title: 'Finish your profile',
      detail: 'Add a short bio and at least one interest.',
      done: g.stats.profileComplete,
      to: '/profile',
      reward: `+${XP_RULES.profile} XP`,
    },
    {
      id: 'offer-hot',
      title: hottest ? `Teach where it's needed: ${hottest.label}` : 'Offer a skill people want',
      detail: hottest
        ? `${hottest.wants} want ${hottest.label.toLowerCase()}, only ${hottest.offers} can teach it.`
        : 'Post an offer in any skill.',
      done: hottest ? offersHot : active.some((l) => l.kind === 'offer'),
      to: hottest ? `/skills?new=offer&category=${encodeURIComponent(hottest.label)}` : '/skills?new=offer',
      reward: `+${XP_RULES.listing} XP · Market maker badge`,
    },
    {
      id: 'request',
      title: 'Ask to learn something',
      detail: 'Post a request so matches can find you.',
      done: active.some((l) => l.kind === 'request'),
      to: '/skills?new=request',
      reward: `+${XP_RULES.listing} XP`,
    },
    {
      id: 'reply',
      title: g.incoming ? `Reply to ${g.incoming} swap ${g.incoming === 1 ? 'proposal' : 'proposals'}` : 'Reply to a proposal',
      detail: 'Accept or decline swaps sent to you.',
      done: g.incoming === 0 && mine.some((e) => e.recipientId === g.me && e.status !== 'proposed'),
      to: '/exchanges',
      reward: `+${XP_RULES.activeSwap} XP when accepted`,
    },
    {
      id: 'propose',
      title: 'Propose a swap',
      detail: 'Pick a two-way match and send it.',
      done: mine.some((e) => e.proposerId === g.me),
      to: '/matches',
      reward: 'Deal maker badge',
    },
    {
      id: 'complete',
      title: 'Complete a swap',
      detail: 'Meet, swap skills, and both confirm it happened.',
      done: g.stats.completedSwaps > 0,
      to: '/exchanges',
      reward: `+${XP_RULES.completedSwap} XP · +${XP_RULES.taughtCategory} per new area taught`,
    },
    {
      id: 'forecast',
      title: 'Play 3 forecast rounds',
      detail: 'Call where a skill’s demand went next, on the Market.',
      done: g.forecast.played >= 3,
      to: '/market?tab=forecast',
      reward: 'Analyst badge progress',
    },
  ]
  return [...list.filter((q) => !q.done), ...list.filter((q) => q.done)]
}

/* ---------- Forecast challenge ---------- */

export interface ForecastSeries {
  key: string
  symbol: string
  label: string
  /** Full daily history, oldest first. */
  series: Candle[]
}

export interface ForecastRound {
  key: string
  symbol: string
  label: string
  /** The days shown before the call. */
  shown: Candle[]
  /** The days revealed after the call. */
  hidden: Candle[]
  answer: 'up' | 'down'
}

export const FORECAST_SHOWN = 14
export const FORECAST_AHEAD = 7

/**
 * A round from real history: show 14 days of one skill, hide the next 7,
 * and ask whether demand ended higher or lower. Flat outcomes are skipped.
 * Returns null when no skill has enough movement to play.
 */
export function makeRound(pool: ForecastSeries[], rng: () => number = Math.random): ForecastRound | null {
  const options: { s: ForecastSeries; cut: number; answer: 'up' | 'down' }[] = []
  for (const s of pool) {
    for (let cut = FORECAST_SHOWN - 1; cut + FORECAST_AHEAD < s.series.length; cut++) {
      const from = s.series[cut].close
      const to = s.series[cut + FORECAST_AHEAD].close
      if (Math.abs(to - from) < 0.01) continue
      // Skip windows where nothing happened in the shown part either.
      const shown = s.series.slice(cut + 1 - FORECAST_SHOWN, cut + 1)
      if (shown.every((c) => c.volume === 0)) continue
      options.push({ s, cut, answer: to > from ? 'up' : 'down' })
    }
  }
  if (!options.length) return null
  const pick = options[Math.floor(rng() * options.length) % options.length]
  return {
    key: pick.s.key,
    symbol: pick.s.symbol,
    label: pick.s.label,
    shown: pick.s.series.slice(pick.cut + 1 - FORECAST_SHOWN, pick.cut + 1),
    hidden: pick.s.series.slice(pick.cut + 1, pick.cut + 1 + FORECAST_AHEAD),
    answer: pick.answer,
  }
}

export interface ForecastRecord {
  played: number
  correct: number
  streak: number
  best: number
}

export const EMPTY_RECORD: ForecastRecord = { played: 0, correct: 0, streak: 0, best: 0 }

export function scoreCall(r: ForecastRecord, right: boolean): ForecastRecord {
  const streak = right ? r.streak + 1 : 0
  return { played: r.played + 1, correct: r.correct + (right ? 1 : 0), streak, best: Math.max(r.best, streak) }
}

const forecastKey = (me: string | null) => `hx:forecast:${me ?? 'guest'}`

export function loadRecord(me: string | null): ForecastRecord {
  try {
    const r = JSON.parse(localStorage.getItem(forecastKey(me)) ?? 'null')
    if (r && [r.played, r.correct, r.streak, r.best].every((n) => Number.isInteger(n) && n >= 0)) return r
  } catch {
    /* fall through */
  }
  return { ...EMPTY_RECORD }
}

export function saveRecord(me: string | null, r: ForecastRecord) {
  try {
    localStorage.setItem(forecastKey(me), JSON.stringify(r))
  } catch {
    /* private mode: the record lasts for this visit */
  }
}

/* ---------- Community goals ---------- */

export interface Goal {
  id: string
  title: string
  detail: string
  have: number
  need: number
  to?: string
  action?: string
}

export interface CommunityStats {
  swapsCompletedTotal: number
  swapsCompletedWeek: number
  swapsAcceptedOpen: number
}

const roundUp = (v: number, step: number) => Math.ceil(v / step) * step

/** Campus-wide goals from public numbers only. */
export function communityGoals(tickers: Ticker[], newThisWeek: number, lastWeek: number, stats: CommunityStats | null): Goal[] {
  const goals: Goal[] = []
  const short = tickers
    .filter((t) => t.signal === 'teachers_needed')
    .sort((a, b) => b.wants - b.offers - (a.wants - a.offers))
    .slice(0, 2)
  for (const t of short) {
    goals.push({
      id: `balance-${t.category}`,
      title: `Balance ${t.symbol}`,
      detail: `${t.wants - t.offers} more ${t.wants - t.offers === 1 ? 'teacher' : 'teachers'} would match every ${t.label.toLowerCase()} learner.`,
      have: t.offers,
      need: t.wants,
      to: `/skills?new=offer&category=${encodeURIComponent(t.label)}`,
      action: `Teach ${t.label.toLowerCase()}`,
    })
  }
  goals.push({
    id: 'listings-week',
    title: 'Listings this week',
    detail: lastWeek ? `Beat last week's ${lastWeek} by a quarter.` : 'Get the market moving.',
    have: newThisWeek,
    need: Math.max(10, roundUp(lastWeek * 1.25, 5)),
    to: '/skills?new=offer',
    action: 'Post a listing',
  })
  if (stats) {
    goals.push({
      id: 'swaps-week',
      title: 'Swaps completed this week',
      detail: `${stats.swapsAcceptedOpen} ${stats.swapsAcceptedOpen === 1 ? 'swap is' : 'swaps are'} under way right now.`,
      have: stats.swapsCompletedWeek,
      need: Math.max(5, roundUp(stats.swapsCompletedWeek + 1, 5)),
      to: '/matches',
      action: 'Find a swap',
    })
  }
  return goals
}
