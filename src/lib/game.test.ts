import { describe, expect, it } from 'vitest'
import type { Candle } from './marketHistory'
import {
  badges,
  communityGoals,
  EMPTY_RECORD,
  levelFor,
  makeRound,
  quests,
  scoreCall,
  xpBreakdown,
  xpOf,
} from './game'
import type { Ticker } from './market'
import type { Exchange, Listing } from './types'

const stats = (o: Partial<Parameters<typeof xpOf>[0]> = {}) => ({
  completedSwaps: 0,
  activeSwaps: 0,
  activeListings: 0,
  taughtCategories: 0,
  profileComplete: false,
  ...o,
})

describe('xp', () => {
  it('adds up each source and caps listings', () => {
    const b = xpBreakdown(stats({ completedSwaps: 2, taughtCategories: 1, activeSwaps: 1, activeListings: 9, profileComplete: true }))
    expect(b.total).toBe(200 + 50 + 25 + 60 + 20)
    expect(b.lines.map((l) => l.xp)).toEqual([200, 50, 25, 60, 20])
  })
  it('levels at the thresholds', () => {
    expect(levelFor(0)).toMatchObject({ level: 1, name: 'Newcomer', next: 50, progress: 0 })
    expect(levelFor(49).level).toBe(1)
    expect(levelFor(50)).toMatchObject({ level: 2, floor: 50, next: 150 })
    expect(levelFor(100).progress).toBe(0.5)
    expect(levelFor(5000)).toMatchObject({ level: 6, name: 'Legend', next: null, progress: 1 })
  })
})

const listing = (id: string, kind: 'offer' | 'request', category: string, ownerId = 'me'): Listing =>
  ({ id, ownerId, kind, category, title: id, tags: [], availabilitySlots: ['weekend'], sessionMinutes: 30, deliveryMode: 'remote', status: 'active', createdAt: '2026-12-01T00:00:00Z', description: '' }) as unknown as Listing
const ticker = (category: string, wants: number, offers: number, signal: Ticker['signal']): Ticker =>
  ({ category, symbol: category.slice(0, 4).toUpperCase(), label: category[0].toUpperCase() + category.slice(1), wants, offers, signal }) as Ticker

describe('badges and quests', () => {
  const base = {
    me: 'me',
    profile: null,
    exchanges: [] as Exchange[],
    tickers: [ticker('programming', 8, 2, 'teachers_needed'), ticker('music', 1, 4, 'learners_needed')],
    stats: stats(),
    forecast: EMPTY_RECORD,
    alerts: 0,
    watching: 0,
  }
  it('earns Market maker for offering a short skill, not a crowded one', () => {
    const crowded = badges({ ...base, myListings: [listing('a', 'offer', 'Music')] })
    expect(crowded.find((b) => b.id === 'market-maker')!.earned).toBe(false)
    const short = badges({ ...base, myListings: [listing('a', 'offer', 'Programming'), listing('b', 'request', 'Music')] })
    expect(short.find((b) => b.id === 'market-maker')!.earned).toBe(true)
    expect(short.find((b) => b.id === 'two-way')!.earned).toBe(true)
    expect(short.find((b) => b.id === 'polymath')!.progress).toEqual([1, 3])
  })
  it('points the teaching quest at the biggest shortage and sinks done quests', () => {
    const q = quests({ ...base, myListings: [listing('b', 'request', 'Music')], incoming: 0 })
    const teach = q.find((x) => x.id === 'offer-hot')!
    expect(teach.title).toContain('Programming')
    expect(teach.to).toBe('/skills?new=offer&category=Programming')
    expect(q.at(-1)!.done).toBe(true)
    expect(q.find((x) => x.id === 'request')!.done).toBe(true)
  })
})

const series = (closes: number[], volume = 1): Candle[] =>
  closes.map((c, i) => ({ t: i, open: c, high: c, low: c, close: c, wants: 0, offers: 0, newWants: volume, newOffers: 0, volume }))

describe('forecast', () => {
  it('shows 14 days, hides 7, and answers from the real outcome', () => {
    const closes = [...Array(14).fill(1), 1, 1, 1, 1, 1, 1, 2]
    const r = makeRound([{ key: 'k', symbol: 'K', label: 'K', series: series(closes) }], () => 0)!
    expect(r.shown).toHaveLength(14)
    expect(r.hidden).toHaveLength(7)
    expect(r.answer).toBe('up')
  })
  it('returns null when nothing moved', () => {
    expect(makeRound([{ key: 'k', symbol: 'K', label: 'K', series: series(Array(30).fill(1)) }])).toBeNull()
  })
  it('tracks streaks', () => {
    let r = EMPTY_RECORD
    for (const right of [true, true, true, false, true]) r = scoreCall(r, right)
    expect(r).toEqual({ played: 5, correct: 4, streak: 1, best: 3 })
  })
})

describe('community goals', () => {
  it('asks for teachers in the biggest shortages and sets weekly targets', () => {
    const g = communityGoals([ticker('programming', 8, 2, 'teachers_needed'), ticker('music', 1, 4, 'learners_needed')], 6, 12, {
      swapsCompletedTotal: 9,
      swapsCompletedWeek: 3,
      swapsAcceptedOpen: 2,
    })
    expect(g.map((x) => x.id)).toEqual(['balance-programming', 'listings-week', 'swaps-week'])
    expect(g[0]).toMatchObject({ have: 2, need: 8 })
    expect(g[1].need).toBe(15)
    expect(g[2]).toMatchObject({ have: 3, need: 5 })
  })
})
