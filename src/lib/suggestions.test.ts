import { describe, expect, it } from 'vitest'
import { findReciprocalMatches, type SkillListing } from '../domain/matching'
import { humanizeReason, returnLeg, suggestionsFor, swapKey } from './suggestions'
import type { Exchange } from './types'

const L = (
  id: string,
  ownerId: string,
  kind: SkillListing['kind'],
  title: string,
  category: string,
  tags: string[],
  slots = ['weekday_evening'],
): SkillListing => ({
  id, ownerId, kind, title, category, tags,
  availabilitySlots: slots, deliveryMode: 'either', status: 'active',
})

// Synthetic demo pair from the README, plus a bystander.
const listings: SkillListing[] = [
  L('a-off', 'aisha', 'offer', 'Python help', 'coding', ['python']),
  L('a-req', 'aisha', 'request', 'CV feedback', 'career', ['cv']),
  L('m-off', 'maya', 'offer', 'CV feedback', 'career', ['cv']),
  L('m-req', 'maya', 'request', 'Python help', 'coding', ['python']),
  L('s-off', 'sam', 'offer', 'Guitar', 'music', ['guitar']),
  L('s-req', 'sam', 'request', 'Calculus', 'maths', ['calculus']),
]
const matches = findReciprocalMatches(listings)

const exchange = (
  status: Exchange['status'],
  leg: [string, string] = ['m-off', 'a-req'],
  proposerId = 'maya',
  recipientId = 'aisha',
): Exchange => ({
  id: 'ex1', proposerId, recipientId,
  offerListingId: leg[0], requestListingId: leg[1],
  status, proposerCompleted: false, recipientCompleted: false,
  createdAt: '', updatedAt: '', respondedAt: null, completedAt: null,
})

describe('suggestionsFor', () => {
  it('orients the same match correctly for both students', () => {
    const [forAisha] = suggestionsFor('aisha', matches, [], new Set())
    expect(forAisha.partnerId).toBe('maya')
    expect(forAisha.myOffer.id).toBe('a-off')
    expect(forAisha.theirOffer.id).toBe('m-off')

    const [forMaya] = suggestionsFor('maya', matches, [], new Set())
    expect(forMaya.partnerId).toBe('aisha')
    expect(forMaya.myOffer.id).toBe('m-off')
    expect(forMaya.myRequest.id).toBe('m-req')
    expect(forMaya.viewerIs).not.toBe(forAisha.viewerIs)
    expect(forMaya.key).toBe(forAisha.key)
  })

  it('shows nothing to an uninvolved student', () => {
    expect(suggestionsFor('sam', matches, [], new Set())).toEqual([])
  })

  it('hides passed suggestions', () => {
    const key = swapKey(['a-off', 'a-req', 'm-off', 'm-req'])
    expect(suggestionsFor('aisha', matches, [], new Set([key]))).toEqual([])
  })

  it('finds a live exchange on either leg, whoever proposed it', () => {
    // Maya proposed her CV offer for Aisha's CV request.
    expect(suggestionsFor('aisha', matches, [exchange('proposed')], new Set())[0].existing?.id).toBe('ex1')
    // Aisha proposed her Python offer for Maya's Python request.
    const mine = exchange('accepted', ['a-off', 'm-req'], 'aisha', 'maya')
    expect(suggestionsFor('aisha', matches, [mine], new Set())[0].existing?.id).toBe('ex1')
    expect(suggestionsFor('maya', matches, [mine], new Set())[0].existing?.id).toBe('ex1')
  })

  it('ignores declined and cancelled exchanges so the pair can be proposed again', () => {
    const [s] = suggestionsFor('aisha', matches, [exchange('declined')], new Set())
    expect(s.existing).toBeNull()
  })

  it('collapses several valid combinations with one partner into one suggestion', () => {
    const more = [...listings, L('a-off2', 'aisha', 'offer', 'Pandas', 'coding', ['python', 'pandas'])]
    const ss = suggestionsFor('aisha', findReciprocalMatches(more), [], new Set())
    expect(ss).toHaveLength(1)
    expect(ss[0].alternatives).toBe(1)
  })
})

describe('returnLeg', () => {
  it('derives what the recipient teaches back', () => {
    const leg = returnLeg(exchange('accepted', ['a-off', 'm-req'], 'aisha', 'maya'), listings)
    expect(leg?.offer.id).toBe('m-off')
    expect(leg?.request.id).toBe('a-req')
  })

  it('works when the other student proposed', () => {
    const leg = returnLeg(exchange('accepted', ['m-off', 'a-req'], 'maya', 'aisha'), listings)
    expect(leg?.offer.id).toBe('a-off')
    expect(leg?.request.id).toBe('m-req')
  })

  it('returns null rather than guessing when no current listing fits', () => {
    const withoutCvOffer = listings.filter((l) => l.id !== 'm-off')
    expect(returnLeg(exchange('accepted', ['a-off', 'm-req'], 'aisha', 'maya'), withoutCvOffer)).toBeNull()
  })
})

describe('humanizeReason', () => {
  const [m] = matches
  const h = (r: string, v: 'A' | 'B') => humanizeReason(r, v, 'Maya')

  it('speaks to the viewer and names the partner', () => {
    expect(h('Student A offers “Python help”, which matches Student B’s request for “Python help”.', 'A')).toBe(
      'You offer “Python help”, which matches Maya’s request for “Python help”.',
    )
    expect(h('Student B offers “CV feedback”, which matches Student A’s request for “CV feedback”.', 'A')).toBe(
      'Maya offers “CV feedback”, which matches your request for “CV feedback”.',
    )
  })

  it('uses labels for categories, availability and meeting modes', () => {
    expect(h('The first skill pair shares the category “career”.', 'A')).toBe(
      'The first skill pair shares the category “Careers & CVs”.',
    )
    expect(h('You share availability: weekday_evening, weekend.', 'A')).toBe(
      'You share availability: weekday evenings, weekends.',
    )
    expect(h('You can meet by remote or in_person.', 'A')).toBe('You can meet remotely or in person.')
  })

  it('leaves no Student A/B or raw identifiers in real matcher output', () => {
    const text = m.reasons.map((r) => h(r, 'A')).join(' ')
    expect(text).not.toMatch(/Student [AB]|weekday_|in_person/)
  })
})

describe('backend seed data (supabase/seed.sql on the backend branch)', () => {
  // As seeded: the Python leg is weekday evenings, the CV leg is weekends.
  const seed: SkillListing[] = [
    { ...L('a-py', 'aisha', 'offer', 'Python', 'coding', ['python'], ['weekday_evening']) },
    { ...L('a-cv', 'aisha', 'request', 'CV feedback', 'career', ['cv'], ['weekend']), deliveryMode: 'remote' },
    { ...L('m-cv', 'maya', 'offer', 'CV feedback', 'career', ['cv'], ['weekend']), deliveryMode: 'remote' },
    { ...L('m-py', 'maya', 'request', 'Python help', 'coding', ['python'], ['weekday_evening']), deliveryMode: 'remote' },
  ]

  it('documents that the shared matcher needs ONE slot across all four listings, so the seeded pair does not match', () => {
    // Each session has its own shared time, but no single slot covers both.
    // Needs a decision: per-leg availability in the matcher, or a seed fix.
    expect(findReciprocalMatches(seed)).toHaveLength(0)
  })
})
