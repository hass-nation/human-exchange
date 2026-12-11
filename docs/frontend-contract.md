# Frontend ↔ Supabase contract

The UI targets the backend on `freebuff/afbe5cbe6f20a1ba4d840a77`: `supabase/migrations/0001–0003` and that branch's `docs/FRONTEND_CONTRACT.md`. All database access lives in `src/lib/data.ts`. Screens never call Supabase directly.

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
| Profile | `profiles` select / upsert. The row is created by the backend's sign-up trigger. |
| Propose | `rpc('propose_exchange', { p_offer_listing_id, p_request_listing_id })` with my offer and their request |
| Accept / decline | `rpc('respond_to_exchange', { p_exchange_id, p_accept })` |
| Withdraw / cancel | `rpc('cancel_exchange', { p_exchange_id })` |
| Confirm completion | `rpc('confirm_exchange_completion', { p_exchange_id })`. The backend sets `completed` once both sides confirm. |
| Inbox / detail | `exchanges` (RLS: participants only), plus `profiles` and `listings` by id |
| Chat | `messages` select / insert; realtime `INSERT` filtered by `exchange_id` |
| Live updates | One app-wide realtime subscription to `exchanges`. It drives the nav badge, toasts and screen refreshes. |

Database errors are mapped to student-facing text in `friendlyError` (`src/lib/data.ts`), following the backend's error map. The original message is logged to the console.

## Skills market

The Market tab (`src/screens/MarketScreen.tsx`) reads only `discovery_listings`, the same view as Discover, and re-reads it every 30 seconds and whenever an exchange changes. Every figure is derived in the browser by `src/lib/market.ts`: per-category wants and offers, wants per offer, new listings per day for 14 days, and the viewer's own listings against the other side. Nothing is written and no score is stored. Listings are not in the realtime publication; adding `public.listings` to `supabase_realtime` would let the market update instantly instead of every 30 seconds.

## How the UI adapts the schema

- **Availability.** The schema stores one value per listing: `weekday_day`, `weekday_evening`, `weekend` or `flexible`. The shared matcher compares slot arrays, so a listing maps to `[availability]`, and `flexible` maps to all three concrete slots.
- **Exchange legs.** The schema stores one leg: the proposer's offer and the recipient's request. The UI proposes the viewer's offer for the partner's request. The return leg, what the recipient teaches back, is re-derived on the exchange page from both students' current active listings, using the same matcher (`returnLeg` in `src/lib/suggestions.ts`). If no current listing pair fits, for example because one was paused, the page asks them to agree it in chat rather than guessing.
- **Match reasons.** The matcher's reasons are shown with "Student A/B" replaced by "you" and the partner's name, and with stored identifiers replaced by labels (`humanizeReason`). The facts themselves are unchanged.
- **Pass** only hides a suggestion in this browser (`localStorage`). Nothing is sent to the other student.

## Open decisions (team)

1. **The matcher and the seed disagree.** `src/domain/matching.ts` requires one availability slot shared by all four listings. In the backend seed, the Python leg is `weekday_evening` and the CV leg is `weekend`, so **Aisha and Maya get no match from the seeded data**. A test in `src/lib/suggestions.test.ts` asserts the current behaviour. Fix either by checking availability per leg in the matcher (each session needs its own shared time), or by moving the seed's CV listings to `weekday_evening`.
2. **The seed already has an accepted Aisha→Maya exchange** on the Python leg, so step 4 of the demo ("Aisha proposes, Maya accepts") can't happen on fresh seed data. The match card shows "Open exchange" instead. For the live demo, reset that exchange or drop it from the seed.
3. **Two-leg vs four-leg exchanges.** The README now describes four listing IDs per exchange; the schema has two. The UI works with two and derives the return leg. Persisting all four would make the return leg exact.
