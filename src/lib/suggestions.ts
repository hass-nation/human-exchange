/**
 * Turns the shared matcher's viewer-neutral output (src/domain/matching.ts)
 * into what one signed-in student sees: oriented to them, one suggestion per
 * partner, annotated with any exchange already in flight.
 */
import { findReciprocalMatches, type ReciprocalMatch, type SkillListing } from '../domain/matching'
import type { Exchange } from './types'
import { availabilityLabel, categoryLabel } from './types'

export interface Suggestion {
  key: string
  partnerId: string
  /** Which side of the matcher's output the viewer is. */
  viewerIs: 'A' | 'B'
  myOffer: SkillListing
  myRequest: SkillListing
  theirOffer: SkillListing
  theirRequest: SkillListing
  reasons: readonly string[]
  /** Other valid listing combinations with the same partner, not shown separately. */
  alternatives: number
  /** A live exchange covering either leg of this swap, if any. */
  existing: Exchange | null
}

/** Order-independent identity of a four-listing swap. */
export const swapKey = (ids: readonly string[]) => [...ids].sort().join('|')

const legKey = (offerId: string, requestId: string) => `${offerId}>${requestId}`
const CLOSED = new Set(['declined', 'cancelled'])

export function suggestionsFor(
  me: string,
  matches: readonly ReciprocalMatch[],
  exchanges: readonly Exchange[],
  passed: ReadonlySet<string>,
): Suggestion[] {
  // The schema stores one leg per exchange (proposer's offer → recipient's
  // request). Either student may have proposed, so check both legs.
  const live = new Map<string, Exchange>()
  for (const e of exchanges) {
    if (!CLOSED.has(e.status)) live.set(legKey(e.offerListingId, e.requestListingId), e)
  }

  const byPartner = new Map<string, Suggestion>()
  // `matches` is already ranked best-first by the matcher; keep that order.
  for (const m of matches) {
    const viewerIs = m.studentAId === me ? 'A' : m.studentBId === me ? 'B' : null
    if (!viewerIs) continue
    const a = viewerIs === 'A'
    const s = {
      partnerId: a ? m.studentBId : m.studentAId,
      viewerIs,
      myOffer: a ? m.studentAOffer : m.studentBOffer,
      myRequest: a ? m.studentARequest : m.studentBRequest,
      theirOffer: a ? m.studentBOffer : m.studentAOffer,
      theirRequest: a ? m.studentBRequest : m.studentARequest,
      reasons: m.reasons,
    } as const
    const key = swapKey([s.myOffer.id, s.myRequest.id, s.theirOffer.id, s.theirRequest.id])
    if (passed.has(key)) continue

    const prev = byPartner.get(s.partnerId)
    if (prev) {
      prev.alternatives += 1
      continue
    }
    const existing =
      live.get(legKey(s.myOffer.id, s.theirRequest.id)) ??
      live.get(legKey(s.theirOffer.id, s.myRequest.id)) ??
      null
    byPartner.set(s.partnerId, { ...s, key, alternatives: 0, existing })
  }
  return [...byPartner.values()]
}

/**
 * The stored exchange records the proposer's offer → recipient's request.
 * The return leg (recipient teaches proposer) is re-derived from both
 * students' current active listings with the same matcher that suggested the
 * swap. Null when no current listing pair fits (e.g. one was paused): the UI
 * then asks them to agree it in chat rather than guessing.
 */
export function returnLeg(
  ex: Pick<Exchange, 'offerListingId' | 'requestListingId' | 'proposerId' | 'recipientId'>,
  listings: readonly SkillListing[],
): { offer: SkillListing; request: SkillListing } | null {
  const pair = listings.filter((l) => l.ownerId === ex.proposerId || l.ownerId === ex.recipientId)
  for (const m of findReciprocalMatches(pair)) {
    const proposerIsA = m.studentAId === ex.proposerId
    const pOffer = proposerIsA ? m.studentAOffer : m.studentBOffer
    const rRequest = proposerIsA ? m.studentBRequest : m.studentARequest
    if (pOffer.id !== ex.offerListingId || rRequest.id !== ex.requestListingId) continue
    return proposerIsA
      ? { offer: m.studentBOffer, request: m.studentARequest }
      : { offer: m.studentAOffer, request: m.studentBRequest }
  }
  return null
}

const MODE_WORDS: Record<string, string> = { remote: 'remotely', in_person: 'in person' }

/**
 * Presentation only: the matcher's reasons say "Student A/B" and use stored
 * identifiers. Swap in "you" / the partner's name and human labels. The facts
 * themselves are untouched.
 */
export function humanizeReason(reason: string, viewerIs: 'A' | 'B', partnerName: string): string {
  const isMe = (who: string) => who === viewerIs
  return reason
    .replace(/Student ([AB]) offers/g, (_, w) => (isMe(w) ? 'You offer' : `${partnerName} offers`))
    .replace(/Student ([AB])’s/g, (_, w) => (isMe(w) ? 'your' : `${partnerName}’s`))
    .replace(/Student ([AB])/g, (_, w) => (isMe(w) ? 'you' : partnerName))
    .replace(/category “([^”]+)”/g, (_, c) => `category “${categoryLabel(c)}”`)
    .replace(/availability: (.+)\./, (_, list: string) =>
      `availability: ${list
        .split(', ')
        .map((s) => availabilityLabel(s).toLowerCase())
        .join(', ')}.`,
    )
    .replace(/meet by (.+)\./, (_, modes: string) =>
      `meet ${modes
        .split(' or ')
        .map((m) => MODE_WORDS[m] ?? m)
        .join(' or ')}.`,
    )
}
