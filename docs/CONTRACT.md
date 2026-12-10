# Human Exchange — data contract (v1, locked)

This file is the single source of truth for the database, the RPCs, and the
frontend data access. Every workstream builds against these names. Do not invent
fields. If something here must change, change this file first.

Owner: Freebuff (schema, RLS, realtime). Consumer: Claude (UI) and Codex
(integration).

## Ground rules

- Database: Supabase Postgres, schema `public`. Auth: Supabase Auth (`auth.users`).
- Nothing here stores email, phone numbers, or exact addresses.
- All client access goes through the anon/publishable key. RLS is the only
  authorization boundary. No service-role key in the frontend.
- Status and enum-like columns use `text` + `CHECK` constraints (easy to extend,
  readable in errors). Allowed values are listed below and must match the
  TypeScript unions in `docs/FRONTEND_CONTRACT.md`.
- Timestamps are `timestamptz`, default `now()`, not null.
- `updated_at` is maintained by a trigger (`public.touch_updated_at()`), never by
  the client.
- Helper predicates used inside policies are `security definer`, `stable`, and
  pin `search_path = ''` with fully qualified names.
- "Verified student" is **not** implemented in v1. There is no verified column
  and the UI must not show a verified badge.

## Categories

One fixed list, used by listings and by the matchmaker:

```
coding, maths, languages, writing, design, music, science, career, study_skills, other
```

## Enumerated values

| Field | Values |
|---|---|
| `listings.kind` | `offer`, `request` |
| `listings.status` | `active`, `paused`, `archived` |
| `listings.availability` | `weekday_day`, `weekday_evening`, `weekend`, `flexible` |
| `listings.delivery_mode` | `remote`, `in_person`, `either` |
| `listings.session_minutes` | `30`, `45`, `60`, `90` |
| `profiles.remote_preference` | `remote`, `in_person`, `either` |
| `exchanges.status` | `proposed`, `accepted`, `declined`, `cancelled`, `completed` |

## Tables

### `public.profiles`

| Column | Type | Rules |
|---|---|---|
| `id` | `uuid` | PK, `references auth.users(id) on delete cascade` |
| `display_name` | `text` | not null, trimmed length 1..60 |
| `bio` | `text` | not null default `''`, length <= 500 |
| `campus_label` | `text` | null allowed, length <= 80 (broad label, e.g. "North Campus") |
| `remote_preference` | `text` | not null default `'either'`, one of the values above |
| `created_at` | `timestamptz` | not null default `now()` |
| `updated_at` | `timestamptz` | not null default `now()`, trigger-maintained |

A profile row is created automatically for every new `auth.users` row by an
`after insert` trigger on `auth.users` (display name falls back to the part of
the email before `@`, or `'Student'`). The client may also upsert its own row.

### `public.listings`

| Column | Type | Rules |
|---|---|---|
| `id` | `uuid` | PK default `gen_random_uuid()` |
| `owner_id` | `uuid` | not null, `references public.profiles(id) on delete cascade` |
| `kind` | `text` | not null, `offer` or `request` |
| `title` | `text` | not null, trimmed length 3..120 |
| `category` | `text` | not null, one of the categories |
| `tags` | `text[]` | not null default `'{}'`, at most 8 tags, each 1..32 chars, lower-cased |
| `availability` | `text` | not null default `'flexible'` |
| `session_minutes` | `integer` | not null default `60` |
| `delivery_mode` | `text` | not null default `'either'` |
| `status` | `text` | not null default `'active'` |
| `created_at` / `updated_at` | `timestamptz` | as above |

Constraints and indexes:

- `check (array_length(tags, 1) is null or array_length(tags, 1) <= 8)`
- index on `(owner_id, kind)`, index on `(status, category)`, GIN index on `tags`.

### `public.exchanges`

| Column | Type | Rules |
|---|---|---|
| `id` | `uuid` | PK default `gen_random_uuid()` |
| `offer_listing_id` | `uuid` | not null, `references public.listings(id) on delete restrict` |
| `request_listing_id` | `uuid` | not null, `references public.listings(id) on delete restrict` |
| `proposer_id` | `uuid` | not null, `references public.profiles(id)` |
| `recipient_id` | `uuid` | not null, `references public.profiles(id)` |
| `status` | `text` | not null default `'proposed'` |
| `proposer_completed` | `boolean` | not null default `false` |
| `recipient_completed` | `boolean` | not null default `false` |
| `created_at` / `updated_at` | `timestamptz` | as above |
| `responded_at` | `timestamptz` | null |
| `completed_at` | `timestamptz` | null |

Rules (enforced by constraint or trigger, not only by the UI):

- `check (proposer_id <> recipient_id)` — no self-matches.
- The `offer_listing_id` row must have `kind = 'offer'`; the
  `request_listing_id` row must have `kind = 'request'`.
- The offer must be owned by `proposer_id`; the request must be owned by
  `recipient_id`. (The proposer offers a skill and asks the other person for one.)
- The two listings must have different `owner_id` values.
- At most one live exchange per `(offer_listing_id, request_listing_id)` pair:
  `unique index ... where status in ('proposed','accepted')`.
- Index on `proposer_id`, `recipient_id`, and `(status)` for the inbox.

### Status transitions (enforced by trigger)

| From | To | Who may do it |
|---|---|---|
| `proposed` | `accepted` | recipient only |
| `proposed` | `declined` | recipient only |
| `proposed` | `cancelled` | proposer or recipient |
| `accepted` | `cancelled` | proposer or recipient |
| `accepted` | `completed` | system: when both completion flags are true |
| `declined`, `cancelled`, `completed` | — | terminal, no change |

- `responded_at` is set by the trigger when the recipient accepts or declines.
- `completed_at` is set when the status becomes `completed`.
- `proposer_completed` / `recipient_completed` can only be set from `false` to
  `true` by the matching participant, and only while the status is `accepted`.
- Any other change to `status`, `proposer_id`, `recipient_id`, or the listing
  ids is rejected by the trigger (the participant columns are immutable).
- `responded_at` and `completed_at` are written only by the trigger. A direct
  update that tries to set either value is rejected, so the demo history cannot
  be back-dated or forged by a participant.
- Messages can be inserted only while the exchange is `accepted`. A completed or
  cancelled exchange keeps its history but accepts no new messages.
- Rows written by a trusted server-side path (no JWT, so `auth.uid()` is null —
  the seed or the service role) skip the "who may do it" actor checks. This is
  how `supabase/seed.sql` inserts the already-accepted demo exchange. A
  signed-in client always has a JWT and cannot take this path; RLS is the gate
  for it either way.

### `public.messages`

| Column | Type | Rules |
|---|---|---|
| `id` | `uuid` | PK default `gen_random_uuid()` |
| `exchange_id` | `uuid` | not null, `references public.exchanges(id) on delete cascade` |
| `sender_id` | `uuid` | not null, `references public.profiles(id)` |
| `body` | `text` | not null, trimmed length 1..2000 |
| `created_at` | `timestamptz` | not null default `now()` |

Immutable after insert: no update or delete policy. Index on
`(exchange_id, created_at)`.

## Row Level Security summary

Full allow/deny matrix lives in `docs/POLICY_MATRIX.md`. Rules to implement:

- `profiles`: signed-in users read all profiles (public fields only); insert and
  update only `id = auth.uid()`; no delete.
- `listings`: signed-in users read `status = 'active'` rows plus their own rows
  of any status; insert/update/delete only where `owner_id = auth.uid()`.
- `exchanges`: read/update only for the two participants; insert only with
  participant checks above; never delete.
- `messages`: read for the two participants of the exchange; insert only by the
  participant who is the sender, and only while the exchange is `accepted`.

## RPCs (the only supported write path for exchanges)

All are `public`, callable by `authenticated`, `security definer`,
`search_path = ''`, and raise a clear Postgres error when the caller is not
allowed. They take the acting user from `auth.uid()`, never from a parameter.

| Function | Returns | Behaviour |
|---|---|---|
| `propose_exchange(p_offer_listing_id uuid, p_request_listing_id uuid)` | `uuid` (exchange id) | Validates the pair (kinds, ownership, different owners, both listings active), sets `proposer_id = auth.uid()`, inserts as `proposed`. Raises if a live exchange already exists for the pair. |
| `respond_to_exchange(p_exchange_id uuid, p_accept boolean)` | `public.exchanges` | Recipient only, only from `proposed`. Sets `accepted` or `declined` and `responded_at`. |
| `cancel_exchange(p_exchange_id uuid)` | `public.exchanges` | Either participant, only from `proposed` or `accepted`. |
| `confirm_exchange_completion(p_exchange_id uuid)` | `public.exchanges` | Either participant, only from `accepted`. Sets the caller's completion flag; when both flags are true the status becomes `completed` and `completed_at` is set. |

Reads are plain `select` under RLS. No RPC is needed to read.

## Discovery read model

`public.discovery_listings` — a view (`security_invoker = true`) with columns:

`id`, `owner_id`, `owner_display_name`, `owner_bio`, `owner_campus_label`,
`owner_remote_preference`, `kind`, `title`, `category`, `tags`, `availability`,
`session_minutes`, `delivery_mode`, `created_at`.

It exposes only `status = 'active'` listings joined to the profile fields that
are public to signed-in users. The deterministic matchmaker in the frontend
reads this view.

## Realtime

- `messages` and `exchanges` are added to the `supabase_realtime` publication.
- Realtime Postgres Changes respects the SELECT policies above, so a third
  account receives no rows and can subscribe but never sees data.
- Clients subscribe with
  `filter: exchange_id=eq.<id>` and no `REPLICA IDENTITY` tricks; `messages`
  uses the default primary-key identity.
- No client-side broadcast channels are used in v1.

## File ownership (do not cross)

| Path | Workstream |
|---|---|
| `supabase/migrations/0001_schema.sql` | schema |
| `supabase/migrations/0002_rls.sql`, `docs/POLICY_MATRIX.md` | RLS |
| `supabase/migrations/0003_realtime.sql`, `docs/REALTIME.md` | realtime |
| `supabase/seed.sql`, `docs/DEMO_ACCOUNTS.md` | seed |
| `tests/rls_check.sql`, `scripts/verify-rls.sh`, `docs/VERIFY.md` | verification |
| `docs/FRONTEND_CONTRACT.md`, `docs/SETUP.md`, `supabase/config.toml`, `.env.example` | docs/config |
