import { describe, expect, it } from 'vitest'
import { candles, change, demandIndex, fmtChange, movingAverage } from './marketHistory'
import type { Listing, ListingKind } from './types'

const NOW = new Date(2026, 11, 11, 15, 0, 0).getTime() // local time, mid-afternoon
const at = (daysAgo: number, hour = 10) => {
  const d = new Date(NOW)
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hour, 0, 0, 0)
  return d.toISOString()
}

let n = 0
const L = (kind: ListingKind, createdAt: string, category = 'Programming', status: Listing['status'] = 'active'): Listing => ({
  id: `l${++n}`,
  ownerId: `o${n}`,
  kind,
  title: 't',
  category,
  tags: [],
  availabilitySlots: ['weekend'],
  deliveryMode: 'either',
  status,
  sessionMinutes: 30,
  createdAt,
})

describe('demandIndex', () => {
  it('is (wants + 1) / (offers + 1)', () => {
    expect(demandIndex(0, 0)).toBe(1)
    expect(demandIndex(3, 1)).toBe(2)
    expect(demandIndex(0, 3)).toBe(0.25)
  })
})

describe('candles', () => {
  const ls = [
    L('offer', at(20)), // before a 7-day window: sets the opening level
    L('request', at(3, 9)),
    L('request', at(3, 11)),
    L('offer', at(3, 12)),
    L('request', at(0, 8)),
    L('request', at(1), 'Maths'), // other category
    L('request', at(2), 'Programming', 'paused'), // not active
  ]

  it('returns one candle per day ending today', () => {
    const c = candles(ls, 'Programming', '7d', NOW)
    expect(c).toHaveLength(7)
    expect(new Date(c.at(-1)!.t).getDate()).toBe(new Date(NOW).getDate())
  })

  it('opens at the level set by older listings and walks each event for high/low', () => {
    const c = candles(ls, 'programming', '7d', NOW)
    expect(c[0].open).toBe(demandIndex(0, 1)) // one older offer
    const day = c[3] // three days ago
    expect(day.open).toBe(0.5)
    // request → 2/2=1, request → 3/2=1.5, offer → 3/3=1
    expect(day.high).toBe(1.5)
    expect(day.low).toBe(0.5)
    expect(day.close).toBe(1)
    expect(day).toMatchObject({ newWants: 2, newOffers: 1, volume: 3, wants: 2, offers: 2 })
    expect(c.at(-1)!.close).toBe(demandIndex(3, 2))
  })

  it('ignores other categories and inactive listings; null means the whole market', () => {
    expect(candles(ls, 'Programming', '7d', NOW).reduce((s, x) => s + x.volume, 0)).toBe(4)
    expect(candles(ls, null, '7d', NOW).reduce((s, x) => s + x.volume, 0)).toBe(5)
  })

  it('starts "all" at the first listing', () => {
    expect(candles(ls, 'Programming', 'all', NOW)).toHaveLength(21)
    expect(candles([], null, 'all', NOW)).toHaveLength(7)
  })
})

describe('movingAverage and change', () => {
  const c = candles([L('request', at(2)), L('request', at(1)), L('offer', at(0))], null, '7d', NOW)

  it('averages the last n closes', () => {
    const ma = movingAverage(c, 3)
    expect(ma.slice(0, 2)).toEqual([null, null])
    expect(ma.at(-1)).toBeCloseTo((2 + 3 + 1.5) / 3)
  })

  it('measures first open to last close', () => {
    const ch = change(c)
    expect(ch).toMatchObject({ first: 1, last: 1.5, abs: 0.5, pct: 50 })
    expect(fmtChange(ch)).toBe('+0.50 (+50.0%)')
    expect(fmtChange(change(candles([L('offer', at(0))], null, '7d', NOW)))).toBe('−0.50 (−50.0%)')
  })
})
