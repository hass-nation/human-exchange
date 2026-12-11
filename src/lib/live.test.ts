import { describe, expect, it } from 'vitest'
import { nextStep } from '../screens/ExchangesScreen'
import { describeChange } from './live'
import type { Exchange } from './types'

const base: Exchange = {
  id: 'e', proposerId: 'aisha', recipientId: 'maya',
  proposerOfferListingId: 'po', proposerRequestListingId: 'pr',
  recipientOfferListingId: 'ro', recipientRequestListingId: 'rr',
  status: 'proposed', proposerConfirmedAt: null, recipientConfirmedAt: null,
  createdAt: '', updatedAt: '',
}
const T = '2026-12-11T10:00:00Z'
const ex = (p: Partial<Exchange>) => ({ ...base, ...p })

describe('describeChange (toasts)', () => {
  it('tells the recipient about a new proposal, not the proposer', () => {
    expect(describeChange('maya', base, undefined, 'Aisha')).toBe('Aisha proposed a swap with you.')
    expect(describeChange('aisha', base, undefined, 'Maya')).toBeNull()
  })

  it('tells the proposer when their swap is accepted or declined', () => {
    expect(describeChange('aisha', ex({ status: 'accepted' }), base, 'Maya')).toBe('Maya accepted your swap. Chat is open.')
    expect(describeChange('maya', ex({ status: 'accepted' }), base, 'Aisha')).toBeNull()
    expect(describeChange('aisha', ex({ status: 'declined' }), base, 'Maya')).toBe('Maya declined your swap.')
  })

  it('announces the other side confirming completion, not my own', () => {
    const accepted = ex({ status: 'accepted' })
    expect(describeChange('maya', ex({ status: 'accepted', proposerConfirmedAt: T }), accepted, 'Aisha')).toBe(
      'Aisha confirmed the sessions happened.',
    )
    expect(describeChange('aisha', ex({ status: 'accepted', proposerConfirmedAt: T }), accepted, 'Maya')).toBeNull()
  })
})

describe('nextStep (inbox)', () => {
  it('flags proposals waiting on me and pending completion confirmations', () => {
    expect(nextStep(base, 'maya')).toBe('Waiting for your answer')
    expect(nextStep(base, 'aisha')).toBeNull()
    expect(nextStep(ex({ status: 'accepted', proposerConfirmedAt: T }), 'maya')).toMatch(/Confirm to complete/)
    expect(nextStep(ex({ status: 'accepted', proposerConfirmedAt: T }), 'aisha')).toBeNull()
  })
})
