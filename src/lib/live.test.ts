import { describe, expect, it } from 'vitest'
import { nextStep } from '../screens/ExchangesScreen'
import { describeChange } from './live'
import type { Exchange } from './types'

const base: Exchange = {
  id: 'e', offerListingId: 'o', requestListingId: 'r', proposerId: 'aisha', recipientId: 'maya',
  status: 'proposed', proposerCompleted: false, recipientCompleted: false,
  createdAt: '', updatedAt: '', respondedAt: null, completedAt: null,
}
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
    expect(describeChange('maya', ex({ status: 'accepted', proposerCompleted: true }), accepted, 'Aisha')).toBe(
      'Aisha confirmed the sessions happened.',
    )
    expect(describeChange('aisha', ex({ status: 'accepted', proposerCompleted: true }), accepted, 'Maya')).toBeNull()
  })
})

describe('nextStep (inbox)', () => {
  it('flags proposals waiting on me and pending completion confirmations', () => {
    expect(nextStep(base, 'maya')).toBe('Waiting for your answer')
    expect(nextStep(base, 'aisha')).toBeNull()
    expect(nextStep(ex({ status: 'accepted', proposerCompleted: true }), 'maya')).toMatch(/Confirm to complete/)
    expect(nextStep(ex({ status: 'accepted', proposerCompleted: true }), 'aisha')).toBeNull()
  })
})
