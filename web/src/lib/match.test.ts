import { describe, expect, it } from 'vitest'
import type { Listing, Profile } from '../types'
import { commonDelivery, evaluateLeg, findReciprocalMatches } from './match'
import { DEMO_SCRIPT, SEED_LISTINGS, SEED_PROFILES } from '../services/seed'

let i = 0
const withIds = (owner: string, ls: (typeof DEMO_SCRIPT)[string]): Listing[] =>
  ls.map((l) => ({ ...l, id: `t-${++i}`, owner_id: owner, status: 'active', created_at: '' }))

const demoListings = () => [
  ...SEED_LISTINGS,
  ...withIds('u-aisha', DEMO_SCRIPT['u-aisha']),
  ...withIds('u-maya', DEMO_SCRIPT['u-maya']),
]

describe('commonDelivery', () => {
  it('treats "either" as a wildcard and rejects remote vs in-person', () => {
    expect(commonDelivery('either', 'remote')).toBe('remote')
    expect(commonDelivery('in_person', 'either')).toBe('in_person')
    expect(commonDelivery('either', 'either')).toBe('either')
    expect(commonDelivery('remote', 'in_person')).toBeNull()
  })
})

describe('evaluateLeg', () => {
  const [offer, request] = [
    ...withIds('a', [DEMO_SCRIPT['u-aisha'][0]]),
    ...withIds('b', [DEMO_SCRIPT['u-maya'][1]]),
  ]

  it('scores a compatible offer→request leg', () => {
    const leg = evaluateLeg(offer, request)!
    expect(leg.sharedTags).toEqual(['python'])
    expect(leg.sharedSlots).toEqual(['weekday_evenings'])
    expect(leg.delivery).toBe('remote')
  })

  it('rejects self-matches, wrong kinds, paused listings and mismatched categories', () => {
    expect(evaluateLeg(offer, { ...request, owner_id: offer.owner_id })).toBeNull()
    expect(evaluateLeg(request, offer)).toBeNull()
    expect(evaluateLeg(offer, { ...request, status: 'paused' })).toBeNull()
    expect(evaluateLeg(offer, { ...request, category: 'careers' })).toBeNull()
  })

  it('rejects impractical legs: no shared time or incompatible delivery', () => {
    expect(evaluateLeg(offer, { ...request, availability: ['weekday_mornings'] })).toBeNull()
    expect(
      evaluateLeg({ ...offer, delivery_mode: 'in_person' }, { ...request, delivery_mode: 'remote' }),
    ).toBeNull()
  })

  it('matches tags case-insensitively', () => {
    const leg = evaluateLeg({ ...offer, tags: ['  PYTHON '] }, request)!
    expect(leg.sharedTags).toEqual(['python'])
  })
})

describe('findReciprocalMatches', () => {
  it('proposes Maya to Aisha (and vice versa) as the demo pair', () => {
    const listings = demoListings()
    const forAisha = findReciprocalMatches('u-aisha', listings, SEED_PROFILES)
    expect(forAisha[0].partner.id).toBe('u-maya')
    expect(forAisha[0].give.offer.title).toBe('Python help')
    expect(forAisha[0].receive.offer.title).toBe('CV feedback')
    expect(forAisha[0].headline).toBe(
      'You offer “Python help”; Maya wants “Python help” and can offer “CV feedback”.',
    )

    const forMaya = findReciprocalMatches('u-maya', listings, SEED_PROFILES)
    expect(forMaya[0].partner.id).toBe('u-aisha')
  })

  it('only returns two-way swaps, never one-way help', () => {
    // Priya wants pandas (Aisha could teach) but offers design, which Aisha
    // did not request — so no reciprocal match.
    const forAisha = findReciprocalMatches('u-aisha', demoListings(), SEED_PROFILES)
    expect(forAisha.map((m) => m.partner.id)).not.toContain('u-priya')
  })

  it('returns nothing until the user has both an offer and a request', () => {
    const listings = [...SEED_LISTINGS, ...withIds('u-aisha', [DEMO_SCRIPT['u-aisha'][0]])]
    expect(findReciprocalMatches('u-aisha', listings, SEED_PROFILES)).toEqual([])
  })

  it('explanations only cite facts present in the inputs', () => {
    const [m] = findReciprocalMatches('u-aisha', demoListings(), SEED_PROFILES)
    const text = m.reasons.join(' ')
    for (const tag of [...m.give.sharedTags, ...m.receive.sharedTags]) {
      expect(text).toContain(tag)
    }
    expect(text).toContain('weekday evenings')
    expect(text).toContain('remotely')
  })

  it('is deterministic regardless of input order', () => {
    const listings = demoListings()
    const a = findReciprocalMatches('u-aisha', listings, SEED_PROFILES)
    const b = findReciprocalMatches('u-aisha', [...listings].reverse(), [...SEED_PROFILES].reverse())
    expect(b.map((m) => m.key)).toEqual(a.map((m) => m.key))
  })

  it('ranks the better-overlapping partner first', () => {
    const profiles: Profile[] = [
      ...SEED_PROFILES,
      { id: 'u-x', display_name: 'Xan', bio: '', campus_label: null, remote_preference: 'remote', interests: [] },
    ]
    const weak: Listing[] = [
      { id: 'x1', owner_id: 'u-x', kind: 'request', title: 'Coding', category: 'programming', tags: [], availability: ['weekends'], session_minutes: 30, delivery_mode: 'either', status: 'active', created_at: '' },
      { id: 'x2', owner_id: 'u-x', kind: 'offer', title: 'Careers chat', category: 'careers', tags: [], availability: ['weekday_evenings'], session_minutes: 30, delivery_mode: 'either', status: 'active', created_at: '' },
    ]
    const ms = findReciprocalMatches('u-aisha', [...demoListings(), ...weak], profiles)
    expect(ms.map((m) => m.partner.id)).toEqual(['u-maya', 'u-x'])
  })
})
