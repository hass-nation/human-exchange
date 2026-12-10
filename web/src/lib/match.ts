/**
 * Deterministic, explainable reciprocal matching.
 *
 * Rules (README "Why this version can stand out"):
 *  1. A swap needs two complementary legs: my offer → their request, and
 *     their offer → my request. Each leg pairs an active offer with an active
 *     request in the same category.
 *  2. Self-matches and non-active listings are excluded.
 *  3. A leg must be practical: delivery modes compatible and at least one
 *     shared availability slot.
 *  4. Eligible swaps are ranked by tag overlap, shared availability and
 *     delivery fit. Every reason shown is derived from the same inputs that
 *     produced the score — nothing is invented for display.
 *
 * Pure function: no I/O, no randomness, stable ordering.
 */
import type {
  AvailabilitySlot,
  DeliveryMode,
  Listing,
  Profile,
  Uuid,
} from '../types'
import { CATEGORY_LABELS, SLOT_LABELS } from '../types'

export interface Leg {
  offer: Listing
  request: Listing
  sharedTags: string[]
  sharedSlots: AvailabilitySlot[]
  delivery: DeliveryMode // the mode both sides can do
  score: number
}

export interface ReciprocalMatch {
  /** Stable key for a suggestion: same pair of legs → same key. */
  key: string
  partner: Profile
  /** I teach them. */
  give: Leg
  /** They teach me. */
  receive: Leg
  score: number
  headline: string
  reasons: string[]
}

export const SCORE_WEIGHTS = {
  sharedTag: 3,
  sharedSlot: 1,
  exactDelivery: 1,
} as const

export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** The delivery mode two listings can both do, or null if incompatible. */
export function commonDelivery(a: DeliveryMode, b: DeliveryMode): DeliveryMode | null {
  if (a === 'either') return b
  if (b === 'either') return a
  return a === b ? a : null
}

/** Evaluate one offer→request leg. Returns null when the leg is ineligible. */
export function evaluateLeg(offer: Listing, request: Listing): Leg | null {
  if (offer.kind !== 'offer' || request.kind !== 'request') return null
  if (offer.status !== 'active' || request.status !== 'active') return null
  if (offer.owner_id === request.owner_id) return null
  if (offer.category !== request.category) return null

  const delivery = commonDelivery(offer.delivery_mode, request.delivery_mode)
  if (!delivery) return null

  const sharedSlots = offer.availability.filter((s) => request.availability.includes(s))
  if (sharedSlots.length === 0) return null

  const requestTags = new Set(request.tags.map(normalizeTag))
  const sharedTags = [...new Set(offer.tags.map(normalizeTag))].filter((t) => requestTags.has(t))

  const exact =
    offer.delivery_mode === request.delivery_mode && offer.delivery_mode !== 'either'
  const score =
    sharedTags.length * SCORE_WEIGHTS.sharedTag +
    sharedSlots.length * SCORE_WEIGHTS.sharedSlot +
    (exact ? SCORE_WEIGHTS.exactDelivery : 0)

  return { offer, request, sharedTags, sharedSlots, delivery, score }
}

function bestLeg(offers: Listing[], requests: Listing[]): Leg | null {
  let best: Leg | null = null
  for (const o of offers) {
    for (const r of requests) {
      const leg = evaluateLeg(o, r)
      if (!leg) continue
      // Tie-break on ids so results never depend on input order.
      if (
        !best ||
        leg.score > best.score ||
        (leg.score === best.score && legId(leg) < legId(best))
      ) {
        best = leg
      }
    }
  }
  return best
}

const legId = (l: Leg) => `${l.offer.id}>${l.request.id}`

export function matchKey(give: Leg, receive: Leg): string {
  return `${legId(give)}|${legId(receive)}`
}

function listPhrase(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

function deliveryPhrase(mode: DeliveryMode): string {
  if (mode === 'remote') return 'remotely'
  if (mode === 'in_person') return 'in person'
  return 'remotely or in person'
}

export function explain(give: Leg, receive: Leg, partner: Profile): {
  headline: string
  reasons: string[]
} {
  const name = partner.display_name
  const headline = `You offer “${give.offer.title}”; ${name} wants “${give.request.title}” and can offer “${receive.offer.title}”.`

  const reasons: string[] = []
  const legReason = (leg: Leg, who: string) => {
    const cat = CATEGORY_LABELS[leg.offer.category]
    return leg.sharedTags.length
      ? `${who}: both in ${cat}, overlapping on ${listPhrase(leg.sharedTags)}.`
      : `${who}: both in ${cat} (no shared tags yet).`
  }
  reasons.push(legReason(give, `Your “${give.offer.title}” → their “${give.request.title}”`))
  reasons.push(
    legReason(receive, `Their “${receive.offer.title}” → your “${receive.request.title}”`),
  )

  const slots = [...new Set([...give.sharedSlots, ...receive.sharedSlots])]
  // Slots shared by BOTH legs are where the whole swap fits.
  const bothLegs = give.sharedSlots.filter((s) => receive.sharedSlots.includes(s))
  if (bothLegs.length) {
    reasons.push(
      `You're both free ${listPhrase(bothLegs.map((s) => SLOT_LABELS[s].toLowerCase()))}.`,
    )
  } else {
    reasons.push(
      `Each session has a shared time (${listPhrase(slots.map((s) => SLOT_LABELS[s].toLowerCase()))}), though not the same one for both.`,
    )
  }

  if (give.delivery === receive.delivery) {
    reasons.push(`Both sessions can happen ${deliveryPhrase(give.delivery)}.`)
  } else {
    reasons.push(
      `You teach ${deliveryPhrase(give.delivery)}; they teach ${deliveryPhrase(receive.delivery)}.`,
    )
  }

  return { headline, reasons }
}

/**
 * All reciprocal swaps available to `me`, best first.
 * `listings` may include everyone's listings; filtering happens here.
 */
export function findReciprocalMatches(
  me: Uuid,
  listings: Listing[],
  profiles: Profile[],
): ReciprocalMatch[] {
  const myOffers = listings.filter((l) => l.owner_id === me && l.kind === 'offer')
  const myRequests = listings.filter((l) => l.owner_id === me && l.kind === 'request')
  if (!myOffers.length || !myRequests.length) return []

  const byOwner = new Map<Uuid, Listing[]>()
  for (const l of listings) {
    if (l.owner_id === me) continue
    const arr = byOwner.get(l.owner_id) ?? []
    arr.push(l)
    byOwner.set(l.owner_id, arr)
  }
  const profileById = new Map(profiles.map((p) => [p.id, p]))

  const matches: ReciprocalMatch[] = []
  for (const [ownerId, theirs] of byOwner) {
    const partner = profileById.get(ownerId)
    if (!partner) continue
    const give = bestLeg(
      myOffers,
      theirs.filter((l) => l.kind === 'request'),
    )
    if (!give) continue
    const receive = bestLeg(
      theirs.filter((l) => l.kind === 'offer'),
      myRequests,
    )
    if (!receive) continue
    const { headline, reasons } = explain(give, receive, partner)
    matches.push({
      key: matchKey(give, receive),
      partner,
      give,
      receive,
      score: give.score + receive.score,
      headline,
      reasons,
    })
  }

  return matches.sort(
    (a, b) => b.score - a.score || a.partner.display_name.localeCompare(b.partner.display_name) || a.key.localeCompare(b.key),
  )
}
