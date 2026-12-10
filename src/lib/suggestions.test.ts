import { describe, expect, it } from 'vitest'
import { findReciprocalMatches, type SkillListing } from '../domain/matching'
import { suggestionsFor, swapKey } from './suggestions'
import type { Exchange } from './types'

const L = (id: string, ownerId: string, kind: SkillListing['kind'], title: string, category: string, tags: string[]): SkillListing => ({
  id, ownerId, kind, title, category, tags,
  availabilitySlots: ['weekday-evening'], deliveryMode: 'either', status: 'active',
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

const exchange = (status: Exchange['status']): Exchange => ({
  id: 'ex1', proposerId: 'maya', recipientId: 'aisha',
  proposerOfferListingId: 'm-off', proposerRequestListingId: 'm-req',
  recipientOfferListingId: 'a-off', recipientRequestListingId: 'a-req',
  status, createdAt: '', updatedAt: '', proposerConfirmedAt: null, recipientConfirmedAt: null,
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

  it('attaches a live exchange for the same four listings, whoever proposed it', () => {
    const [s] = suggestionsFor('aisha', matches, [exchange('proposed')], new Set())
    expect(s.existing?.id).toBe('ex1')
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
    // Matcher ranks more shared tags first; Pandas shares only "python" too, so ties break on id.
    expect(['a-off', 'a-off2']).toContain(ss[0].myOffer.id)
  })
})
