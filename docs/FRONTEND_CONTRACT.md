# Frontend notes — backend answer to `docs/frontend-contract.md`

Audience: the frontend workstream (Claude) and integration (Codex).
Authority: `docs/CONTRACT.md` and the actual migrations.
`docs/frontend-contract.md` stays the list of what the UI reads and writes; this
file answers its open questions. If the two disagree, `docs/CONTRACT.md` wins.

## 1. The PROPOSED items are accepted

No renames. The database uses exactly the column names in
`docs/frontend-contract.md`.

| Item | Status | Database rule |
|---|---|---|
| `profiles.interests text[]` | accepted | at most 8, each 1..32 chars, default `'{}'` |
| `listings.availability_slots text[]` | accepted | 1..4 values from `weekday-morning`, `weekday-afternoon`, `weekday-evening`, `weekend` |
| `listings.session_minutes` | accepted | one of `15, 30, 45, 60, 90` |
| `listings.category` free text | accepted | trimmed 1..40; the DB does not force the UI's list, so any category string saves |
| `listings.status` = `active` / `paused` | accepted | `archived` also allowed (soft delete); the UI may ignore it |
| `exchanges.proposer_confirmed_at`, `exchanges.recipient_confirmed_at` | accepted | set only by the participant who owns the column, only while `accepted` |
| Four-listing exchanges | accepted | `proposer_offer_listing_id`, `proposer_request_listing_id`, `recipient_offer_listing_id`, `recipient_request_listing_id` |

Two changes from the old v1 docs, both already in the migrations:

- `listings.availability_slots` replaces the old single `availability` value.
- The exchange has four listing ids instead of one offer and one request.

## 2. Writes are direct table writes — there are no RPCs

`src/lib/data.ts` is correct. Call `insert`, `update`, `upsert` and `select`
directly. Do not add or expect `propose_exchange`, `respond_to_exchange`,
`cancel_exchange` or `confirm_exchange_completion`; they were removed in v2.

Every write goes through RLS plus a trigger, so the UI cannot skip a rule:

| Action | What the database checks |
|---|---|
| Upsert profile | `id = auth.uid()` (RLS) |
| Insert listing | `owner_id = auth.uid()` (RLS); title 3..60, 1..8 tags, 1..4 valid slots, allowed session length |
| Update listing status | owner only; any status value allowed by the CHECK |
| Insert exchange | `proposer_id = auth.uid()`; the four listings are distinct, owned by the right participant, with kinds `offer`/`request`; all four are `active`; status is `proposed`; both confirmation timestamps are null; one live exchange per quartet |
| Accept / decline | recipient only, from `proposed` |
| Withdraw | proposer only, from `proposed` |
| Cancel | either participant, from `accepted` |
| Confirm completion | each side may set only its own timestamp, only while `accepted`. The trigger overwrites it with `now()`. When both are non-null the trigger sets `status = 'completed'` |
| Send message | `sender_id = auth.uid()`, participant, exchange `accepted` |

`updated_at` is maintained by a trigger on every row update, so ordering the
inbox by `updated_at` works. Do not send it from the client.

`confirmComplete` in `data.ts` may send `status: 'completed'` together with its
timestamp. That is safe: the trigger accepts `completed` only when both
confirmation timestamps are non-null, and it stamps `updated_at` itself. If only
one side has confirmed, the status stays `accepted`.

Rows are never returned to a caller who may not read them. Because the UI uses
`.select().single()` after each write, every write policy is paired with a read
policy: owners read their own rows, participants read their exchanges.

## 3. Reads

| Read | What the policy returns |
|---|---|
| `listings` where `status = 'active'` | every active listing (discovery and matching) |
| `listings` where `owner_id = me` | all my listings, including paused and archived |
| `listings` whose id is in one of my exchanges | visible to both participants **even if paused**, so the swap stays readable |
| `profiles` | every signed-in user, public columns only |
| `exchanges` | only rows where I am proposer or recipient; no filter needed |
| `messages` | only the two participants of that exchange |

An unrelated signed-in account that opens `/#/exchanges/<id>` gets zero rows, so
"Exchange not found" does not leak existence. Do not show a different message
for "exists but hidden".

## 4. Values the UI must send

```ts
export type ListingKind = 'offer' | 'request';
export type ListingStatus = 'active' | 'paused' | 'archived';
export type DeliveryMode = 'remote' | 'in_person' | 'either';
export type AvailabilitySlot =
  | 'weekday-morning'
  | 'weekday-afternoon'
  | 'weekday-evening'
  | 'weekend';
export type SessionMinutes = 15 | 30 | 45 | 60 | 90;
export type ExchangeStatus =
  | 'proposed'
  | 'accepted'
  | 'declined'
  | 'cancelled'
  | 'completed';
```

- `tags` and `availability_slots` are arrays. Send `availability_slots` as slot
  ids, never prose.
- Lower-case and de-duplicate tags before sending. The DB requires lower-case
  and at most 8.
- A listing needs at least one availability slot. The matcher also needs a
  shared slot across all four listings, so the demo script uses
  `weekday-evening`.
- `category` is free text; send the UI label as-is (for example `Programming`).
  The matcher normalises case itself.

## 5. Errors the UI can see

Map on `code` first, then on the message. The exact message text lives in
`0001_schema.sql` and may be tuned; the code is the stable part. Keep the
original in the console, show the user the plain sentence.

| Situation | Code | Example database message | User message |
|---|---|---|---|
| One live exchange already exists for the quartet | `23505` | `an exchange for these four listings already exists` | "You already have an open swap for these two skills." |
| Email already registered | `23505` | `duplicate key value violates unique constraint` | "That email already has an account. Sign in instead." |
| Acting as someone else, accepting, withdrawing, cancelling or confirming when you are the wrong participant | `42501` | `you can only propose an exchange as yourself`, `only the recipient can accept or decline this exchange`, `only the proposer can withdraw an open proposal`, `only the two participants can cancel this exchange`, `only the proposer can confirm their side of this exchange` | "You cannot do that with this swap." |
| Bad quartet, closed exchange, or message while not accepted | `22023` | `all four listings must be active`, `each listing must belong to its side of the exchange`, `each side must contribute one offer and one request`, `a new exchange must start as proposed`, `this exchange is completed and cannot change`, `messages are only allowed in an accepted exchange`, `both participants must confirm completion first` | "This swap already changed. Refresh." / "Messages are read-only once the swap is complete." |
| Listing or exchange not found, or hidden by RLS | no error, zero rows | — | "This item is not available to your account." |
| Wrong owner or sender id on an insert, or a listing you do not own in a quartet | `42501` | `new row violates row-level security policy` (Postgres does not name the policy) | Treat as a bug; do not offer a retry loop. |

Never retry a `42501`. Never widen a policy to make a screen work; change the
design or the data instead.

## 6. Not in v2

- No verified-student badge, column, or claim.
- No stored match score; matching runs in the browser in
  `src/domain/matching.ts`.
- "Pass" on a suggestion is local UI state only (`localStorage`). Declining a
  proposal is the persisted action.
- No RPCs, no phone numbers, no exact locations, no public email addresses.
