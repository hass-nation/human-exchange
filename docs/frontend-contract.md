# Frontend ↔ Supabase contract

The UI targets the four-listing backend in `supabase/migrations/0001–0003`; `docs/FRONTEND_CONTRACT.md` is the backend's answer to this file. All database access lives in `src/lib/data.ts`. Screens never call Supabase directly. There are no RPCs: every write is a plain table write, and RLS plus the `exchanges_before_write` and `messages_before_insert` triggers enforce the rules.

## Environment

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | Anon / publishable key |
| `VITE_DEMO_PASSWORD` | Optional. Enables one-click sign-in for the seeded demo accounts. It ships in the bundle, so use it only for those synthetic accounts. |

Copy `.env.example` to `.env.local`. Never put a service-role key in a `VITE_` variable.

## What the UI calls

| Purpose | Call |
|---|---|
| Board, stats, matching | `discovery_listings` view (active listings plus owner profile fields) |
| My listings | `listings` where `owner_id = me`, `status <> 'archived'` |
| Post / pause / resume | `insert listings`; `update listings set status` |
| Profile | `profiles` select / upsert, including `interests`. The row is created by the backend's sign-up trigger. |
| Propose | `insert exchanges` with `proposer_id = me`, `recipient_id`, all four listing ids (mine as `proposer_*`, theirs as `recipient_*`) and `status = 'proposed'` |
| Accept / decline | `update exchanges set status = 'accepted' / 'declined'` (recipient only) |
| Withdraw / cancel | `update exchanges set status = 'cancelled'` |
| Confirm completion | `update exchanges set proposer_confirmed_at` or `recipient_confirmed_at` (my side only). The trigger stamps `now()` and sets `completed` once both exist. |
| Inbox / detail | `exchanges` (RLS: participants only), plus `profiles` and all four `listings` by id (readable by both participants even if paused) |
| Chat | `messages` select / insert; realtime `INSERT` filtered by `exchange_id` |
| Live updates | One app-wide realtime subscription to `exchanges`. It drives the nav badge, toasts and screen refreshes. |

Database errors are mapped to student-facing text in `friendlyError` (`src/lib/data.ts`): by message first, then by Postgres code (`23505`, `42501`, `22023`), following `docs/FRONTEND_CONTRACT.md` §5. The original message is logged to the console.

Values sent: `availability_slots` is 1–4 of `weekday-morning`, `weekday-afternoon`, `weekday-evening`, `weekend`; tags are lower-cased and de-duplicated (at most 8); `category` is the label as shown (`Programming`, `Careers`, …; free text up to 40 characters); session length is 15, 30, 45, 60 or 90 minutes.

## Skills market

The Market tab (`src/screens/MarketScreen.tsx`) reads only `discovery_listings`, the same view as Discover, and re-reads it every 30 seconds and whenever an exchange changes. Every figure is derived in the browser by `src/lib/market.ts`: per-category wants and offers, wants per offer, new listings per day for 14 days, and the viewer's own listings against the other side. The chart's daily candles come from `src/lib/marketHistory.ts`, replaying each open listing's `created_at`: the demand index is (wants + 1) ÷ (offers + 1), and volume is new listings that day. Because the view only returns open listings, withdrawn or completed listings are missing from history; a listings-history table or a `closed_at` column would make the chart exact. Price alerts live in `localStorage` (`hx:alerts:<user id>`), are checked only in the open tab when the market re-reads, and are never sent to the backend; server-side or email alerts would need a table and a scheduled job. Nothing is written and no score is stored. Listings are not in the realtime publication; adding `public.listings` to `supabase_realtime` would let the market update instantly instead of every 30 seconds.

## Game (XP, community goals)

`supabase/migrations/0004_xp.sql` adds two `security definer` functions, callable by signed-in users only:

- `xp_stats(p_ids uuid[])` → per student: `completed_swaps`, `active_swaps` (accepted), `active_listings`, `taught_categories` (distinct categories of their offer listing in completed swaps), `profile_complete`. Up to 200 ids per call.
- `community_stats()` → `swaps_completed_total`, `swaps_completed_week`, `swaps_accepted_open`.

They return counts only, never partners, listings or messages. The XP formula lives in `src/lib/game.ts` so it can change without a migration. If the functions are missing (`PGRST202`), `getXpStats` and `getCommunityStats` return null: chips are hidden, the Progress page counts from the student's own rows, and the swaps goal is left out. Badges, quests, forecasts and alerts are computed in the browser and stored in `localStorage` only.

## Presentation

- **Match reasons.** The matcher's reasons are shown with "Student A/B" replaced by "you" and the partner's name, and slot ids and meeting modes replaced by labels (`humanizeReason`). The facts themselves are unchanged.
- **Categories** are compared case-insensitively. Discover and the Market list the suggested categories plus any a student typed.
- **Pass** only hides a suggestion in this browser (`localStorage`). Nothing is sent to the other student.

## Demo data

`supabase/seed.sql` gives Aisha and Maya four listings that all share `weekday-evening`, so the matcher pairs them (a test in `src/lib/suggestions.test.ts` reads the seed file and checks this). The seed deliberately has no Aisha → Maya exchange: the demo creates it live, and only one live exchange may exist per set of four listings. Sam's open proposal to Aisha gives her inbox something on first sign-in. Re-run the seed to reset the demo.
