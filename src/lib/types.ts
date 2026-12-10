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

export const CATEGORIES = [
  { id: 'coding', label: 'Coding' },
  { id: 'maths', label: 'Maths' },
  { id: 'languages', label: 'Languages' },
  { id: 'writing', label: 'Writing' },
  { id: 'design', label: 'Design' },
  { id: 'music', label: 'Music' },
  { id: 'science', label: 'Science' },
  { id: 'career', label: 'Careers & CVs' },
  { id: 'study_skills', label: 'Study skills' },
  { id: 'other', label: 'Other' },
] as const
export type Category = (typeof CATEGORIES)[number]['id']
export const categoryLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id

/** One value per listing in the schema. `flexible` means any slot. */
export const AVAILABILITY = [
  { id: 'weekday_day', label: 'Weekday daytime' },
  { id: 'weekday_evening', label: 'Weekday evenings' },
  { id: 'weekend', label: 'Weekends' },
  { id: 'flexible', label: 'Flexible' },
] as const
export type Availability = (typeof AVAILABILITY)[number]['id']
export const availabilityLabel = (id: string) => AVAILABILITY.find((a) => a.id === id)?.label ?? id

/** Concrete slots the matcher compares; `flexible` expands to all of them. */
export const CONCRETE_SLOTS = ['weekday_day', 'weekday_evening', 'weekend'] as const
export const slotsFor = (a: Availability): string[] =>
  a === 'flexible' ? [...CONCRETE_SLOTS] : [a]

export const SESSION_LENGTHS = [30, 45, 60, 90] as const

export const LIMITS = {
  displayName: 60,
  bio: 500,
  campus: 80,
  titleMin: 3,
  title: 120,
  tags: 8,
  tag: 32,
  message: 2000,
} as const

export interface Profile {
  id: string
  displayName: string
  bio: string
  campusLabel: string | null
  remotePreference: DeliveryMode
}

/** A listing as the matcher sees it, plus the schema's own fields. */
export interface Listing extends SkillListing {
  category: Category
  availability: Availability
  sessionMinutes: number
  createdAt: string
}

/**
 * The schema stores one leg: the proposer's offer and the recipient's
 * request. The return leg of the swap is derived for display (see
 * src/lib/suggestions.ts `returnLeg`).
 */
export interface Exchange {
  id: string
  offerListingId: string
  requestListingId: string
  proposerId: string
  recipientId: string
  status: ExchangeStatus
  proposerCompleted: boolean
  recipientCompleted: boolean
  createdAt: string
  updatedAt: string
  respondedAt: string | null
  completedAt: string | null
}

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
  availability: Availability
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
