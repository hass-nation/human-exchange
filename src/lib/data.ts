/**
 * Data access against the Supabase backend (migrations on the backend branch;
 * calls follow its docs/FRONTEND_CONTRACT.md).
 *
 * The browser is never the authorization boundary. RLS and the exchange
 * triggers enforce every rule; this file only maps rows and turns database
 * errors into messages a student can act on.
 */
import type { RealtimeChannel } from '@supabase/supabase-js'
import { db } from './supabase'
import type {
  Availability,
  Category,
  Exchange,
  ExchangeStatus,
  Listing,
  ListingStatus,
  Message,
  NewListing,
  Profile,
} from './types'
import { LIMITS, slotsFor } from './types'

// ---------- rows ----------

interface ProfileRow {
  id: string
  display_name: string
  bio: string | null
  campus_label: string | null
  remote_preference: Profile['remotePreference']
}

interface ListingRow {
  id: string
  owner_id: string
  kind: Listing['kind']
  title: string
  category: Category
  tags: string[] | null
  availability: Availability
  session_minutes: number
  delivery_mode: Listing['deliveryMode']
  status?: ListingStatus // absent on discovery_listings (always active)
  created_at: string
}

/** Row of the `discovery_listings` view: an active listing plus its owner's public profile. */
interface DiscoveryRow extends ListingRow {
  owner_display_name: string
  owner_bio: string | null
  owner_campus_label: string | null
  owner_remote_preference: Profile['remotePreference']
}

interface ExchangeRow {
  id: string
  offer_listing_id: string
  request_listing_id: string
  proposer_id: string
  recipient_id: string
  status: ExchangeStatus
  proposer_completed: boolean
  recipient_completed: boolean
  created_at: string
  updated_at: string
  responded_at: string | null
  completed_at: string | null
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
})

export const toListing = (r: ListingRow): Listing => ({
  id: r.id,
  ownerId: r.owner_id,
  kind: r.kind,
  title: r.title,
  category: r.category,
  tags: r.tags ?? [],
  availability: r.availability,
  availabilitySlots: slotsFor(r.availability),
  sessionMinutes: r.session_minutes,
  deliveryMode: r.delivery_mode,
  status: r.status === 'active' || r.status === undefined ? 'active' : 'paused',
  createdAt: r.created_at,
})

export const toExchange = (r: ExchangeRow): Exchange => ({
  id: r.id,
  offerListingId: r.offer_listing_id,
  requestListingId: r.request_listing_id,
  proposerId: r.proposer_id,
  recipientId: r.recipient_id,
  status: r.status,
  proposerCompleted: r.proposer_completed,
  recipientCompleted: r.recipient_completed,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  respondedAt: r.responded_at,
  completedAt: r.completed_at,
})

export const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  exchangeId: r.exchange_id,
  senderId: r.sender_id,
  body: r.body,
  createdAt: r.created_at,
})

// ---------- errors ----------

interface DbError {
  code?: string
  message: string
}

/** Database messages (from the backend's error map) → what a student should read. */
const FRIENDLY: [RegExp, string][] = [
  [/already exists/i, 'You already have an open swap for these two skills.'],
  [/only the recipient can/i, 'Only the person who received this proposal can answer it.'],
  [/no longer open for a response/i, 'This swap already changed. Refresh to see the latest state.'],
  [/is (declined|cancelled|completed) and cannot change/i, 'This swap is closed.'],
  [/only the two participants/i, 'You are not part of this swap.'],
  [/messages are only allowed in an accepted exchange/i, 'Messages are only open while a swap is accepted.'],
  [/you can only send messages as yourself/i, 'Your session changed. Sign in again.'],
  [/both listings must be active/i, 'That listing is no longer available. Pick another.'],
  [/the offer must be one of your own/i, 'You can only offer your own skills.'],
  [/only an accepted exchange can be completed/i, 'Accept the swap before marking it complete.'],
  [/both participants must confirm/i, 'Waiting for the other student to confirm.'],
  [/not found/i, 'This item is not available to your account.'],
  [/not signed in|JWT/i, 'Sign in to continue.'],
  [/User already registered|duplicate key/i, 'That email already has an account. Sign in instead.'],
  [/Invalid login credentials/i, 'That email and password don’t match an account.'],
  [/Failed to fetch|NetworkError|network/i, 'Can’t reach the server. Check your connection and try again.'],
]

export function friendlyError(e: DbError | Error | unknown): Error {
  const err = e as DbError
  const raw = err?.message ?? String(e)
  console.error('[human-exchange]', err?.code ?? '', raw)
  for (const [re, text] of FRIENDLY) if (re.test(raw)) return new Error(text)
  return new Error(raw)
}

function unwrap<T>(res: { data: T | null; error: DbError | null }): T {
  if (res.error) throw friendlyError(res.error)
  if (res.data === null) throw new Error('This item is not available to your account.')
  return res.data
}

async function myId(): Promise<string> {
  const { data } = await db().auth.getUser()
  if (!data.user) throw new Error('Sign in to continue.')
  return data.user.id
}

// ---------- auth ----------

export async function signUp(email: string, password: string) {
  const { data, error } = await db().auth.signUp({ email, password })
  if (error) throw friendlyError(error)
  return { needsConfirmation: !data.session }
}

export async function signIn(email: string, password: string) {
  const { error } = await db().auth.signInWithPassword({ email, password })
  if (error) throw friendlyError(error)
}

export async function signOut() {
  await db().auth.signOut()
}

// ---------- profiles ----------

/** The backend creates a profile row on sign-up, so null here is unusual. */
export async function getMyProfile(): Promise<Profile | null> {
  const id = await myId()
  const { data, error } = await db().from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw friendlyError(error)
  return data ? toProfile(data as ProfileRow) : null
}

export async function saveMyProfile(p: Omit<Profile, 'id'>): Promise<Profile> {
  const id = await myId()
  const row = {
    id,
    display_name: p.displayName.trim().slice(0, LIMITS.displayName),
    bio: p.bio.trim().slice(0, LIMITS.bio),
    campus_label: p.campusLabel?.trim().slice(0, LIMITS.campus) || null,
    remote_preference: p.remotePreference,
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

/**
 * Every active listing (mine included) with owner profiles, from the
 * `discovery_listings` view. Powers discovery, stats and matching.
 */
export async function listBoard(): Promise<{ listings: Listing[]; profiles: Map<string, Profile> }> {
  const rows = unwrap(
    await db().from('discovery_listings').select('*').order('created_at', { ascending: false }),
  ) as DiscoveryRow[]
  const profiles = new Map<string, Profile>()
  for (const r of rows) {
    profiles.set(r.owner_id, {
      id: r.owner_id,
      displayName: r.owner_display_name,
      bio: r.owner_bio ?? '',
      campusLabel: r.owner_campus_label,
      remotePreference: r.owner_remote_preference,
    })
  }
  return { listings: rows.map(toListing), profiles }
}

export async function listMyListings(): Promise<Listing[]> {
  const id = await myId()
  const rows = unwrap(
    await db()
      .from('listings')
      .select('*')
      .eq('owner_id', id)
      .neq('status', 'archived')
      .order('created_at'),
  ) as ListingRow[]
  return rows.map(toListing)
}

/** Listings by id. RLS returns other people's listings only while they are active. */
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
    category: l.category,
    tags: normalizeTags(l.tags),
    availability: l.availability,
    session_minutes: l.sessionMinutes,
    delivery_mode: l.deliveryMode,
    status: 'active',
  }
  return toListing(unwrap(await db().from('listings').insert(row).select().single()))
}

export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))]
}

export async function setListingStatus(id: string, status: ListingStatus): Promise<void> {
  unwrap(await db().from('listings').update({ status }).eq('id', id).select().single())
}

// ---------- exchanges (writes go through the backend's RPCs) ----------

export async function listMyExchanges(): Promise<Exchange[]> {
  // RLS returns only exchanges where I am proposer or recipient.
  const rows = unwrap(
    await db().from('exchanges').select('*').order('updated_at', { ascending: false }),
  ) as ExchangeRow[]
  return rows.map(toExchange)
}

export async function getExchange(id: string): Promise<Exchange | null> {
  const { data, error } = await db().from('exchanges').select('*').eq('id', id).maybeSingle()
  if (error) throw friendlyError(error)
  return data ? toExchange(data as ExchangeRow) : null
}

/** Propose my offer for their request. Returns the new exchange id. */
export async function propose(offerListingId: string, requestListingId: string): Promise<string> {
  return unwrap(
    await db().rpc('propose_exchange', {
      p_offer_listing_id: offerListingId,
      p_request_listing_id: requestListingId,
    }),
  ) as string
}

const rpcExchange = async (fn: string, args: Record<string, unknown>) =>
  toExchange(unwrap(await db().rpc(fn, args)) as ExchangeRow)

export const acceptExchange = (id: string) =>
  rpcExchange('respond_to_exchange', { p_exchange_id: id, p_accept: true })
export const declineExchange = (id: string) =>
  rpcExchange('respond_to_exchange', { p_exchange_id: id, p_accept: false })
export const cancelExchange = (id: string) => rpcExchange('cancel_exchange', { p_exchange_id: id })
/** Confirms my side; the database completes the exchange once both sides confirm. */
export const confirmComplete = (id: string) =>
  rpcExchange('confirm_exchange_completion', { p_exchange_id: id })

// ---------- messages ----------

export async function listMessages(exchangeId: string): Promise<Message[]> {
  const rows = unwrap(
    await db().from('messages').select('*').eq('exchange_id', exchangeId).order('created_at'),
  ) as MessageRow[]
  return rows.map(toMessage)
}

export async function sendMessage(exchangeId: string, body: string): Promise<Message> {
  const text = body.trim()
  if (!text) throw new Error('Write a message first.')
  if (text.length > LIMITS.message) throw new Error(`Messages are limited to ${LIMITS.message} characters.`)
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

export type LiveStatus = 'connecting' | 'live' | 'reconnecting'

/** Live inserts for one exchange's chat. RLS limits delivery to participants. */
export function subscribeToMessages(
  exchangeId: string,
  onInsert: (m: Message) => void,
  onStatus?: (s: LiveStatus) => void,
) {
  onStatus?.('connecting')
  const channel: RealtimeChannel = db()
    .channel(`messages:${exchangeId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `exchange_id=eq.${exchangeId}` },
      (payload) => onInsert(toMessage(payload.new as MessageRow)),
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') onStatus?.('live')
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') onStatus?.('reconnecting')
    })
  return () => {
    void db().removeChannel(channel)
  }
}

/** Any change to exchanges I can see (new proposals, status changes). */
export function subscribeToExchanges(onChange: (e: Exchange, kind: 'INSERT' | 'UPDATE') => void) {
  const channel = db()
    .channel(`exchanges:${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'exchanges' }, (payload) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        onChange(toExchange(payload.new as ExchangeRow), payload.eventType)
      }
    })
    .subscribe()
  return () => {
    void db().removeChannel(channel)
  }
}
