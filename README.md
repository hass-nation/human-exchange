# Human Exchange

**A trusted student network where skills are traded, not bought.** Post one thing you can teach and one thing you want to learn; Human Exchange finds a compatible peer, proposes a fair swap, and gives both students a private place to arrange it.

## The product bet

Students already help each other informally, but finding a good reciprocal match is awkward: listings are scattered across group chats, and one-sided tutoring can feel like asking for a favour. Human Exchange turns that into a clear, two-way exchange.

**Example:** A student offers Python help and wants CV feedback. Another offers CV feedback and wants Python help. Human Exchange surfaces the reciprocal match, explains why it fits, and lets them agree a short session.

**Initial wedge:** one student community or campus, then expand only after the exchange loop works. Student status must be genuinely verified before it is described as verified; do not treat a self-entered university name as proof.

**Working assumption:** this is a no-cash, peer-to-peer skill exchange. If the event brief defines Human Exchange differently, update this before building.

## Why this version can stand out

The product is not just a directory of offers. Its core interaction is a **reciprocal match**: pair one student's offer with another student's request, check that the arrangement is practical, then show the reason for the match.

The first matchmaker should be deterministic and explainable, not an unneeded AI call:

1. Require complementary listings: one active offer and one active request in a related category.
2. Exclude self-matches and unavailable listings.
3. Rank eligible pairs using category/tag overlap, compatible availability, and remote/in-person preference.
4. Show a plain-language reason, such as “You can teach Python; Maya wants Python help and can offer CV feedback.”
5. Let both people accept or pass. Never create a match or message on someone's behalf.

This creates a visible technical feature, keeps recommendations understandable, and gives the demo a clear “aha” moment.

## The live demo story

Use synthetic accounts and data only. Do not claim real adoption or verified users unless it has actually been achieved.

1. **Aisha** signs in, posts “I can help with Python” and “I want CV feedback.”
2. **Maya** signs in, posts “I can help with CVs” and “I want Python help.”
3. The match screen proposes their reciprocal swap and explains the fit.
4. Aisha sends a proposal; Maya accepts.
5. They exchange messages live in the private conversation.
6. Both confirm the session is complete; the exchange status updates.

The judge should be able to see the full loop without a verbal explanation: two profiles → reciprocal match → accepted exchange → real-time coordination → completed outcome.

## MVP scope

### Must build

- Sign up, sign in, and sign out.
- Student profile with display name, short bio, interests, and optional broad campus/remote preference.
- One or more **offers** and **requests** per profile, each with category, tags, availability, and session length.
- Discovery by category and delivery mode.
- Explainable reciprocal match suggestions with an accept/pass action.
- Exchange proposal states: proposed, accepted, declined, cancelled, completed.
- Private, real-time chat for the two participants in an accepted exchange.
- Two-party completion confirmation.
- Responsive interface with useful loading, empty, validation, and error states.
- Seeded synthetic demo data plus two prepared demo accounts.

### Leave out of v1

- Payments, credits, escrow, or cash valuation.
- AI matching, embeddings, or a chatbot.
- Public phone numbers, email addresses, or exact locations.
- Group exchanges, video, calendar integration, push notifications, or public reviews.
- A complex trust score. Use clear status and verified identity only where actually supported.

## Technical plan

- **Frontend:** React + TypeScript + Vite.
- **Supabase:** Auth, Postgres, Row Level Security (RLS), and Realtime for accepted-exchange chat.
- **Matching:** a small typed function over active offers and requests; display the match reasons in the UI.
- **Security:** enable RLS on every exposed table. Frontend checks improve UX but are never the authorization boundary.
- **Secrets:** use environment variables for the project URL and anon/publishable key; never commit a service-role key, passwords, or real user data.
- **Deployment:** choose one static host and keep the deployed demo connected to the intended Supabase project.

### Data model

| Table | Purpose | Core fields |
|---|---|---|
| `profiles` | Discoverable student profile | `id` (auth user), `display_name`, `bio`, optional `campus_label`, `remote_preference`, optional verified-status fields only if verification exists |
| `listings` | Skills a student offers or wants | `id`, `owner_id`, `kind` (`offer`/`request`), `title`, `category`, `tags`, `availability_slots`, `session_minutes`, `delivery_mode`, `status` |
| `exchanges` | Proposal pairing both sides of a reciprocal swap | `id`, `proposer_id`, `recipient_id`, `proposer_offer_listing_id`, `proposer_request_listing_id`, `recipient_offer_listing_id`, `recipient_request_listing_id`, `status`, timestamps |
| `messages` | Private exchange coordination | `id`, `exchange_id`, `sender_id`, `body`, `created_at` |

Compute match eligibility and explanation from the listings; do not persist a score unless a real product need emerges. Each exchange references four listings: an offer and request from each participant. Constrain status values and validate that every listing belongs to the correct participant, has the expected kind, and joins two different users.

## Shared matching contract

The first implementation lives in `src/domain/matching.ts` and exports `findReciprocalMatches(listings)`. It is pure TypeScript and does not depend on React or Supabase, so the UI and backend can integrate against one explicit contract.

- A reciprocal suggestion contains four active listings: student A’s offer and request, plus student B’s offer and request. Student A/B are stable identifiers for the suggestion, not the exchange initiator; when either student sends a proposal, the authenticated sender becomes the proposer.
- Each offer must match the other student's request by a non-empty normalized category or at least one shared tag. Empty categories never count as a match.
- The same two students must share at least one normalized `availability_slot` across all four listings and at least one compatible `delivery_mode` (`remote`, `in_person`, or `either`). The matcher does not infer student verification; enforce that separately.
- Suggestions rank by shared tags, exact category matches, common availability slots, then compatible delivery modes. Ties break on listing IDs so ordering is stable.
- Each suggestion returns both participants' four listings, rank signals, and plain-language reasons derived from the actual matching fields. It uses category names or the actual shared tags, plus the shared availability slots and compatible delivery modes.
- Persist the four listing IDs on `exchanges` when a proposer sends the suggestion. Do not persist or present a numerical “match score.”

Use camelCase in TypeScript and map to the snake_case database columns in the data-access layer. Store availability as an array in `availability_slots` and expose it as `availabilitySlots`; values should use shared identifiers such as `weekday-evening`, not free-form prose. When either student proposes a suggestion, map the signed-in student to proposer fields and the other student to recipient fields. The UI should render returned `reasons` instead of inventing its own explanation.

### Access and privacy rules

- A user can update only their own profile and listings.
- Discovery reads only active listings and profile fields intended to be public to signed-in users.
- Only the two participants can read or change an exchange.
- Only the two participants can read/send messages for that exchange; the sender must be the authenticated user.
- RLS must enforce these rules even if a caller bypasses the UI.
- Location is optional and broad. Do not collect exact addresses.
- Document precisely what “verified student” means before showing that badge.

## Current build status and immediate handoffs

**Implemented:** the frontend runs on the four-listing Supabase backend (`supabase/migrations`). It covers sign-in with demo-account quick sign-in, profile with interests, posting and pausing listings with multiple availability slots, a getting-started checklist, discovery, reciprocal matches with readable reasons, propose/pass, accept/decline/withdraw/cancel, private realtime chat and two-party completion. Live toasts and a nav badge show each step arriving in the other student's window. The demo seed matches Aisha and Maya and leaves their swap for the demo to create. Checked against a local PostgreSQL 16 (migrations, seed, `tests/rls_check.sql`, and the frontend's exact writes) and in the browser against a stand-in for the API; not yet against a hosted Supabase project. `docs/frontend-contract.md` lists what the UI reads and writes.

**Skills market:** a Market tab shows the board like a stock exchange, without money. Each skill category is a ticker; open requests are its "wants" and offers its "asks". At its centre is a chart terminal inspired by trading platforms: each skill has a **demand index** ((open wants + 1) ÷ (open offers + 1); above 1.00 means more students want it than can teach it) drawn as daily candles or a line, with a 7-day average, a volume pane of new wants and offers, a crosshair with an open/high/low/close legend, 7D–All ranges, a data table, symbol search, an all-skills index (HXI) and a watchlist sidebar with mini-charts. Chart extras: indicator bands (7-day average ± 2 standard deviations), a compare overlay that rescales another skill onto the same axis, key stats (range, days teachers were needed, new listings, busiest day, streak) and price alerts ("tell me when CODE reaches 2.00"), which are kept in the browser and checked whenever the market refreshes. A Top movers tab lists the skills with the biggest rises and falls and the most new listings, with a rising/falling count. History is rebuilt from when today's open listings were posted, so withdrawn listings don't appear in it. Below the chart, tabs hold a screener, a heatmap, the order book and the latest listings. There is also a scrolling ticker, headline numbers, a sortable skill board (wants, offers, depth bar, wants-per-offer, 14-day activity sparkline, a Teachers needed / Learners needed signal), a watchlist, an order book per skill, a feed of the latest listings, and, for signed-in students, "Your positions" and "Where you're needed". It only reads `discovery_listings`, so it needs no backend change. Signed-out visitors, and deployments with no Supabase project connected, see the same market filled with clearly labelled fictional students (`src/lib/sampleMarket.ts`). The numbers are computed in `src/lib/market.ts` and covered by `src/lib/market.test.ts`; the chart history is in `src/lib/marketHistory.ts`, and bands, compare, key stats, movers and alerts in `src/lib/marketStats.ts` (each with tests).

**Game layer:** students earn **XP and levels** (Newcomer → Legend) from activity the server can count: 100 per completed swap, 50 per new skill area taught, 25 per swap in progress, 10 per open listing (up to 6) and 20 for a complete profile. XP is public: a level chip shows next to names on Discover, Matches, the swap page and the top bar. It can't be spent or traded, so it is a record, not the credits ruled out below. Counts come from `supabase/migrations/0004_xp.sql` (`xp_stats`, `community_stats`), which return totals only; without that migration the Progress page falls back to the student's own numbers and the chips are hidden. A **Progress** page shows the level, an XP breakdown, quests that follow the demo flow, and 12 private badges. The Market adds **community goals** (e.g. "Balance CODE: 2 / 8 teachers", listings and swaps this week) and a **forecast game**: call whether a skill's demand went higher or lower over the next 7 days using real history, with a practice mode on the sample market when there isn't enough history yet. Forecasts and badges stay in the browser and never earn XP. Logic in `src/lib/game.ts`, tested in `src/lib/game.test.ts`.

**Signed-out home:** a guided five-step tour (Discover → Match → Agree → Chat → Done) with fictional students. Proposing to someone who isn't a two-way fit explains why; Maya accepts, chats back and confirms, and the tour ends with the XP and badge a first swap earns. Nothing is saved. With no Supabase project connected (the current live site) the home page is this tour and the Market shows the sample market; sign-in links point back to the tour.

**Checks:** every pull request runs lint, unit tests, the type check and build, then `e2e/smoke.mjs`: a Playwright walk through the tour and every Market tab on desktop and phone, failing on console errors, sideways scrolling, or serious axe accessibility issues (WCAG 2.1 AA). Run it locally with `npm run build`, `npx vite preview --port 4180` and `npm run e2e`.

## Local setup (frontend)

```bash
npm install
cp .env.example .env.local   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm test
npm run dev
```

### Claude — continue the frontend

- Keep building on `claude/youthful-brahmagupta-vnvrxo`; first review the current dashboard before replacing screens.
- Add sign-up/sign-in and profile onboarding, and connect listings through `src/lib/data.ts` (done).
- Add proposal/accept/pass and exchange/chat screens once the Supabase adapter is available.
- Preserve the reciprocal “why this fits” explanation, demo account switcher, and mobile layout.
- Report any fields the UI needs that are missing from the README before changing the shared contract (see the PROPOSED items in `docs/frontend-contract.md`).

### Freebuff — implement the backend contract

- Create Supabase migrations for the four tables in the data model and match `docs/frontend-contract.md`; call out any mismatch before changing field names.
- Implement RLS and an allow/deny matrix for profile, listing, exchange, and message operations.
- Seed only fictional demo users/listings; make the Aisha/Maya Python↔CV example produce a two-way match.
- Configure private realtime messages for accepted exchanges and document the environment variables and local setup.
- Submit schema/migration and policy notes on a separate branch; never include service-role keys or real user data.

### Codex — integrate and harden

- Review both workstreams against the README contract, resolve schema/API mismatches, and wire the Supabase adapter.
- Check the complete two-account proposal → accept → chat → completion demo and record any remaining blockers.
- Keep the repo’s claims aligned with what is actually implemented; no student verification or adoption claims without evidence.

## Work allocation

Claude and Freebuff should work on separate branches and own separate files. First agree the schema/API contract in this README or a short issue; do not build against guessed field names. Open a PR with setup notes, screenshots or SQL policy notes, and blockers. Never commit secrets.

### Claude — product UI and match experience

**Own:** frontend screens, responsive presentation, and the visible reciprocal-match experience.

- Build the React + TypeScript + Vite app shell and navigation.
- Implement sign-in/sign-up, onboarding, student profile, and offer/request creation.
- Build discovery cards and the reciprocal-match screen, including the plain-language “why this fits” explanation.
- Implement propose, accept/pass, exchange status, and the private chat interface against the agreed contract.
- Add loading, empty, validation, error, and success states; make the scripted demo easy to follow.
- Use mock data/service functions until Freebuff's contract is ready; do not invent database fields or claim verification that is not implemented.

**Deliver:** frontend PR, exact data contract expected, local setup instructions, and screenshots of the demo flow.

### Freebuff — Supabase schema, RLS, and realtime

**Own:** database foundation and data access controls.

- Implement migrations for profiles, listings, exchanges, and messages using the agreed schema.
- Add constraints/indexes for complementary listing types, distinct participants, status transitions, discovery filters, and each exchange listing’s owner/kind.
- Write RLS policies and a clear allow/deny matrix for each table and operation.
- Configure the accepted-exchange chat for realtime delivery; ensure only participants can receive or send messages.
- Document Auth setup, environment variable names, and safe synthetic seed data. Do not expose or commit secrets.
- Include a reproducible way to check that an unrelated signed-in account cannot read another exchange or its messages.

**Deliver:** backend PR with migrations, policy matrix, realtime setup, frontend contract, and setup instructions.

### Codex — product integration and demo

**Own:** keeping both workstreams aligned and making the end-to-end demo reliable.

- Maintain the product scope and settle schema/API questions before integration.
- Review Claude's and Freebuff's PRs for consistency, privacy, RLS, accessibility, and demo clarity.
- Integrate the deterministic match function and ensure its explanation matches the actual inputs.
- Connect the two-account flow, configure deployment safely, and verify the demo from sign-in through completion.
- Track real blockers and decisions; do not invent traction, student verification, or successful exchanges.

## Build sequence

1. **Lock the contract:** settle the fields, status transitions, demo accounts, and how student status is represented. Decide what counts as a compatible swap.
2. **Parallel foundation:** Claude builds app shell and screens with mock data; Freebuff builds schema, RLS, and realtime policy. Keep their branches separate.
3. **Reciprocal matching:** connect offer/request listings; implement the eligibility and ranking rules; show a reason for each proposed match.
4. **Exchange loop:** proposal, accept/pass, private realtime messages, and two-party completion.
5. **Demo hardening:** seed synthetic data, deploy, rehearse the six-step demo, and fix the most visible failures.

## Demo acceptance checklist

- Two accounts can sign in and create complementary listings.
- The matchmaker proposes the correct reciprocal pair and explains why.
- A proposal can be accepted; status is visible to both participants.
- A new message appears live for the other participant.
- A third account cannot read the exchange or its messages, enforced by RLS.
- Both participants can confirm completion.
- The full flow works on mobile and desktop with no secrets or real personal data in the repository.

## What to measure after the build

Do not present targets as achieved results. For a pilot, track:

- Percentage of new profiles that publish both an offer and a request.
- Reciprocal suggestions that become accepted exchanges.
- Exchanges completed by both participants.
- Time from joining to receiving a relevant suggestion.

The first product signal is **completed reciprocal exchanges**, not sign-ups or listing count alone.

## Open decisions

- Which single student community will be the first pilot?
- What proof, if any, can the event setup support for student verification?
- Which delivery modes are included in the demo?
- What minimum overlap qualifies two listings as a compatible swap?
- Does completion require confirmation from both participants? Default: yes.

## Definition of done

The MVP is ready when two synthetic student accounts can create complementary offers/requests, receive an explainable reciprocal suggestion, agree a swap, coordinate through private realtime chat, and confirm completion—with RLS preventing a third account from viewing private exchange data.
