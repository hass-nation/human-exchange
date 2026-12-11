import { describe, expect, it } from 'vitest'
import type { Candle } from './marketHistory'
import { change } from './marketHistory'
import { bands, checkAlerts, keyStats, makeAlert, movers, rebase } from './marketStats'

const day = (i: number, open: number, close: number, newWants = 0, newOffers = 0): Candle => ({
  t: i * 86_400_000,
  open,
  close,
  high: Math.max(open, close),
  low: Math.min(open, close),
  wants: 0,
  offers: 0,
  newWants,
  newOffers,
  volume: newWants + newOffers,
})

describe('bands', () => {
  it('is null until n days exist, then centres on the average', () => {
    const s = [1, 1, 1, 2, 2, 2].map((v, i) => day(i, v, v))
    const b = bands(s, 3, 2)
    expect(b.slice(0, 2)).toEqual([null, null])
    expect(b[2]).toEqual({ mid: 1, upper: 1, lower: 1 })
    expect(b[3]!.mid).toBeCloseTo(4 / 3)
    expect(b[3]!.upper).toBeGreaterThan(b[3]!.mid)
  })
  it('never goes below zero', () => {
    const s = [0.1, 3, 0.1].map((v, i) => day(i, v, v))
    expect(bands(s, 3, 3)[2]!.lower).toBe(0)
  })
})

describe('rebase', () => {
  it('starts the other line at the main line and keeps its % moves', () => {
    const main = [day(0, 2, 2), day(1, 2, 3)]
    const other = [day(0, 0.5, 0.5), day(1, 0.5, 1)]
    expect(rebase(main, other)).toEqual([2, 4])
  })
})

describe('keyStats', () => {
  it('reads range, balance days, volume and the closing streak', () => {
    const s = [day(0, 1, 0.8, 0, 2), day(1, 0.8, 1.2, 3, 0), day(2, 1.2, 1.5, 1, 0), day(3, 1.5, 1.6, 1, 0)]
    const k = keyStats(s)
    expect(k.high).toBe(1.6)
    expect(k.low).toBe(0.8)
    expect(k.daysTeachersNeeded).toBe(3)
    expect(k.newWants).toBe(5)
    expect(k.newOffers).toBe(2)
    expect(k.avgVolume).toBe(7 / 4)
    expect(k.busiestDay).toEqual({ t: 86_400_000, volume: 3 })
    expect(k.streak).toEqual({ dir: 'up', days: 3 })
  })
})

describe('movers', () => {
  const q = (key: string, open: number, close: number, vol: number) => {
    const series = [day(0, open, close, vol, 0)]
    return { key, series, change: change(series) }
  }
  it('ranks gainers, losers and the busiest, and counts breadth', () => {
    const m = movers([q('a', 1, 2, 1), q('b', 1, 1.5, 5), q('c', 2, 1, 0), q('d', 1, 1, 2)])
    expect(m.gainers.map((x) => x.key)).toEqual(['a', 'b'])
    expect(m.losers.map((x) => x.key)).toEqual(['c'])
    expect(m.active.map((x) => x.key)).toEqual(['b', 'd', 'a'])
    expect(m.breadth).toEqual({ advancing: 2, declining: 1, unchanged: 1 })
  })
})

describe('alerts', () => {
  const sym = { key: 'programming', symbol: 'CODE', label: 'Programming' }
  it('points away from the current value', () => {
    expect(makeAlert(sym, 2, 1.5, 0).dir).toBe('above')
    expect(makeAlert(sym, 1, 1.5, 0).dir).toBe('below')
  })
  it('fires once when the level is reached', () => {
    const a = makeAlert(sym, 2, 1.5, 0)
    const quiet = checkAlerts([a], new Map([['programming', 1.9]]), 1)
    expect(quiet.fired).toEqual([])
    const hit = checkAlerts(quiet.alerts, new Map([['programming', 2.1]]), 2)
    expect(hit.fired).toHaveLength(1)
    expect(hit.alerts[0]).toMatchObject({ firedAt: 2, firedValue: 2.1 })
    expect(checkAlerts(hit.alerts, new Map([['programming', 2.5]]), 3).fired).toEqual([])
  })
  it('ignores skills with no quote', () => {
    expect(checkAlerts([makeAlert(sym, 1, 2, 0)], new Map(), 1).fired).toEqual([])
  })
})
