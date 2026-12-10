/**
 * UI-side types. camelCase here; src/lib/data.ts maps to the snake_case
 * columns named in the README data model. Fields the README does not yet
 * define are marked PROPOSED and listed in docs/frontend-contract.md.
 */
import type { DeliveryMode, ListingKind, ListingStatus, SkillListing } from '../domain/matching'

export type { DeliveryMode, ListingKind, ListingStatus }

export type ExchangeStatus = 'proposed' | 'accepted' | 'declined' | 'cancelled' | 'completed'

export interface Profile {
  id: string
  displayName: string
  bio: string
  campusLabel: string | null
  remotePreference: DeliveryMode
  /** PROPOSED column `interests text[]`: README "Must build" lists interests; the table omits it. */
  interests: string[]
}

export interface Listing extends SkillListing {
  sessionMinutes: number
  createdAt: string
}

export interface Exchange {
  id: string
  proposerId: string
  recipientId: string
  proposerOfferListingId: string
  proposerRequestListingId: string
  recipientOfferListingId: string
  recipientRequestListingId: string
  status: ExchangeStatus
  createdAt: string
  updatedAt: string
  /** PROPOSED columns for two-party completion; see docs/frontend-contract.md. */
  proposerConfirmedAt: string | null
  recipientConfirmedAt: string | null
}

export interface Message {
  id: string
  exchangeId: string
  senderId: string
  body: string
  createdAt: string
}

export type NewListing = Omit<Listing, 'id' | 'ownerId' | 'status' | 'createdAt'>

/** Shared slot identifiers (README: e.g. `weekday-evening`, not prose). */
export const AVAILABILITY_SLOTS = [
  { id: 'weekday-morning', label: 'Weekday mornings' },
  { id: 'weekday-afternoon', label: 'Weekday afternoons' },
  { id: 'weekday-evening', label: 'Weekday evenings' },
  { id: 'weekend', label: 'Weekends' },
] as const

export const slotLabel = (id: string) =>
  AVAILABILITY_SLOTS.find((s) => s.id === id)?.label ?? id

/** Suggested categories. Stored as-is; the matcher compares them case-insensitively. */
export const CATEGORIES = [
  'Programming',
  'Careers',
  'Languages',
  'Maths',
  'Writing',
  'Design',
  'Music',
  'Study skills',
] as const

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

export const MESSAGE_MAX = 2000
