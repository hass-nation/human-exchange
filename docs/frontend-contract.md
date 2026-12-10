# Frontend ↔ Supabase contract

This is exactly what the frontend (`src/lib/data.ts`) reads and writes. It follows the README data model and the shared matching contract (`src/domain/matching.ts`). Items marked **PROPOSED** are not in the README yet. Backend: please confirm or rename them, and the frontend will follow.

## Environment

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | Anon / publishable key |

Copy `.env.example` to `.env.local`. **Never** put a service-role key in a `VITE_` variable: Vite ships those to the browser. `.env*` files are git-ignored.

## Tables and columns used

### `profiles`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK = `auth.users.id` | Client upserts its own row after sign-up (onboarding). |
| `display_name` | text not null | ≤ 40 chars in the UI |
| `bio` | text | ≤ 280 chars in the UI |
| `campus_label` | text null | Broad label only |
| `remote_preference` | text | `remote` \| `in_person` \| `either` |
| `interests` | text[] | **PROPOSED**: in the README "Must build" list but missing from the table |

There are no verification fields, and the UI never shows a "verified" badge.

### `listings`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK default `gen_random_uuid()` | |
| `owner_id` | uuid → profiles.id | Client sets it to `auth.uid()`. RLS must enforce this. |
| `kind` | text | `offer` \| `request` |
| `title` | text | 3–60 chars |
| `category` | text | Free text. The UI offers: Programming, Careers, Languages, Maths, Writing, Design, Music, Study skills |
| `tags` | text[] | Client lower-cases and de-duplicates |
| `availability_slots` | text[] | `weekday-morning` \| `weekday-afternoon` \| `weekday-evening` \| `weekend` |
| `session_minutes` | int | 15 / 30 / 45 / 60 / 90 |
| `delivery_mode` | text | `remote` \| `in_person` \| `either` |
| `status` | text | `active` \| `paused` (**PROPOSED** values) |
| `created_at` | timestamptz default now() | |

### `exchanges`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `proposer_id`, `recipient_id` | uuid | Client sets `proposer_id = auth.uid()` |
| `proposer_offer_listing_id`, `proposer_request_listing_id` | uuid | Must be owned by the proposer, with kinds offer and request |
| `recipient_offer_listing_id`, `recipient_request_listing_id` | uuid | Must be owned by the recipient, with kinds offer and request |
| `status` | text | `proposed` \| `accepted` \| `declined` \| `cancelled` \| `completed` |
| `created_at`, `updated_at` | timestamptz | The client orders by `updated_at`, so please maintain it with a trigger |
| `proposer_confirmed_at`, `recipient_confirmed_at` | timestamptz null | **PROPOSED**: needed for two-party completion |

### `messages`
`id`, `exchange_id`, `sender_id`, `body` (1–2000 chars), `created_at`. Client sets `sender_id = auth.uid()`.

## Writes the client makes

| Action | Call | Who may do it (RLS / trigger should enforce) |
|---|---|---|
| Onboarding / edit profile | `upsert profiles` | Only your own row |
| Post listing | `insert listings` | `owner_id = auth.uid()` |
| Pause / resume listing | `update listings set status` | Owner only |
| Propose | `insert exchanges` with status `proposed` | `proposer_id = auth.uid()`; ownership and kinds as above; the two users differ |
| Accept / decline | `update exchanges set status` | Recipient only, from `proposed` |
| Withdraw | `update … status='cancelled'` | Proposer, from `proposed` |
| Cancel | `update … status='cancelled'` | Either participant, from `accepted` |
| Confirm complete | `update … set <my>_confirmed_at = now()`; if the other side already confirmed, also sets `status='completed'` | Each participant may set only their own column, and only while `accepted`. **Suggest a trigger that sets `completed` when both are non-null**, so the client isn't trusted with that transition. |
| Send message | `insert messages` | `sender_id = auth.uid()`, sender is a participant, exchange is `accepted` |

All `insert`/`update` calls use `.select().single()`, so the policies must also allow the caller to `select` the row they wrote.

## Reads

- `listings where status = 'active'` (discovery and matching), optionally filtered by `category` and `delivery_mode in (X, 'either')`.
- `profiles where id in (…)`: display fields of listing owners and exchange partners.
- `listings where id in (…)`: the four listings of my exchanges, **including paused ones**. Suggested policy: an owner can read their own listings; participants can read listings referenced by their exchanges.
- `exchanges`: no filter. The client relies on RLS to return only rows where I'm a participant.
- `messages where exchange_id = …`.

An unrelated signed-in user opening `/#/exchanges/<id>` gets an empty result from RLS. The UI shows "Exchange not found", which doesn't reveal whether the exchange exists.

## Realtime

The client subscribes to `postgres_changes` on:
- `messages`, `INSERT`, filter `exchange_id=eq.<id>`
- `exchanges`, `*` (no filter; RLS scopes delivery)

Both tables need to be in the `supabase_realtime` publication. RLS `select` policies determine who receives events.

## Not persisted

- Match scores: matches are computed in the browser with `findReciprocalMatches`.
- **Pass** on a suggestion: stored in this browser's `localStorage` only, so the other student is never notified. Declining a *proposal* is persisted (`status = 'declined'`).

## Demo accounts

The sign-in screen has a quick switcher for three synthetic accounts. These must exist in Supabase Auth, with profiles but **no listings**, so the demo can show them being posted:

| Email | Role in demo |
|---|---|
| `aisha@demo.example` | Posts "Python help" / wants "CV feedback" |
| `maya@demo.example` | Posts "CV feedback" / wants "Python help" |
| `sam@demo.example` | Third account: must not see Aisha and Maya's exchange |

No password is committed. If `VITE_DEMO_PASSWORD` is set at build time, the switcher signs in with one click. That value is shipped to the browser, so use it only for these throwaway synthetic accounts. When a demo account has no listings, "My listings" offers to post the scripted listings (`src/lib/demo.ts`).
