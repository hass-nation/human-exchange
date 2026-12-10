/**
 * The only surface the UI talks to. The mock implementation (mock.ts) runs
 * entirely in the browser; a Supabase implementation should satisfy the same
 * interface so screens don't change when the backend lands.
 */
import type {
  Category,
  DeliveryMode,
  Exchange,
  Listing,
  ListingStatus,
  Message,
  NewListing,
  Profile,
  ProfileInput,
  Session,
  Uuid,
} from '../types'

export interface ListingFilter {
  category?: Category
  delivery_mode?: DeliveryMode
}

export interface ProposeInput {
  offer_listing_id: Uuid
  request_listing_id: Uuid
  return_offer_listing_id: Uuid | null
  return_request_listing_id: Uuid | null
}

export type Unsubscribe = () => void

export interface DataService {
  // Auth
  getSession(): Session | null
  onAuthChange(cb: (s: Session | null) => void): Unsubscribe
  signUp(email: string, password: string): Promise<Session>
  signIn(email: string, password: string): Promise<Session>
  signOut(): Promise<void>

  // Profiles
  getMyProfile(): Promise<Profile | null>
  saveMyProfile(input: ProfileInput): Promise<Profile>
  listProfiles(ids: Uuid[]): Promise<Profile[]>

  // Listings
  /** Active listings from everyone (including me), for discovery and matching. */
  listActiveListings(filter?: ListingFilter): Promise<Listing[]>
  listMyListings(): Promise<Listing[]>
  /** Listings referenced by my exchanges, even if since paused. */
  getListings(ids: Uuid[]): Promise<Listing[]>
  createListing(input: NewListing): Promise<Listing>
  setListingStatus(id: Uuid, status: ListingStatus): Promise<Listing>

  // Exchanges (participants only)
  listMyExchanges(): Promise<Exchange[]>
  getExchange(id: Uuid): Promise<Exchange>
  propose(input: ProposeInput): Promise<Exchange>
  accept(id: Uuid): Promise<Exchange>
  decline(id: Uuid): Promise<Exchange>
  cancel(id: Uuid): Promise<Exchange>
  confirmComplete(id: Uuid): Promise<Exchange>

  // Messages (participants of accepted/completed exchanges only)
  listMessages(exchangeId: Uuid): Promise<Message[]>
  sendMessage(exchangeId: Uuid, body: string): Promise<Message>

  // Realtime
  onMessage(exchangeId: Uuid, cb: (m: Message) => void): Unsubscribe
  onExchangesChanged(cb: () => void): Unsubscribe
}

export class ApiError extends Error {
  readonly code: 'unauthenticated' | 'not_found' | 'forbidden' | 'invalid' | 'conflict'
  constructor(code: ApiError['code'], message: string) {
    super(message)
    this.code = code
  }
}

export const MESSAGE_MAX = 2000
