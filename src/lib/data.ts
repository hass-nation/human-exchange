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
  Category,
  Exchange,
  ExchangeStatus,
  Listing,
  ListingStatus,
  Message,
  NewListing,
  Profile,
} from './types'
import { LIMITS, SLOT_IDS } from './types'
import type { CommunityStats, XpStats } from './game'

// ---------- rows ----------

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
  category: Category
  tags: string[] | null
  availability_slots: string[] | null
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
  proposer_id: string
  recipient_id: string
  proposer_offer_listing_id: string
  proposer_request_listing_id: string
  recipient_offer_listing_id: string
  recipient_request_listing_id: string
  status: ExchangeStatus
  proposer_confirmed_at: string | null
  recipient_confirmed_at: string | null
  created_at: string
  updated_at: string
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
  // The matcher knows active/paused; archived listings are never matched.
  status: r.status === 'archived' ? 'paused' : (r.status ?? 'active'),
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
  proposerConfirmedAt: r.proposer_confirmed_at,
  recipientConfirmedAt: r.recipient_confirmed_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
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

/**
 * Database errors → what a student should read. Mapped on the stable
 * Postgres code first, then the message (backend docs/FRONTEND_CONTRACT.md §5).
 */
const BY_MESSAGE: [RegExp, string][] = [
  [/four listings already exists|exchanges_live_quartet/i, 'You already have an open swap for these two skills.'],
  [/User already registered|already been registered/i, 'That email already has an account. Sign in instead.'],
  [/all four listings must be active/i, 'One of these listings was just paused. Refresh your matches.'],
  [/messages are only allowed in an accepted exchange/i, 'Messages are read-only unless the swap is accepted.'],
  [/both participants must confirm/i, 'Waiting for the other student to confirm.'],
  [/is (declined|cancelled|completed) and cannot change/i, 'This swap is closed.'],
  [/Invalid login credentials/i, 'That email and password don’t match an account.'],
  [/Email not confirmed/i, 'Confirm your email first, then sign in.'],
  [/not signed in|JWT/i, 'Sign in to continue.'],
  [/Failed to fetch|NetworkError|network/i, 'Can’t reach the server. Check your connection and try again.'],
]
const BY_CODE: Record<string, string> = {
  '23505': 'You already have an open swap for these two skills.',
  '42501': 'You can’t do that with this swap.',
  '22023': 'This swap already changed. Refresh to see the latest state.',
  '23514': 'Some details aren’t valid. Check the form and try again.',
  P0002: 'This item is not available to your account.',
}

export function friendlyError(e: DbError | Error | unknown): Error {
  const err = e as DbError
  const raw = err?.message ?? String(e)
  console.error('[human-exchange]', err?.code ?? '', raw)
  for (const [re, text] of BY_MESSAGE) if (re.test(raw)) return new Error(text)
  if (err?.code && BY_CODE[err.code]) return new Error(BY_CODE[err.code])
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
    interests: normalizeInterests(p.interests),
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
      interests: [],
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

/**
 * Listings by id. RLS returns other people's active listings, plus any
 * listing in one of my exchanges even if it is paused.
 */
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
    availability_slots: SLOT_IDS.filter((id) => l.availabilitySlots.includes(id)),
    session_minutes: l.sessionMinutes,
    delivery_mode: l.deliveryMode,
    status: 'active',
  }
  return toListing(unwrap(await db().from('listings').insert(row).select().single()))
}

/** Lower-case, trimmed, de-duplicated; the database rejects anything else. */
export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))]
}

export function normalizeInterests(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const t = raw.trim()
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase())
      out.push(t)
    }
  }
  return out
}

export async function setListingStatus(id: string, status: ListingStatus): Promise<void> {
  unwrap(await db().from('listings').update({ status }).eq('id', id).select().single())
}

// ---------- exchanges (direct writes; RLS + the exchanges trigger enforce the rules) ----------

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

/** The four listings of a suggested swap, seen from the student proposing it. */
export interface Quartet {
  recipientId: string
  myOfferId: string
  myRequestId: string
  theirOfferId: string
  theirRequestId: string
}

/** Propose a swap as the signed-in student. Returns the new exchange. */
export async function propose(q: Quartet): Promise<Exchange> {
  const proposer_id = await myId()
  return toExchange(
    unwrap(
      await db()
        .from('exchanges')
        .insert({
          proposer_id,
          recipient_id: q.recipientId,
          proposer_offer_listing_id: q.myOfferId,
          proposer_request_listing_id: q.myRequestId,
          recipient_offer_listing_id: q.theirOfferId,
          recipient_request_listing_id: q.theirRequestId,
          status: 'proposed',
        })
        .select()
        .single(),
    ),
  )
}

const updateExchange = async (id: string, patch: Record<string, unknown>) =>
  toExchange(unwrap(await db().from('exchanges').update(patch).eq('id', id).select().single()))

export const acceptExchange = (id: string) => updateExchange(id, { status: 'accepted' })
export const declineExchange = (id: string) => updateExchange(id, { status: 'declined' })
/** Withdraw an open proposal, or cancel an accepted swap. */
export const cancelExchange = (id: string) => updateExchange(id, { status: 'cancelled' })

/**
 * Confirm my side. The trigger stamps the time and completes the swap once
 * both sides have confirmed.
 */
export async function confirmComplete(e: Exchange): Promise<Exchange> {
  const me = await myId()
  const column = me === e.proposerId ? 'proposer_confirmed_at' : 'recipient_confirmed_at'
  return updateExchange(e.id, { [column]: new Date().toISOString() })
}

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

// ---------- game (supabase/migrations/0004_xp.sql) ----------

interface XpRow {
  profile_id: string
  completed_swaps: number
  active_swaps: number
  active_listings: number
  taught_categories: number
  profile_complete: boolean
}

/** True when the backend doesn't have the game functions yet. */
const missingFunction = (e: DbError | null) =>
  Boolean(e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message ?? '')))

/**
 * Public XP counts for these students. Null when the game migration isn't
 * deployed, so screens can fall back to the viewer's own numbers.
 */
export async function getXpStats(ids: string[]): Promise<Map<string, XpStats> | null> {
  const unique = [...new Set(ids)].slice(0, 200)
  if (!unique.length) return new Map()
  const { data, error } = await db().rpc('xp_stats', { p_ids: unique })
  if (missingFunction(error)) return null
  if (error) throw friendlyError(error)
  return new Map(
    ((data ?? []) as XpRow[]).map((r) => [
      r.profile_id,
      {
        completedSwaps: r.completed_swaps,
        activeSwaps: r.active_swaps,
        activeListings: r.active_listings,
        taughtCategories: r.taught_categories,
        profileComplete: r.profile_complete,
      },
    ]),
  )
}

export async function getCommunityStats(): Promise<CommunityStats | null> {
  const { data, error } = await db().rpc('community_stats')
  if (missingFunction(error)) return null
  if (error) throw friendlyError(error)
  const r = (Array.isArray(data) ? data[0] : data) as
    | { swaps_completed_total: number; swaps_completed_week: number; swaps_accepted_open: number }
    | undefined
  return r
    ? { swapsCompletedTotal: r.swaps_completed_total, swapsCompletedWeek: r.swaps_completed_week, swapsAcceptedOpen: r.swaps_accepted_open }
    : null
}
