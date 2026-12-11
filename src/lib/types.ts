/**
 * UI-side types. camelCase here; src/lib/data.ts maps to the snake_case
 * columns of the Supabase schema (supabase/migrations/0001_schema.sql on the
 * backend branch). Every union and limit below mirrors a CHECK constraint
 * there, so the UI rejects bad input before the database does.
 */
import type { DeliveryMode, ListingKind, SkillListing } from '../domain/matching'

export type { DeliveryMode, ListingKind }

export type ListingStatus = 'active' | 'paused' | 'archived'
export type ExchangeStatus = 'proposed' | 'accepted' | 'declined' | 'cancelled' | 'completed'

/**
 * Suggested categories. The schema stores `category` as free text (1..40
 * characters) and the matcher compares it case-insensitively, so these are
 * the labels the form offers, sent as-is (backend docs/FRONTEND_CONTRACT.md).
 */
export const CATEGORIES = [
  'Programming',
  'Maths',
  'Languages',
  'Writing',
  'Design',
  'Music',
  'Science',
  'Careers',
  'Study skills',
  'Other',
] as const
export type Category = string
/** Case-insensitive key for comparing categories. */
export const categoryKey = (c: string) => c.trim().toLowerCase()
/** The suggested spelling of a category, or the text as stored. */
export const categoryLabel = (c: string) =>
  CATEGORIES.find((x) => categoryKey(x) === categoryKey(c)) ?? c.trim()

/** Shared availability slot ids (listings.availability_slots). */
export const AVAILABILITY = [
  { id: 'weekday-morning', label: 'Weekday mornings', short: 'Wkday AM' },
  { id: 'weekday-afternoon', label: 'Weekday afternoons', short: 'Wkday PM' },
  { id: 'weekday-evening', label: 'Weekday evenings', short: 'Wkday eve' },
  { id: 'weekend', label: 'Weekends', short: 'Weekend' },
] as const
export type AvailabilitySlot = (typeof AVAILABILITY)[number]['id']
export const SLOT_IDS = AVAILABILITY.map((a) => a.id) as readonly string[]
export const availabilityLabel = (id: string) => AVAILABILITY.find((a) => a.id === id)?.label ?? id
/** "Weekday evenings and weekends" for a slot list, in a fixed order. */
export function slotsText(slots: readonly string[]): string {
  const labels = AVAILABILITY.filter((a) => slots.includes(a.id)).map((a) => a.label.toLowerCase())
  if (!labels.length) return 'No times set'
  if (labels.length === AVAILABILITY.length) return 'Any time'
  const text = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`
  return text[0].toUpperCase() + text.slice(1)
}

export const SESSION_LENGTHS = [15, 30, 45, 60, 90] as const

/** Mirrors the CHECK constraints in supabase/migrations/0001_schema.sql. */
export const LIMITS = {
  displayName: 40,
  bio: 280,
  campus: 80,
  titleMin: 3,
  title: 60,
  category: 40,
  tags: 8,
  tag: 32,
  interests: 8,
  interest: 32,
  slots: 4,
  message: 2000,
} as const

export interface Profile {
  id: string
  displayName: string
  bio: string
  campusLabel: string | null
  remotePreference: DeliveryMode
  interests: string[]
}

/** A listing as the matcher sees it, plus the schema's own fields. */
export interface Listing extends SkillListing {
  category: Category
  availabilitySlots: string[]
  sessionMinutes: number
  createdAt: string
}

/**
 * A reciprocal swap: four listings. The proposer gives their offer to meet
 * the recipient's request, and the recipient gives theirs in return.
 */
export interface Exchange {
  id: string
  proposerId: string
  recipientId: string
  proposerOfferListingId: string
  proposerRequestListingId: string
  recipientOfferListingId: string
  recipientRequestListingId: string
  status: ExchangeStatus
  proposerConfirmedAt: string | null
  recipientConfirmedAt: string | null
  createdAt: string
  updatedAt: string
}

/** The four listing ids of a swap, as the database stores them. */
export const exchangeListingIds = (e: Exchange) => [
  e.proposerOfferListingId,
  e.proposerRequestListingId,
  e.recipientOfferListingId,
  e.recipientRequestListingId,
]

export interface Message {
  id: string
  exchangeId: string
  senderId: string
  body: string
  createdAt: string
}

export interface NewListing {
  kind: ListingKind
  title: string
  category: Category
  tags: string[]
  availabilitySlots: string[]
  sessionMinutes: number
  deliveryMode: DeliveryMode
}

export const DELIVERY_LABELS: Record<DeliveryMode, string> = {
  remote: 'Remote',
  in_person: 'In person',
  either: 'Remote or in person',
}

export const STATUS_LABELS: Record<ExchangeStatus, string> = {
  proposed: 'Proposed',
  accepted: 'Accepted',
  declined: 'Declined',
  cancelled: 'Cancelled',
  completed: 'Completed',
}
