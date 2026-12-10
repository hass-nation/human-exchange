/**
 * Data access against the Supabase schema described in the README.
 *
 * The browser is never the authorization boundary: every query here relies on
 * RLS to scope rows to the signed-in user. The checks in this file exist only
 * to give clearer error messages.
 */
import type { RealtimeChannel } from '@supabase/supabase-js'
import { db } from './supabase'
import type {
  Exchange,
  ExchangeStatus,
  Listing,
  ListingStatus,
  Message,
  NewListing,
  Profile,
} from './types'
import { MESSAGE_MAX } from './types'

// ---------- row types (snake_case, as in the README data model) ----------

interface ProfileRow {
  id: string
  display_name: string
  bio: string | null
  campus_label: string | null
  remote_preference: Profile['remotePreference']
  interests: string[] | null
}

interface ListingRow {
  id: string
  owner_id: string
  kind: Listing['kind']
  title: string
  category: string
  tags: string[] | null
  availability_slots: string[] | null
  session_minutes: number
  delivery_mode: Listing['deliveryMode']
  status: ListingStatus
  created_at: string
}

interface ExchangeRow {
  id: string
  proposer_id: string
  recipient_id: string
  proposer_offer_listing_id: string
  proposer_request_listing_id: string
  recipient_offer_listing_id: string
  recipient_request_listing_id: string
  status: ExchangeStatus
  created_at: string
  updated_at: string
  proposer_confirmed_at: string | null
  recipient_confirmed_at: string | null
}

interface MessageRow {
  id: string
  exchange_id: string
  sender_id: string
  body: string
  created_at: string
}

// ---------- mappers ----------

export const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  displayName: r.display_name,
  bio: r.bio ?? '',
  campusLabel: r.campus_label,
  remotePreference: r.remote_preference,
  interests: r.interests ?? [],
})

export const toListing = (r: ListingRow): Listing => ({
  id: r.id,
  ownerId: r.owner_id,
  kind: r.kind,
  title: r.title,
  category: r.category,
  tags: r.tags ?? [],
  availabilitySlots: r.availability_slots ?? [],
  sessionMinutes: r.session_minutes,
  deliveryMode: r.delivery_mode,
  status: r.status,
  createdAt: r.created_at,
})

export const toExchange = (r: ExchangeRow): Exchange => ({
  id: r.id,
  proposerId: r.proposer_id,
  recipientId: r.recipient_id,
  proposerOfferListingId: r.proposer_offer_listing_id,
  proposerRequestListingId: r.proposer_request_listing_id,
  recipientOfferListingId: r.recipient_offer_listing_id,
  recipientRequestListingId: r.recipient_request_listing_id,
  status: r.status,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  proposerConfirmedAt: r.proposer_confirmed_at ?? null,
  recipientConfirmedAt: r.recipient_confirmed_at ?? null,
})

export const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  exchangeId: r.exchange_id,
  senderId: r.sender_id,
  body: r.body,
  createdAt: r.created_at,
})

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  if (res.data === null) throw new Error('Not found')
  return res.data
}

async function myId(): Promise<string> {
  const { data } = await db().auth.getUser()
  if (!data.user) throw new Error('You are signed out. Sign in again to continue.')
  return data.user.id
}

// ---------- auth ----------

export async function signUp(email: string, password: string) {
  const { data, error } = await db().auth.signUp({ email, password })
  if (error) throw new Error(error.message)
  return { needsConfirmation: !data.session }
}

export async function signIn(email: string, password: string) {
  const { error } = await db().auth.signInWithPassword({ email, password })
  if (error) throw new Error(error.message)
}

export async function signOut() {
  await db().auth.signOut()
}

// ---------- profiles ----------

export async function getMyProfile(): Promise<Profile | null> {
  const id = await myId()
  const { data, error } = await db().from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data ? toProfile(data as ProfileRow) : null
}

export async function saveMyProfile(p: Omit<Profile, 'id'>): Promise<Profile> {
  const id = await myId()
  const row = {
    id,
    display_name: p.displayName.trim(),
    bio: p.bio.trim(),
    campus_label: p.campusLabel?.trim() || null,
    remote_preference: p.remotePreference,
    interests: p.interests,
  }
  return toProfile(unwrap(await db().from('profiles').upsert(row).select().single()))
}

export async function getProfiles(ids: string[]): Promise<Map<string, Profile>> {
  const unique = [...new Set(ids)]
  if (!unique.length) return new Map()
  const rows = unwrap(await db().from('profiles').select('*').in('id', unique)) as ProfileRow[]
  return new Map(rows.map((r) => [r.id, toProfile(r)]))
}

// ---------- listings ----------

export interface ListingFilter {
  category?: string
  deliveryMode?: Listing['deliveryMode']
}

export async function listActiveListings(filter: ListingFilter = {}): Promise<Listing[]> {
  let q = db().from('listings').select('*').eq('status', 'active')
  if (filter.category) q = q.eq('category', filter.category)
  // "either" listings suit both remote and in-person seekers.
  if (filter.deliveryMode && filter.deliveryMode !== 'either') {
    q = q.in('delivery_mode', [filter.deliveryMode, 'either'])
  }
  const rows = unwrap(await q.order('created_at', { ascending: false })) as ListingRow[]
  return rows.map(toListing)
}

export async function listMyListings(): Promise<Listing[]> {
  const id = await myId()
  const rows = unwrap(
    await db().from('listings').select('*').eq('owner_id', id).order('created_at'),
  ) as ListingRow[]
  return rows.map(toListing)
}

export async function getListings(ids: string[]): Promise<Map<string, Listing>> {
  const unique = [...new Set(ids)]
  if (!unique.length) return new Map()
  const rows = unwrap(await db().from('listings').select('*').in('id', unique)) as ListingRow[]
  return new Map(rows.map((r) => [r.id, toListing(r)]))
}

export async function createListing(l: NewListing): Promise<Listing> {
  const owner_id = await myId()
  const row = {
    owner_id,
    kind: l.kind,
    title: l.title.trim(),
    category: l.category.trim(),
    tags: [...new Set(l.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))],
    availability_slots: [...l.availabilitySlots],
    session_minutes: l.sessionMinutes,
    delivery_mode: l.deliveryMode,
    status: 'active',
  }
  return toListing(unwrap(await db().from('listings').insert(row).select().single()))
}

export async function setListingStatus(id: string, status: ListingStatus): Promise<void> {
  unwrap(await db().from('listings').update({ status }).eq('id', id).select().single())
}

// ---------- exchanges ----------

export async function listMyExchanges(): Promise<Exchange[]> {
  // RLS returns only exchanges where I am proposer or recipient.
  const rows = unwrap(
    await db().from('exchanges').select('*').order('updated_at', { ascending: false }),
  ) as ExchangeRow[]
  return rows.map(toExchange)
}

export async function getExchange(id: string): Promise<Exchange | null> {
  const { data, error } = await db().from('exchanges').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data ? toExchange(data as ExchangeRow) : null
}

export interface ProposeInput {
  recipientId: string
  proposerOfferListingId: string
  proposerRequestListingId: string
  recipientOfferListingId: string
  recipientRequestListingId: string
}

export async function propose(p: ProposeInput): Promise<Exchange> {
  const proposer_id = await myId()
  const row = {
    proposer_id,
    recipient_id: p.recipientId,
    proposer_offer_listing_id: p.proposerOfferListingId,
    proposer_request_listing_id: p.proposerRequestListingId,
    recipient_offer_listing_id: p.recipientOfferListingId,
    recipient_request_listing_id: p.recipientRequestListingId,
    status: 'proposed',
  }
  return toExchange(unwrap(await db().from('exchanges').insert(row).select().single()))
}

async function updateExchange(id: string, patch: Partial<ExchangeRow>): Promise<Exchange> {
  return toExchange(
    unwrap(await db().from('exchanges').update(patch).eq('id', id).select().single()),
  )
}

export const acceptExchange = (id: string) => updateExchange(id, { status: 'accepted' })
export const declineExchange = (id: string) => updateExchange(id, { status: 'declined' })
export const cancelExchange = (id: string) => updateExchange(id, { status: 'cancelled' })

/**
 * Record my completion confirmation. When the other side has already
 * confirmed, also move the exchange to `completed`. (The database should
 * enforce this transition too; see docs/frontend-contract.md.)
 */
export async function confirmComplete(ex: Exchange): Promise<Exchange> {
  const me = await myId()
  const now = new Date().toISOString()
  const iAmProposer = ex.proposerId === me
  const otherConfirmed = iAmProposer ? ex.recipientConfirmedAt : ex.proposerConfirmedAt
  const patch: Partial<ExchangeRow> = iAmProposer
    ? { proposer_confirmed_at: now }
    : { recipient_confirmed_at: now }
  if (otherConfirmed) patch.status = 'completed'
  return updateExchange(ex.id, patch)
}

// ---------- messages ----------

export async function listMessages(exchangeId: string): Promise<Message[]> {
  const rows = unwrap(
    await db()
      .from('messages')
      .select('*')
      .eq('exchange_id', exchangeId)
      .order('created_at'),
  ) as MessageRow[]
  return rows.map(toMessage)
}

export async function sendMessage(exchangeId: string, body: string): Promise<Message> {
  const text = body.trim()
  if (!text) throw new Error('Write a message first.')
  if (text.length > MESSAGE_MAX) throw new Error(`Messages are limited to ${MESSAGE_MAX} characters.`)
  const sender_id = await myId()
  return toMessage(
    unwrap(
      await db()
        .from('messages')
        .insert({ exchange_id: exchangeId, sender_id, body: text })
        .select()
        .single(),
    ),
  )
}

// ---------- realtime ----------

/** Live inserts for one exchange's chat. RLS limits delivery to participants. */
export function subscribeToMessages(exchangeId: string, onInsert: (m: Message) => void) {
  const channel: RealtimeChannel = db()
    .channel(`messages:${exchangeId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `exchange_id=eq.${exchangeId}` },
      (payload) => onInsert(toMessage(payload.new as MessageRow)),
    )
    .subscribe()
  return () => {
    void db().removeChannel(channel)
  }
}

/** Any change to exchanges I can see (status updates, new proposals). */
export function subscribeToExchanges(onChange: () => void) {
  const channel = db()
    .channel(`exchanges:${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'exchanges' }, () => onChange())
    .subscribe()
  return () => {
    void db().removeChannel(channel)
  }
}
