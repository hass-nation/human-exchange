# Human Exchange

A Supabase-powered platform for people to exchange practical skills and small acts of help. Someone can offer what they know, ask for help with something they need, agree an exchange, and coordinate it through the app.

> **Product assumption:** “Human Exchange” means a peer-to-peer, no-cash skill exchange. This brief makes that assumption explicit so it can be changed before implementation if needed.

## Goal

Ship a working, demo-ready MVP that proves the core loop:

1. A person creates a profile and posts a skill they can offer or a skill they want help with.
2. They discover a relevant person or listing.
3. They send an exchange request and agree the details.
4. They coordinate in a private conversation and mark the exchange complete.

Keep the first version focused on matching people and completing an exchange. Do not add payments, public contact details, complex reputation systems, or AI matching to the MVP.

## Target users and problem

People often have useful skills but no simple way to find someone nearby or online who can help in return. Human Exchange makes those offers and requests visible, then gives both people a safe way to agree and coordinate.

Example: one person offers help with Python and asks for CV feedback; another offers CV feedback and wants help with Python.

## MVP scope

### Must ship

- **Authentication:** sign up, sign in, sign out, and a basic account profile.
- **Profiles:** display name, short bio, skills/interests, and optional broad location or remote-only preference.
- **Listings:** create, edit, pause, and remove an offer or request. Each listing has a title, description, category, and availability.
- **Discovery:** browse and filter by offer/request, category, and remote/in-person preference.
- **Exchange requests:** send, accept, decline, and cancel requests; show clear status.
- **Private coordination:** a conversation available only to the two exchange participants.
- **Completion:** both sides can mark an accepted exchange complete.
- **Responsive interface:** usable on mobile and desktop, with loading, empty, success, and error states.
- **Demo path:** seed or provide realistic sample listings and a short scripted journey that works during a live demo.

### Explicitly out of scope for the first version

- Payments, escrow, credits, or cash valuation.
- Public phone numbers, email addresses, or exact home locations.
- Group exchanges, live video, calendar integrations, and push notifications.
- AI-generated matches or recommendations.
- A public review system. Add reviews only after the basic exchange flow works and both parties can verify completion.

## Proposed stack and architecture

- **Frontend:** React + TypeScript + Vite.
- **Backend:** Supabase Auth, Postgres, and Row Level Security (RLS).
- **Data access:** Supabase client from the frontend; keep authorization in RLS policies, not only in UI checks.
- **Deployment:** choose the simplest available static host for the frontend; keep Supabase URL and anon key in environment variables.
- **Repository:** keep the first implementation small and documented. Do not commit secrets, service-role keys, or real user data.

### Initial data model

| Table | Purpose | Key fields |
|---|---|---|
| `profiles` | Public, user-controlled profile | `id` (matches auth user), `display_name`, `bio`, `location_label` (optional/coarse), `remote_only` |
| `listings` | Skill offers and requests | `id`, `owner_id`, `kind` (`offer`/`request`), `title`, `description`, `category`, `availability`, `status` |
| `exchange_requests` | A proposed exchange between two users | `id`, `listing_id`, `requester_id`, `owner_id`, `message`, `status`, timestamps |
| `messages` | Private coordination for an exchange | `id`, `exchange_request_id`, `sender_id`, `body`, `created_at` |

Add fields only when a working flow needs them. Keep status values constrained and transitions explicit.

### Minimum access rules

- A user can read and update their own profile; other signed-in users can see only the profile fields intended for discovery.
- Signed-in users can read active listings; only the listing owner can create, edit, pause, or delete their listing.
- Only the requester and listing owner can view or update their exchange request.
- Only those same two participants can read or send messages for that exchange; the sender ID must match the authenticated user.
- Validate required fields and message length. Never put the Supabase service-role key in the frontend.
- Treat location as optional and broad. Do not collect exact addresses in the profile.

## Work allocation

Each collaborator should use a separate branch and avoid editing the other workstream’s files. Open a PR with a short summary, screenshots or schema notes, and any remaining blockers. Do not commit secrets.

### Claude — frontend experience

**Own:** frontend app shell and user-facing flows.

- Build the responsive React + TypeScript + Vite shell and navigation.
- Implement the sign-in/sign-up screens and profile form against the agreed Supabase interface.
- Implement listing creation, discovery/filtering, listing details, exchange request states, and the conversation UI.
- Include realistic loading, empty, validation, error, and success states.
- Use mock data or a thin service interface until Freebuff’s schema and API contract are ready; do not invent database fields independently.
- Add a concise local run section or handoff notes with required environment variable names (never values).

**Deliver:** a frontend PR with a clear list of screens, run instructions, and the exact API/data contract it expects.

### Freebuff — Supabase foundation

**Own:** database, authentication setup guidance, and authorization rules.

- Propose and implement the initial Postgres schema for profiles, listings, exchange requests, and messages.
- Add SQL migrations or a reproducible schema file; include indexes and constraints for core queries and status transitions.
- Write and review RLS policies for profile visibility, listing ownership, exchange participants, and private messages.
- Document required Supabase Auth settings and environment variable names. Do not expose or commit secrets.
- Provide a small, safe demo seed if practical; use synthetic data only.
- Include a concise policy matrix showing who can select, insert, update, and delete each table.

**Deliver:** a backend PR with migrations, RLS policy notes, setup instructions, and the frontend-facing data contract.

### Codex — integration and delivery

**Own:** product coordination, integration, and release readiness.

- Keep this README’s scope and API contract aligned across the two PRs.
- Review both PRs for scope, consistency, accessibility, secrets handling, and RLS coverage.
- Integrate the frontend and Supabase work once both contracts are clear.
- Connect and verify the core demo journey, configure deployment without committing credentials, and document setup.
- Track unresolved decisions and blockers in GitHub issues rather than letting them silently expand scope.

## Milestones

1. **Plan and contract:** agree the listing/request terminology, status values, and frontend-to-Supabase contract.
2. **Foundation:** repository scaffold, Auth flow, profile model, migrations, and RLS.
3. **Marketplace:** listing create/edit/pause, browse, search/filter, and profile preview.
4. **Exchange loop:** request, accept/decline, private conversation, and completion.
5. **Demo polish:** responsive checks, realistic synthetic data, error/empty states, deployment, and a short demo script.

Work in parallel on the frontend shell and database foundation after the contract is agreed. Do not integrate against guessed schema.

## Definition of done

- A new user can sign up, create a profile, publish a listing, and find another user’s active listing.
- A user can request an exchange; the listing owner can accept or decline it.
- The two participants can exchange private messages; unrelated users cannot read them.
- Both participants can see and mark the exchange complete.
- RLS enforces the access rules even if someone bypasses the frontend.
- The core journey works on mobile and desktop with clear empty, loading, and failure states.
- Setup and deployment instructions use placeholders for secrets and never expose real credentials.
- The demo can be completed using synthetic accounts and data.

## Decisions to resolve early

- Should an exchange pair an offer with a request, or can users agree any reciprocal arrangement?
- Is location-based in-person discovery needed for the demo, or should v1 be remote-first?
- Which static host is available for the frontend?
- Should completion require both people to confirm before the status changes to completed?

Until decided, keep listings independent, make location optional, support remote exchanges, and require both participants to confirm completion.
