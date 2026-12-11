import { describe, expect, it } from 'vitest'
import {
  ago,
  buildTickers,
  HISTORY_DAYS,
  opportunities,
  orderBook,
  positions,
  ratioText,
  signalFor,
  sortTickers,
  summarize,
  tape,
} from './market'
import { sampleMarket } from './sampleMarket'
import type { Category, Listing, ListingKind } from './types'

const NOW = Date.parse('2026-12-11T12:00:00Z')
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString()

let n = 0
function listing(
  owner: string,
  kind: ListingKind,
  category: Category,
  opts: Partial<Listing> = {},
): Listing {
  n += 1
  return {
    id: `l${n}`,
    ownerId: owner,
    kind,
    title: `${kind} ${category}`,
    category,
    tags: [],
    availability: 'flexible',
    availabilitySlots: ['weekday_day', 'weekday_evening', 'weekend'],
    deliveryMode: 'either',
    status: 'active',
    sessionMinutes: 45,
    createdAt: daysAgo(1),
    ...opts,
  }
}

const tick = (ls: Listing[], c: Category) => buildTickers(ls, NOW).find((t) => t.category === c)!

describe('signalFor', () => {
  it('reads the wants-to-offers balance', () => {
    expect(signalFor(0, 0)).toBe('quiet')
    expect(signalFor(2, 0)).toBe('teachers_needed')
    expect(signalFor(3, 2)).toBe('teachers_needed')
    expect(signalFor(2, 2)).toBe('balanced')
    expect(signalFor(2, 3)).toBe('learners_needed')
    expect(signalFor(0, 1)).toBe('learners_needed')
  })
})

describe('buildTickers', () => {
  it('makes one ticker per category, counting only active listings', () => {
    const ls = [
      listing('a', 'request', 'coding'),
      listing('b', 'request', 'coding'),
      listing('c', 'offer', 'coding'),
      listing('d', 'offer', 'coding', { status: 'paused' }),
    ]
    const tickers = buildTickers(ls, NOW)
    expect(tickers).toHaveLength(10)
    const code = tick(ls, 'coding')
    expect(code).toMatchObject({ symbol: 'CODE', wants: 2, offers: 1, traders: 3, demandRatio: 2 })
    expect(code.signal).toBe('teachers_needed')
    expect(tick(ls, 'music').signal).toBe('quiet')
  })

  it('buckets new listings by day and by week', () => {
    const ls = [
      listing('a', 'offer', 'maths', { createdAt: daysAgo(0) }),
      listing('b', 'offer', 'maths', { createdAt: daysAgo(0.1) }),
      listing('c', 'request', 'maths', { createdAt: daysAgo(9) }),
      listing('d', 'request', 'maths', { createdAt: daysAgo(40) }),
    ]
    const t = tick(ls, 'maths')
    expect(t.activity).toHaveLength(HISTORY_DAYS)
    expect(t.activity.reduce((a, b) => a + b, 0)).toBe(3) // 40 days ago is off the chart
    expect(t.activity[HISTORY_DAYS - 1]).toBeGreaterThanOrEqual(1)
    expect(t.thisWeek).toBe(2)
    expect(t.lastWeek).toBe(1)
  })

  it('ranks the most common tags', () => {
    const ls = [
      listing('a', 'offer', 'coding', { tags: ['python', 'debugging'] }),
      listing('b', 'request', 'coding', { tags: ['python'] }),
    ]
    expect(tick(ls, 'coding').topTags[0]).toEqual({ tag: 'python', count: 2 })
  })
})

describe('sortTickers and summarize', () => {
  const ls = [
    listing('a', 'request', 'coding'),
    listing('b', 'request', 'coding'),
    listing('c', 'request', 'coding'),
    listing('d', 'offer', 'coding'),
    listing('a', 'offer', 'languages'),
    listing('b', 'offer', 'languages'),
    listing('c', 'request', 'maths'),
  ]
  const tickers = buildTickers(ls, NOW)

  it('puts the biggest shortfall first and quiet skills last', () => {
    const sorted = sortTickers(tickers, 'demand')
    expect(sorted.slice(0, 2).map((t) => t.symbol)).toEqual(['CODE', 'MATH'])
    expect(sorted.at(-1)!.signal).toBe('quiet')
    expect(sortTickers(tickers, 'name')[0].label).toBe('Coding')
  })

  it('summarizes the whole market', () => {
    const s = summarize(tickers, ls, NOW)
    expect(s).toMatchObject({ listings: 7, wants: 4, offers: 3, traders: 4, newThisWeek: 7 })
    expect(s.hottest?.symbol).toBe('CODE')
  })

  it('suggests skills to teach, skipping ones I already offer', () => {
    expect(opportunities('a', ls, tickers).map((t) => t.symbol)).toEqual(['CODE', 'MATH'])
    expect(opportunities('d', ls, tickers).map((t) => t.symbol)).toEqual(['MATH'])
  })
})

describe('order book, tape and positions', () => {
  const ls = [
    listing('me', 'offer', 'coding', { tags: ['python'] }),
    listing('x', 'request', 'coding', { tags: ['python'], createdAt: daysAgo(2) }),
    listing('y', 'request', 'coding', { tags: ['java'], createdAt: daysAgo(0) }),
    listing('me', 'request', 'career'),
  ]
  const tickers = buildTickers(ls, NOW)

  it('splits a skill into wants and offers, newest first', () => {
    const book = orderBook(ls, 'coding')
    expect(book.wants.map((l) => l.ownerId)).toEqual(['y', 'x'])
    expect(book.offers).toHaveLength(1)
  })

  it('lists the newest listings with names', () => {
    const t = tape(ls, new Map([['y', { id: 'y', displayName: 'Yan', bio: '', campusLabel: null, remotePreference: 'either' }]]))
    expect(t[0]).toMatchObject({ side: 'want', symbol: 'CODE', who: 'Yan' })
    expect(t[1].who).toBe('A student')
    expect(tape(ls, new Map(), 12, 'me').find((i) => i.side === 'offer')!.who).toBe('You')
  })

  it("counts other students on the other side of each of my listings", () => {
    const p = positions('me', ls, tickers)
    expect(p).toHaveLength(2)
    const code = p.find((x) => x.listing.category === 'coding')!
    expect(code.counterparties).toBe(2)
    expect(code.closeFits).toBe(1)
    expect(p.find((x) => x.listing.category === 'career')!.counterparties).toBe(0)
  })
})

describe('formatting', () => {
  it('formats ratios and ages', () => {
    expect(ratioText({ wants: 3, offers: 2, demandRatio: 1.5 })).toBe('1.5×')
    expect(ratioText({ wants: 2, offers: 0, demandRatio: null })).toBe('2 : 0')
    expect(ratioText({ wants: 0, offers: 0, demandRatio: null })).toBe('—')
    expect(ratioText({ wants: 0, offers: 3, demandRatio: 0 })).toBe('0 : 3')
    expect(ago(new Date(NOW - 30_000).toISOString(), NOW)).toBe('just now')
    expect(ago(new Date(NOW - 5 * 3600_000).toISOString(), NOW)).toBe('5h ago')
    expect(ago(daysAgo(3), NOW)).toBe('3d ago')
  })
})

describe('sample market', () => {
  it('has activity in most skills and a clear shortage to show', () => {
    const { listings, profiles } = sampleMarket(NOW)
    const tickers = buildTickers(listings, NOW)
    expect(tickers.filter((t) => t.signal !== 'quiet').length).toBeGreaterThanOrEqual(8)
    expect(summarize(tickers, listings, NOW).hottest).not.toBeNull()
    expect(listings.every((l) => profiles.has(l.ownerId))).toBe(true)
  })
})
