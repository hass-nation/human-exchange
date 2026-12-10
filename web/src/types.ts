/**
 * Frontend data contract.
 *
 * Field names mirror the README "Data model" table so the Supabase schema can
 * be dropped in without renaming. Anything NOT in that table is marked
 * `PROPOSED` and listed in web/CONTRACT.md as an open question for the
 * backend workstream — the UI must not treat those as agreed.
 */

export type Uuid = string
export type IsoTimestamp = string

/** Where a session can happen. Broad by design: never an exact location. */
export type DeliveryMode = 'remote' | 'in_person' | 'either'

/** PROPOSED: coarse availability slots (README names the field, not its type). */
export const AVAILABILITY_SLOTS = [
  'weekday_mornings',
  'weekday_afternoons',
  'weekday_evenings',
  'weekends',
] as const
export type AvailabilitySlot = (typeof AVAILABILITY_SLOTS)[number]

/** PROPOSED: fixed category list so discovery filters and matching agree. */
export const CATEGORIES = [
  'programming',
  'careers',
  'languages',
  'maths',
  'writing',
  'design',
  'music',
  'study_skills',
] as const
export type Category = (typeof CATEGORIES)[number]

export type ListingKind = 'offer' | 'request'
export type ListingStatus = 'active' | 'paused'

export type ExchangeStatus =
  | 'proposed'
  | 'accepted'
  | 'declined'
  | 'cancelled'
  | 'completed'

/** `profiles` — readable by signed-in users; writable only by its owner. */
export interface Profile {
  id: Uuid // = auth user id
  display_name: string
  bio: string
  /** Optional, broad (e.g. "North campus"). Never an address. */
  campus_label: string | null
  remote_preference: DeliveryMode
  /** PROPOSED: README "Must build" asks for interests; table omits it. */
  interests: string[]
  // No verified-student fields: verification is not implemented, so the UI
  // never shows a "verified" badge.
}

/** `listings` — a skill someone offers or wants. */
export interface Listing {
  id: Uuid
  owner_id: Uuid
  kind: ListingKind
  title: string
  category: Category
  tags: string[]
  availability: AvailabilitySlot[]
  session_minutes: number
  delivery_mode: DeliveryMode
  status: ListingStatus
  created_at: IsoTimestamp
}

/** `exchanges` — a proposal pairing both sides of a swap. */
export interface Exchange {
  id: Uuid
  /** The proposer's offer (what the proposer will teach). */
  offer_listing_id: Uuid
  /** The recipient's request that offer satisfies. */
  request_listing_id: Uuid
  proposer_id: Uuid
  recipient_id: Uuid
  status: ExchangeStatus
  created_at: IsoTimestamp
  updated_at: IsoTimestamp
  /**
   * PROPOSED: the return leg of the swap (recipient's offer, proposer's
   * request). The README table records one offer/request pair; a reciprocal
   * swap has two. Null if the exchange is one-directional.
   */
  return_offer_listing_id: Uuid | null
  return_request_listing_id: Uuid | null
  /** PROPOSED: needed for two-party completion confirmation. */
  proposer_confirmed_complete_at: IsoTimestamp | null
  recipient_confirmed_complete_at: IsoTimestamp | null
}

/** `messages` — private coordination inside an accepted exchange. */
export interface Message {
  id: Uuid
  exchange_id: Uuid
  sender_id: Uuid
  body: string
  created_at: IsoTimestamp
}

export interface Session {
  user_id: Uuid
  email: string
}

export type NewListing = Omit<Listing, 'id' | 'owner_id' | 'created_at' | 'status'>
export type ProfileInput = Omit<Profile, 'id'>

export const CATEGORY_LABELS: Record<Category, string> = {
  programming: 'Programming',
  careers: 'Careers & CVs',
  languages: 'Languages',
  maths: 'Maths & stats',
  writing: 'Writing',
  design: 'Design',
  music: 'Music',
  study_skills: 'Study skills',
}

export const SLOT_LABELS: Record<AvailabilitySlot, string> = {
  weekday_mornings: 'Weekday mornings',
  weekday_afternoons: 'Weekday afternoons',
  weekday_evenings: 'Weekday evenings',
  weekends: 'Weekends',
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
