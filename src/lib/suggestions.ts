/**
 * Turns the shared matcher's viewer-neutral output (src/domain/matching.ts)
 * into "my suggestions": oriented to the signed-in student, one per partner,
 * annotated with any exchange already in flight.
 */
import type { ReciprocalMatch, SkillListing } from '../domain/matching'
import type { Exchange } from './types'

export interface Suggestion {
  key: string
  partnerId: string
  /** Which side of the matcher's output the viewer is, for the reasons legend. */
  viewerIs: 'A' | 'B'
  myOffer: SkillListing
  myRequest: SkillListing
  theirOffer: SkillListing
  theirRequest: SkillListing
  reasons: readonly string[]
  availabilityOverlap: readonly string[]
  compatibleDeliveryModes: readonly string[]
  /** Other valid listing combinations with the same partner, not shown separately. */
  alternatives: number
  /** An open or finished exchange for exactly these four listings, if any. */
  existing: Exchange | null
}

/** Order-independent identity of a four-listing swap. */
export const swapKey = (ids: readonly string[]) => [...ids].sort().join('|')

export const exchangeKey = (e: Exchange) =>
  swapKey([
    e.proposerOfferListingId,
    e.proposerRequestListingId,
    e.recipientOfferListingId,
    e.recipientRequestListingId,
  ])

const CLOSED = new Set(['declined', 'cancelled'])

export function suggestionsFor(
  me: string,
  matches: readonly ReciprocalMatch[],
  exchanges: readonly Exchange[],
  passed: ReadonlySet<string>,
): Suggestion[] {
  const live = new Map<string, Exchange>()
  for (const e of exchanges) if (!CLOSED.has(e.status)) live.set(exchangeKey(e), e)

  const byPartner = new Map<string, Suggestion>()
  // `matches` is already ranked best-first by the matcher; keep that order.
  for (const m of matches) {
    let s: Omit<Suggestion, 'key' | 'alternatives' | 'existing'>
    if (m.studentAId === me) {
      s = {
        partnerId: m.studentBId,
        viewerIs: 'A',
        myOffer: m.studentAOffer,
        myRequest: m.studentARequest,
        theirOffer: m.studentBOffer,
        theirRequest: m.studentBRequest,
        reasons: m.reasons,
        availabilityOverlap: m.availabilityOverlap,
        compatibleDeliveryModes: m.compatibleDeliveryModes,
      }
    } else if (m.studentBId === me) {
      s = {
        partnerId: m.studentAId,
        viewerIs: 'B',
        myOffer: m.studentBOffer,
        myRequest: m.studentBRequest,
        theirOffer: m.studentAOffer,
        theirRequest: m.studentARequest,
        reasons: m.reasons,
        availabilityOverlap: m.availabilityOverlap,
        compatibleDeliveryModes: m.compatibleDeliveryModes,
      }
    } else {
      continue
    }
    const key = swapKey([s.myOffer.id, s.myRequest.id, s.theirOffer.id, s.theirRequest.id])
    if (passed.has(key)) continue

    const prev = byPartner.get(s.partnerId)
    if (prev) {
      prev.alternatives += 1
      continue
    }
    byPartner.set(s.partnerId, { ...s, key, alternatives: 0, existing: live.get(key) ?? null })
  }
  return [...byPartner.values()]
}
