# Human Exchange — data contract (v2, matches `main`)

Source of truth for the database. It matches the README data model, the shared
matching contract, and `docs/frontend-contract.md` (which records exactly what
`src/lib/data.ts` reads and writes). If something must change, change this file
and `docs/frontend-contract.md` first.

**v2 changed the v1 model:** the UI writes tables directly with the anon key, so
there are no exchange RPCs. An exchange now links **four listings** (an offer and
a request from each student), and listings store `availability_slots text[]`.

## Ground rules

- Supabase Postgres, schema `public`. Auth via Supabase Auth (`auth.users`).
- No email, phone, or exact address is stored in `public`.
- RLS is the authorization boundary. Frontend checks are UX only.
- Enum-like columns use `text` + `CHECK`.
- `updated_at` is maintained by `public.touch_updated_at()`.
- Helper predicates are `security definer`, `stable`, `search_path = ''`.
- There is no student verification. No verified column, no badge.

## Tables

### `public.profiles`

| Column | Type | Rules |
|---|---|---|
| `id` | uuid | PK, `references auth.users(id) on delete cascade` |
| `display_name` | text | not null, trimmed 1..40 |
| `bio` | text | not null default `''`, <= 280 |
| `campus_label` | text | null, <= 80 |
| `remote_preference` | text | not null default `'either'`, `remote`/`in_person`/`either` |
| `interests` | text[] | not null default `'{}'`, at most 8, each 1..32 chars |
| `created_at`, `updated_at` | timestamptz | not null, trigger-maintained |

An `after insert` trigger on `auth.users` creates the profile row (display name
from the email local part, fallback `'Student'`). The client may upsert its own
row during onboarding.

### `public.listings`

| Column | Type | Rules |
|---|---|---|
| `id` | uuid | PK default `gen_random_uuid()` |
| `owner_id` | uuid | not null, `references profiles(id) on delete cascade` |
| `kind` | text | not null, `offer` or `request` |
| `title` | text | not null, trimmed 3..60 |
| `category` | text | not null, free text, trimmed 1..40 (the UI suggests Programming, Careers, Languages, Maths, Writing, Design, Music, Study skills) |
| `tags` | text[] | not null default `'{}'`, at most 8, each 1..32 chars, lower-case |
| `availability_slots` | text[] | not null, 1..4 values from `weekday-morning`, `weekday-afternoon`, `weekday-evening`, `weekend` |
| `session_minutes` | integer | not null default 60, in `15,30,45,60,90` |
| `delivery_mode` | text | not null default `'either'`, `remote`/`in_person`/`either` |
| `status` | text | not null default `'active'`, `active`/`paused`/`archived` |
| `created_at`, `updated_at` | timestamptz | not null, trigger-maintained |

Constraints need a helper, because a CHECK cannot call `unnest`:
`public.tags_are_valid(text[])` and `public.slots_are_valid(text[])`, both
immutable, used by the CHECKs.

Indexes: `(owner_id, kind)`, `(status, category)`, GIN on `tags`, GIN on
`availability_slots`.

### `public.exchanges`

| Column | Type | Rules |
|---|---|---|
| `id` | uuid | PK default `gen_random_uuid()` |
| `proposer_id` | uuid | not null, `references profiles(id)` |
| `recipient_id` | uuid | not null, `references profiles(id)` |
| `proposer_offer_listing_id` | uuid | not null, `references listings(id) on delete restrict` |
| `proposer_request_listing_id` | uuid | not null, same |
| `recipient_offer_listing_id` | uuid | not null, same |
| `recipient_request_listing_id` | uuid | not null, same |
| `status` | text | not null default `'proposed'`, `proposed`/`accepted`/`declined`/`cancelled`/`completed` |
| `proposer_confirmed_at` | timestamptz | null |
| `recipient_confirmed_at` | timestamptz | null |
| `created_at`, `updated_at` | timestamptz | not null, trigger-maintained |

Rules enforced by the trigger, not by the UI:
- `proposer_id <> recipient_id`, and the four listing ids are distinct.
- The proposer owns the two `proposer_*` listings: the offer row is kind `offer`,
  the request row is kind `request`. The recipient owns the two `recipient_*`
  listings, same kinds.
- All four listings must be `active` when the exchange is created.
- One live exchange per four-listing quartet: partial unique index on the four
  listing ids `where status in ('proposed','accepted')`.
- A client insert must be `proposed`, with both confirmation timestamps null.
- Transitions: `proposed → accepted | declined` (recipient only);
  `proposed → cancelled` (proposer, "withdraw"); `accepted → cancelled` (either);
  `accepted → completed` only when both confirmation timestamps are non-null.
  Terminal states are frozen.
- Confirmation timestamps: each participant may only move their own column from
  null to a value, only while `accepted`. The trigger overwrites the value with
  `now()`. Nobody can set the other side's column. When both are non-null the
  trigger sets `status = 'completed'` and `updated_at = now()`.
- Participant and listing columns are immutable after insert.
- A trusted server-side path (no JWT, so `auth.uid()` is null: the seed or
  service role) skips the actor checks. A signed-in client always has a JWT.

### `public.messages`

| Column | Type | Rules |
|---|---|---|
| `id` | uuid | PK default `gen_random_uuid()` |
| `exchange_id` | uuid | not null, `references exchanges(id) on delete cascade` |
| `sender_id` | uuid | not null, `references profiles(id)` |
| `body` | text | not null, trimmed 1..2000 |
| `created_at` | timestamptz | not null default `now()` |

Immutable after insert. Insert only while the exchange is `accepted`. Index on
`(exchange_id, created_at)`.

## Row Level Security

Full matrix in `docs/POLICY_MATRIX.md`. Implement exactly:

- `anon`: no access to any table or the view.
- `profiles`: authenticated read all; insert/update only `id = auth.uid()`;
  no delete.
- `listings`: authenticated read rows that are `active`, **or** their own (any
  status), **or** referenced by an exchange they take part in (so a paused
  listing in an accepted swap stays visible to both participants). Insert,
  update, delete only where `owner_id = auth.uid()`.
- `exchanges`: read/update only participants; insert only with
  `proposer_id = auth.uid()` and a valid quartet; no delete.
- `messages`: read only for participants; insert only with
  `sender_id = auth.uid()`, by a participant, into an `accepted` exchange; no
  update or delete.
- Helpers: `is_exchange_participant(uuid)`,
  `is_listing_in_my_exchange(uuid)`, `can_propose_exchange(four ids, recipient)`.
  The last one must not recurse into the exchanges policy; it reads listings and
  takes the actor from `auth.uid()`.

## Discovery view

`public.discovery_listings` (`security_invoker = true`):
`id`, `owner_id`, `owner_display_name`, `owner_bio`, `owner_campus_label`,
`owner_remote_preference`, `kind`, `title`, `category`, `tags`,
`availability_slots`, `session_minutes`, `delivery_mode`, `created_at`.
Active listings only, public profile fields only.

## Realtime

`messages` and `exchanges` in the `supabase_realtime` publication. Realtime
Postgres Changes applies the caller's SELECT policy. `exchanges` needs
`replica identity full` so UPDATE payloads carry the status.

## File ownership

| Path | Workstream |
|---|---|
| `supabase/migrations/0001_schema.sql` | schema |
| `supabase/migrations/0002_rls.sql`, `docs/POLICY_MATRIX.md` | RLS |
| `supabase/migrations/0003_realtime.sql`, `docs/REALTIME.md` | realtime |
| `supabase/seed.sql`, `docs/DEMO_ACCOUNTS.md` | seed |
| `tests/rls_check.sql`, `scripts/verify-rls.sh`, `docs/VERIFY.md` | verification |
| `docs/FRONTEND_CONTRACT.md`, `docs/SETUP.md` | frontend notes and setup |
