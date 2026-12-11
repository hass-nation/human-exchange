/**
 * Turns the shared matcher's viewer-neutral output (src/domain/matching.ts)
 * into what one signed-in student sees: oriented to them, one suggestion per
 * partner, annotated with any exchange already in flight.
 */
import type { ReciprocalMatch, SkillListing } from '../domain/matching'
import type { Exchange } from './types'
import { exchangeListingIds } from './types'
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
  /** A live (proposed or accepted) exchange for these four listings, if any. */
  existing: Exchange | null
}

/** Order-independent identity of a four-listing swap. */
export const swapKey = (ids: readonly string[]) => [...ids].sort().join('|')

const CLOSED = new Set(['declined', 'cancelled'])

export function suggestionsFor(
  me: string,
  matches: readonly ReciprocalMatch[],
  exchanges: readonly Exchange[],
  passed: ReadonlySet<string>,
): Suggestion[] {
  // Either student may have proposed; the key ignores who is proposer.
  const live = new Map<string, Exchange>()
  for (const e of exchanges) {
    if (!CLOSED.has(e.status)) live.set(swapKey(exchangeListingIds(e)), e)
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
    const existing = live.get(key) ?? null
    byPartner.set(s.partnerId, { ...s, key, alternatives: 0, existing })
  }
  return [...byPartner.values()]
}

/** A swap from one participant's side: what I teach, what I learn. */
export interface Sides {
  iAmProposer: boolean
  partnerId: string
  /** My offer, which meets their request. */
  myOfferId: string
  theirRequestId: string
  /** Their offer, which meets my request. */
  theirOfferId: string
  myRequestId: string
}

export function sidesFor(e: Exchange, me: string): Sides {
  const p = e.proposerId === me
  return {
    iAmProposer: p,
    partnerId: p ? e.recipientId : e.proposerId,
    myOfferId: p ? e.proposerOfferListingId : e.recipientOfferListingId,
    theirRequestId: p ? e.recipientRequestListingId : e.proposerRequestListingId,
    theirOfferId: p ? e.recipientOfferListingId : e.proposerOfferListingId,
    myRequestId: p ? e.proposerRequestListingId : e.recipientRequestListingId,
  }
}

/** Whether a participant has confirmed the session took place. */
export function confirmations(e: Exchange, me: string) {
  const mine = e.proposerId === me ? e.proposerConfirmedAt : e.recipientConfirmedAt
  const theirs = e.proposerId === me ? e.recipientConfirmedAt : e.proposerConfirmedAt
  return { mine: mine !== null, theirs: theirs !== null, count: Number(mine !== null) + Number(theirs !== null) }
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
