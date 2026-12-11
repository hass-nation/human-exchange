import { describe, expect, it } from 'vitest'
import { findReciprocalMatches, type SkillListing } from '../domain/matching'
import { confirmations, humanizeReason, sidesFor, suggestionsFor, swapKey } from './suggestions'
import type { Exchange } from './types'
import seedSql from '../../supabase/seed.sql?raw'

const L = (
  id: string,
  ownerId: string,
  kind: SkillListing['kind'],
  title: string,
  category: string,
  tags: string[],
  slots = ['weekday-evening'],
): SkillListing => ({
  id, ownerId, kind, title, category, tags,
  availabilitySlots: slots, deliveryMode: 'either', status: 'active',
})

// Synthetic demo pair from the README, plus a bystander.
const listings: SkillListing[] = [
  L('a-off', 'aisha', 'offer', 'Python help', 'Programming', ['python']),
  L('a-req', 'aisha', 'request', 'CV feedback', 'Careers', ['cv']),
  L('m-off', 'maya', 'offer', 'CV feedback', 'Careers', ['cv']),
  L('m-req', 'maya', 'request', 'Python help', 'Programming', ['python']),
  L('s-off', 'sam', 'offer', 'Guitar', 'Music', ['guitar']),
  L('s-req', 'sam', 'request', 'Calculus', 'Maths', ['calculus']),
]
const matches = findReciprocalMatches(listings)

/** Maya proposes by default: her offer and request, then Aisha's. */
const exchange = (status: Exchange['status'], proposer: 'maya' | 'aisha' = 'maya'): Exchange => ({
  id: 'ex1',
  proposerId: proposer,
  recipientId: proposer === 'maya' ? 'aisha' : 'maya',
  proposerOfferListingId: proposer === 'maya' ? 'm-off' : 'a-off',
  proposerRequestListingId: proposer === 'maya' ? 'm-req' : 'a-req',
  recipientOfferListingId: proposer === 'maya' ? 'a-off' : 'm-off',
  recipientRequestListingId: proposer === 'maya' ? 'a-req' : 'm-req',
  status,
  proposerConfirmedAt: null,
  recipientConfirmedAt: null,
  createdAt: '',
  updatedAt: '',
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

  it('finds a live exchange for the same four listings, whoever proposed it', () => {
    expect(suggestionsFor('aisha', matches, [exchange('proposed')], new Set())[0].existing?.id).toBe('ex1')
    const mine = exchange('accepted', 'aisha')
    expect(suggestionsFor('aisha', matches, [mine], new Set())[0].existing?.id).toBe('ex1')
    expect(suggestionsFor('maya', matches, [mine], new Set())[0].existing?.id).toBe('ex1')
  })

  it('ignores declined and cancelled exchanges so the pair can be proposed again', () => {
    const [s] = suggestionsFor('aisha', matches, [exchange('declined')], new Set())
    expect(s.existing).toBeNull()
  })

  it('collapses several valid combinations with one partner into one suggestion', () => {
    const more = [...listings, L('a-off2', 'aisha', 'offer', 'Pandas', 'Programming', ['python', 'pandas'])]
    const ss = suggestionsFor('aisha', findReciprocalMatches(more), [], new Set())
    expect(ss).toHaveLength(1)
    expect(ss[0].alternatives).toBe(1)
  })
})

describe('sidesFor and confirmations', () => {
  it('maps the stored proposer/recipient columns to my side', () => {
    const e = exchange('accepted', 'maya')
    expect(sidesFor(e, 'maya')).toMatchObject({ iAmProposer: true, partnerId: 'aisha', myOfferId: 'm-off', theirOfferId: 'a-off' })
    expect(sidesFor(e, 'aisha')).toMatchObject({
      iAmProposer: false,
      partnerId: 'maya',
      myOfferId: 'a-off',
      theirRequestId: 'm-req',
      myRequestId: 'a-req',
    })
  })

  it('counts confirmations from each side', () => {
    const e = { ...exchange('accepted', 'maya'), recipientConfirmedAt: '2026-12-11T10:00:00Z' }
    expect(confirmations(e, 'aisha')).toEqual({ mine: true, theirs: false, count: 1 })
    expect(confirmations(e, 'maya')).toEqual({ mine: false, theirs: true, count: 1 })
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
    expect(h('The first skill pair shares the category “careers”.', 'A')).toBe(
      'The first skill pair shares the category “Careers”.',
    )
    expect(h('You share availability: weekday-evening, weekend.', 'A')).toBe(
      'You share availability: weekday evenings, weekends.',
    )
    expect(h('You can meet by remote or in_person.', 'A')).toBe('You can meet remotely or in person.')
  })

  it('leaves no Student A/B or raw identifiers in real matcher output', () => {
    const text = m.reasons.map((r) => h(r, 'A')).join(' ')
    expect(text).not.toMatch(/Student [AB]|weekday-|in_person/)
  })
})

/** Reads the listings straight out of supabase/seed.sql, so this test tracks the real seed. */
function seedListings(): SkillListing[] {
  const sql = seedSql
  const block = sql.slice(sql.indexOf('insert into public.listings'), sql.indexOf('insert into public.exchanges'))
  const rows = block.split(/\n\s*\(\s*\n/).slice(1)
  return rows.map((row: string) => {
    const strings = [...row.matchAll(/^\s*'([^']*)'/gm)].map((m) => m[1])
    const arrays = [...row.matchAll(/array\[([^\]]*)\]/g)].map((m) => [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]))
    const [id, ownerId, kind, title, category, deliveryMode, status] = strings
    return {
      id,
      ownerId,
      kind: kind as SkillListing['kind'],
      title,
      category,
      tags: arrays[0],
      availabilitySlots: arrays[1],
      deliveryMode: deliveryMode as SkillListing['deliveryMode'],
      status: status as SkillListing['status'],
    }
  })
}

describe('demo seed (supabase/seed.sql)', () => {
  const seed = seedListings()
  const aisha = '11111111-1111-4111-8111-111111111111'
  const maya = '22222222-2222-4222-8222-222222222222'

  it('parses all ten seeded listings', () => {
    expect(seed).toHaveLength(10)
    expect(seed.every((l) => l.availabilitySlots.length > 0)).toBe(true)
  })

  it('gives Aisha and Maya the reciprocal Python / CV match the demo needs', () => {
    const [s] = suggestionsFor(aisha, findReciprocalMatches(seed), [], new Set())
    expect(s.partnerId).toBe(maya)
    expect([s.myOffer.title, s.theirOffer.title]).toEqual(['Python', 'CV feedback'])
    expect(s.existing).toBeNull()
  })

  it('does not seed an Aisha-Maya exchange, so step 4 (Aisha proposes) can run', () => {
    const sql = seedSql
    const exchanges = sql.slice(sql.indexOf('insert into public.exchanges'), sql.indexOf('commit;'))
    const pairs = [...exchanges.matchAll(/'(\w{8}-[\w-]+)',\s*\n\s*'(\w{8}-[\w-]+)',\s*\n\s*'(\w{8}-[\w-]+)', --/g)]
    expect(pairs).toHaveLength(1) // Sam's proposal to Aisha
    expect(pairs.some(([, , p, r]) => [p, r].sort().join() === [aisha, maya].sort().join())).toBe(false)
  })
})
