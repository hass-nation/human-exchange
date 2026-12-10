# Frontend contract — what the UI can call and how

Audience: the frontend workstream (Claude) and integration (Codex).
Authority: `docs/CONTRACT.md`. If this file and the database disagree, the
database wins and the difference is a bug to report.

Rules for the UI:

- No "verified student" badge in v1. There is no verification column and no
  verification process. Do not imply one.
- Never collect or display email addresses, phone numbers, or exact addresses.
  `campus_label` is a broad label ("North Campus") and is optional.
- All reads and writes use the anon/publishable key and the signed-in session.
  RLS is the authorization boundary. Hiding a button is not security.
- Never show raw Postgres errors to users. Map them, then log the original.

---

## 1. Types

Drop this file in as `src/lib/types.ts` (or merge it with the app's types).
Every union matches a `CHECK` constraint in `0001_schema.sql`.

```ts
export type ListingKind = 'offer' | 'request';
export type ListingStatus = 'active' | 'paused' | 'archived';
export type Availability = 'weekday_day' | 'weekday_evening' | 'weekend' | 'flexible';
export type DeliveryMode = 'remote' | 'in_person' | 'either';
export type SessionMinutes = 30 | 45 | 60 | 90;
export type RemotePreference = 'remote' | 'in_person' | 'either';
export type ExchangeStatus = 'proposed' | 'accepted' | 'declined' | 'cancelled' | 'completed';

export const CATEGORIES = [
  'coding',
  'maths',
  'languages',
  'writing',
  'design',
  'music',
  'science',
  'career',
  'study_skills',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Profile {
  id: string;
  display_name: string;
  bio: string;
  campus_label: string | null;
  remote_preference: RemotePreference;
  created_at: string;
  updated_at: string;
}

export interface Listing {
  id: string;
  owner_id: string;
  kind: ListingKind;
  title: string;
  category: Category;
  tags: string[];
  availability: Availability;
  session_minutes: SessionMinutes;
  delivery_mode: DeliveryMode;
  status: ListingStatus;
  created_at: string;
  updated_at: string;
}

export interface Exchange {
  id: string;
  offer_listing_id: string;
  request_listing_id: string;
  proposer_id: string;
  recipient_id: string;
  status: ExchangeStatus;
  proposer_completed: boolean;
  recipient_completed: boolean;
  created_at: string;
  updated_at: string;
  responded_at: string | null;
  completed_at: string | null;
}

export interface Message {
  id: string;
  exchange_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

/** Row of the public.discovery_listings view (active listings only). */
export interface DiscoveryListing {
  id: string;
  owner_id: string;
  owner_display_name: string;
  owner_bio: string;
  owner_campus_label: string | null;
  owner_remote_preference: RemotePreference;
  kind: ListingKind;
  title: string;
  category: Category;
  tags: string[];
  availability: Availability;
  session_minutes: SessionMinutes;
  delivery_mode: DeliveryMode;
  created_at: string;
}

/** Input for creating or editing a listing. Server fills the rest. */
export interface ListingInput {
  kind: ListingKind;
  title: string;
  category: Category;
  tags: string[];
  availability: Availability;
  session_minutes: SessionMinutes;
  delivery_mode: DeliveryMode;
}
```

---

## 2. Supabase calls

Client setup (once):

```ts
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);
```

Every call below must be wrapped so the UI can show a message. Use this small
helper, not a big result library:

```ts
export type ApiError = { message: string; code?: string };

export async function unwrap<T>(
  run: () => Promise<{ data: T | null; error: { message: string; code?: string } | null }>,
): Promise<T> {
  const { data, error } = await run();
  if (error) throw { message: error.message, code: error.code } satisfies ApiError;
  return data as T;
}
```

### Auth

| Action | Call |
|---|---|
| Sign up | `supabase.auth.signUp({ email, password })` |
| Sign in | `supabase.auth.signInWithPassword({ email, password })` |
| Sign out | `supabase.auth.signOut()` |
| Session | `supabase.auth.getSession()`, then `supabase.auth.onAuthStateChange` |

A `public.profiles` row is created by a database trigger for every new auth user.
After sign-up, wait for the session, then read the profile. If it is still
missing after a short retry, upsert with the user's own id.

### Profile

```ts
// read my profile
await supabase.from('profiles').select('*').eq('id', userId).single();

// read another participant's public profile
await supabase.from('profiles').select('*').eq('id', otherId).single();

// update my profile (id is the auth user id; the trigger must not fire on update)
await supabase
  .from('profiles')
  .update({ display_name, bio, campus_label, remote_preference })
  .eq('id', userId);
```

### Listings (my own)

```ts
// my listings, all statuses
await supabase.from('listings').select('*').eq('owner_id', userId).order('created_at');

// create
await supabase.from('listings').insert({ ...input, owner_id: userId }).select().single();

// edit
await supabase.from('listings').update(input).eq('id', listingId).select().single();

// archive (soft delete; the UI should call this instead of delete)
await supabase.from('listings').update({ status: 'archived' }).eq('id', listingId);
```

`owner_id` is also enforced by RLS. Sending someone else's id fails, and the UI
must treat that as a bug, not as an expected error.

### Discovery

```ts
// all active listings (RLS already limits the view to active rows)
const { data } = await supabase
  .from('discovery_listings')
  .select('*')
  .order('created_at', { ascending: false });

// filters that must be offered in the UI
await supabase
  .from('discovery_listings')
  .select('*')
  .eq('kind', 'offer')
  .eq('category', 'coding')
  .eq('delivery_mode', 'remote');
```

For "remote" discovery, match `delivery_mode` in `('remote','either')`; for
"in person", `('in_person','either')`.

### Exchanges

```ts
// propose (returns the new exchange id)
await supabase.rpc('propose_exchange', {
  p_offer_listing_id: myOfferId,
  p_request_listing_id: theirRequestId,
});

// accept or decline (recipient only)
await supabase.rpc('respond_to_exchange', { p_exchange_id: id, p_accept: true });

// cancel (either participant, from proposed or accepted)
await supabase.rpc('cancel_exchange', { p_exchange_id: id });

// two-party completion (either participant, from accepted)
await supabase.rpc('confirm_exchange_completion', { p_exchange_id: id });

// inbox: every exchange I am part of (RLS limits rows to me)
await supabase
  .from('exchanges')
  .select('*')
  .order('updated_at', { ascending: false });
```

RPC return shapes: `propose_exchange` returns a `uuid`. The other three return
the updated `public.exchanges` row.

The inbox needs names and titles. There is no joined exchange view in v1, so do
one extra read: collect the ids and query.

```ts
const profileIds = [...new Set(rows.flatMap((e) => [e.proposer_id, e.recipient_id]))];
const listingIds = [...new Set(rows.flatMap((e) => [e.offer_listing_id, e.request_listing_id]))];

const [{ data: profiles }, { data: listings }] = await Promise.all([
  supabase.from('profiles').select('*').in('id', profileIds),
  supabase.from('listings').select('*').in('id', listingIds),
]);
```

### Messages

```ts
// history (participants only; RLS returns zero rows for anyone else)
await supabase
  .from('messages')
  .select('*')
  .eq('exchange_id', exchangeId)
  .order('created_at', { ascending: true });

// send
await supabase
  .from('messages')
  .insert({ exchange_id: exchangeId, sender_id: userId, body })
  .select()
  .single();
```

### Realtime

Subscribe after an exchange becomes `accepted`. See `docs/REALTIME.md` for the
channel setup. The UI must also re-fetch the message list once on mount, because
realtime only delivers new rows.

---

## 3. Deterministic matchmaker

Pure functions, no network, no `Date.now()` inside the scoring. Inputs come from
the signed-in user's active listings plus `discovery_listings` rows. Never
persist a score.

### Inputs

```ts
export interface MatchInput {
  viewer: { id: string; displayName: string };
  /** the viewer's own active listings */
  myOffers: Listing[];
  myRequests: Listing[];
  /** rows from public.discovery_listings (active listings of other people) */
  candidates: DiscoveryListing[];
  /** live exchanges (status proposed or accepted) as canonical pairs */
  livePairs: { offer_listing_id: string; request_listing_id: string }[];
}
```

### Eligibility (all must hold)

1. Complementary kinds: a viewer `offer` pairs with a candidate `request`; a
   viewer `request` pairs with a candidate `offer`.
2. Not the same person: `candidate.owner_id !== viewer.id`.
3. Both listings are active: viewer listing `status === 'active'`; the view only
   returns active candidate rows, so a `candidates` row is active by definition.
4. Related work: same category, related category, or at least one shared tag.
   Categories in the same group count as related:
   - `coding`, `maths`, `science`
   - `writing`, `career`, `study_skills`
   - `languages`, `other`
   - `design`, `music`
5. No live exchange for the pair. The canonical pair key is
   `offer_listing_id + '|' + request_listing_id`, with the offer listing first,
   whichever direction the suggestion points.
6. At most one suggestion per `(pair)` and at most 5 suggestions per listing in
   the UI.

### Ranking

Higher score first. Add the parts that apply:

| Rule | Points |
|---|---|
| Same category | 50 |
| Related category (different category) | 20 |
| Shared tags | 10 each, capped at 30 |
| Availability compatible (equal, or either side `flexible`) | 15 |
| Delivery compatible (equal, or either side `either`) | 10 |
| Reciprocal: the same person also has a listing that fits the viewer's other side | 25 |

Tie-break: reciprocal first, then higher category points, then oldest candidate
listing (`created_at` ascending), then `id` ascending for stability.

### Reason strings (exact format)

Viewer offer → candidate request (outward):

- reciprocal known:
  `You can teach ${myOffer.title}; ${candidate.owner_display_name} wants ${myOffer.title} help and can offer ${theirOffer.title}.`
- no reciprocal offer known:
  `You can teach ${myOffer.title}; ${candidate.owner_display_name} wants ${myOffer.title} help.`

Viewer request → candidate offer (inward):

- `You want ${myRequest.title}; ${candidate.owner_display_name} can teach ${candidate.title}.`

Titles are used verbatim. Keep titles short in the seed data ("Python",
"CV feedback") so the sentence reads naturally. Example output:
`You can teach Python; Maya wants Python help and can offer CV feedback.`

### Reference implementation

```ts
export type MatchSuggestion = {
  direction: 'outward' | 'inward';
  myListing: Listing;
  theirListing: DiscoveryListing;
  score: number;
  reciprocal: boolean;
  sharedTags: string[];
  reason: string;
};

const RELATED_GROUPS: Category[][] = [
  ['coding', 'maths', 'science'],
  ['writing', 'career', 'study_skills'],
  ['languages', 'other'],
  ['design', 'music'],
];

function relatedCategory(a: Category, b: Category): boolean {
  return RELATED_GROUPS.some((group) => group.includes(a) && group.includes(b));
}

function sharedTags(a: { tags: string[] }, b: { tags: string[] }): string[] {
  const theirs = new Set(b.tags.map((t) => t.toLowerCase()));
  return [...new Set(a.tags.map((t) => t.toLowerCase()))].filter((t) => theirs.has(t));
}

const pairKey = (offerListingId: string, requestListingId: string) =>
  `${offerListingId}|${requestListingId}`;

function categoryPoints(a: Category, b: Category): number {
  if (a === b) return 50;
  if (relatedCategory(a, b)) return 20;
  return 0;
}

function compatible<T extends string>(a: T, b: T, wildcard: T): boolean {
  return a === b || a === wildcard || b === wildcard;
}

function reasonFor(
  direction: 'outward' | 'inward',
  myListing: Listing,
  theirListing: DiscoveryListing,
  reciprocalOfferTitle?: string,
): string {
  const name = theirListing.owner_display_name;
  if (direction === 'inward') {
    return `You want ${myListing.title}; ${name} can teach ${theirListing.title}.`;
  }
  if (reciprocalOfferTitle) {
    return `You can teach ${myListing.title}; ${name} wants ${myListing.title} help and can offer ${reciprocalOfferTitle}.`;
  }
  return `You can teach ${myListing.title}; ${name} wants ${myListing.title} help.`;
}

export function findMatches(input: MatchInput): MatchSuggestion[] {
  const { viewer, myOffers, myRequests, candidates, livePairs } = input;
  const live = new Set(livePairs.map((p) => pairKey(p.offer_listing_id, p.request_listing_id)));

  type Draft = MatchSuggestion & { pair: string };
  const drafts: Draft[] = [];

  for (const mine of myOffers) {
    for (const theirRequest of candidates) {
      if (theirRequest.kind !== 'request' || theirRequest.owner_id === viewer.id) continue;
      if (mine.status !== 'active') continue;
      const tags = sharedTags(mine, theirRequest);
      const catPoints = categoryPoints(mine.category, theirRequest.category);
      if (catPoints === 0 && tags.length === 0) continue;
      const pair = pairKey(mine.id, theirRequest.id);
      if (live.has(pair)) continue;
      const score =
        catPoints +
        Math.min(30, tags.length * 10) +
        (compatible(mine.availability, theirRequest.availability, 'flexible') ? 15 : 0) +
        (compatible(mine.delivery_mode, theirRequest.delivery_mode, 'either') ? 10 : 0);
      drafts.push({
        pair,
        direction: 'outward',
        myListing: mine,
        theirListing: theirRequest,
        score,
        reciprocal: false,
        sharedTags: tags,
        reason: reasonFor('outward', mine, theirRequest),
      });
    }
  }

  for (const mine of myRequests) {
    for (const theirOffer of candidates) {
      if (theirOffer.kind !== 'offer' || theirOffer.owner_id === viewer.id) continue;
      if (mine.status !== 'active') continue;
      const tags = sharedTags(mine, theirOffer);
      const catPoints = categoryPoints(mine.category, theirOffer.category);
      if (catPoints === 0 && tags.length === 0) continue;
      const pair = pairKey(theirOffer.id, mine.id);
      if (live.has(pair)) continue;
      const score =
        catPoints +
        Math.min(30, tags.length * 10) +
        (compatible(mine.availability, theirOffer.availability, 'flexible') ? 15 : 0) +
        (compatible(mine.delivery_mode, theirOffer.delivery_mode, 'either') ? 10 : 0);
      drafts.push({
        pair,
        direction: 'inward',
        myListing: mine,
        theirListing: theirOffer,
        score,
        reciprocal: false,
        sharedTags: tags,
        reason: reasonFor('inward', mine, theirOffer),
      });
    }
  }

  // mark reciprocal pairs (same other person fits both of my sides)
  const people = new Map<string, Draft[]>();
  for (const d of drafts) {
    const list = people.get(d.theirListing.owner_id) ?? [];
    list.push(d);
    people.set(d.theirListing.owner_id, list);
  }
  for (const [ownerId, list] of people) {
    const outward = list.find((d) => d.direction === 'outward');
    const inward = list.find((d) => d.direction === 'inward');
    if (outward && inward) {
      outward.reciprocal = true;
      inward.reciprocal = true;
      outward.score += 25;
      inward.score += 25;
      outward.reason = reasonFor('outward', outward.myListing, outward.theirListing, inward.theirListing.title);
    }
  }

  const seen = new Set<string>();
  return drafts
    .filter((d) => (seen.has(d.pair) ? false : (seen.add(d.pair), true)))
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.reciprocal) - Number(a.reciprocal) ||
        a.theirListing.created_at.localeCompare(b.theirListing.created_at) ||
        a.theirListing.id.localeCompare(b.theirListing.id),
    )
    .map(({ pair, ...rest }) => rest);
}
```

"Pass" is local UI state in v1: hiding a suggestion writes nothing. Only accept,
decline, cancel and complete change data.

---

## 4. States the UI must handle

| Screen | Loading | Empty | Validation | Error |
|---|---|---|---|---|
| Sign in / up | Button disabled with "Signing in…" | — | email format, password length >= 6, confirm password | wrong password, email already registered, network |
| Profile | skeleton card | "Add a display name to be discoverable." | display name 1..60 after trim, bio <= 500 | RLS/zero row → "We could not load your profile. Refresh." |
| My listings | 2 skeleton cards | "You have no offers yet. Add one so others can find you." + separate empty state for requests | title 3..120, at most 8 tags, tags <= 32 chars, category required | insert fails → keep the form filled, show the message |
| Discovery | skeleton grid | "No active listings match this filter." + "Clear filters" | n/a | network; zero rows from RLS is an error state, not empty |
| Matches | "Finding swaps…" | "No compatible swap yet. Add a second listing or widen a filter." | n/a | n/a (pure function, cannot fail) |
| Exchange inbox | skeleton rows | "No proposals yet." | n/a | n/a |
| Exchange detail | skeleton + "Connecting…" for chat | "No messages yet. Say hello." | message 1..2000 after trim | see error map |
| Chat realtime | "Reconnecting…" banner on `CHANNEL_ERROR` | — | — | show a "retry" button; never drop unsent text |

### Error map

Codes and message text below are the ones raised by `0001_schema.sql`. Map on
`code` first, then on the message text, and keep the original in the console.

| Situation | Code | Database message (start of it) | User message |
|---|---|---|---|
| A live exchange already exists for this pair | `23505` | `an exchange for these two listings already exists` | "You already have an open swap for these two skills." |
| Caller is not the recipient | `42501` | `only the recipient can respond to this exchange` | "Only the person who received this proposal can answer it." |
| Exchange is no longer `proposed` | `22023` | `this exchange is no longer open for a response` | "This swap already changed. Refresh to see the latest state." |
| Exchange is closed (any status change) | `22023` | `this exchange is <status> and cannot change` | "This swap is closed." |
| Caller is not a participant | `42501` | `only the two participants can <action> this exchange` | "You are not part of this swap." |
| Message on an exchange that is not `accepted` (proposed, or closed after completion) | `22023` | `messages are only allowed in an accepted exchange` | "Messages are read-only once the swap is complete." ("Messages open after the swap is accepted." while still proposed) |
| Message sent as someone else | `42501` | `you can only send messages as yourself` | "Your session changed. Sign in again." |
| Listing not active | `22023` | `both listings must be active` | "That listing is no longer available. Pick another." |
| Offer not owned by the caller | `42501` | `the offer must be one of your own offers` | "You can only offer your own skills." |
| Completion before acceptance | `22023` | `only an accepted exchange can be completed` | "Accept the swap before marking it complete." |
| Both confirmations needed | `22023` | `both participants must confirm completion first` | "Waiting for the other student to confirm." |
| Row id does not exist, or RLS hides it | `P0002` | `exchange not found` / `offer listing not found` | "This item is not available to your account." |
| No session | `28000` | `not signed in` | "Sign in to continue." |
| RLS returns zero rows on a plain `select` | no error | — | "This page is not available to your account." — do not show an empty shell |
| Unique conflict on sign-up | `23505` | `duplicate key value violates unique constraint` | "That email already has an account. Sign in instead." |

Never offer a retry loop on `42501`; the caller is simply not allowed.

---

## 5. Out of scope for the frontend

- Payments, credits, escrow, cash values.
- AI matching, embeddings, chatbots.
- Verified-student badges or claims.
- Public contact details or exact locations.
- Group swaps, video, calendars, push notifications, public reviews, trust scores.
