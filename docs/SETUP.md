# Setup

How to run Human Exchange against Supabase, from an empty machine.

Files this covers: `supabase/config.toml`, `supabase/migrations/`,
`supabase/seed.sql`, `.env.example`. Contract: `docs/CONTRACT.md`. Frontend
notes: `docs/FRONTEND_CONTRACT.md`. What the UI reads and writes:
`docs/frontend-contract.md`. Realtime: `docs/REALTIME.md`. Demo accounts:
`docs/DEMO_ACCOUNTS.md`. Privacy check: `tests/rls_check.sql` and
`scripts/verify-rls.sh`.

## 1. Prerequisites

- Node.js 20 or newer and npm.
- Docker Desktop or another Docker engine (needed by the local Supabase stack).
- The Supabase CLI (`npm install -g supabase`, or run it with `npx supabase`).
- A Supabase project (free tier is enough) for the hosted demo, or no project
  if you use the local stack.

```bash
npx supabase --version
npm install
```

## 2. Pick one backend

### Option A — local stack (recommended for development)

```bash
npx supabase start      # pulls images the first time; prints URL and keys
npx supabase db reset   # applies every migration, then runs supabase/seed.sql
```

`db reset` is destructive for the local database only. Use it freely.

Copy the printed API URL and anon key:

```bash
cp .env.example .env.local
```

Local values are stable: `http://127.0.0.1:54321` and the anon key that
`supabase start` prints. Studio: http://127.0.0.1:54323. Postgres: port 54322.

### Option B — hosted project

```bash
npx supabase login                       # opens a browser, once
npx supabase link --project-ref <ref>    # <ref> is in the project URL
npx supabase db push                     # applies supabase/migrations/*
```

A hosted project does not run `supabase/seed.sql` on `db push`. Run it once with
psql and the direct or session-pooler connection string (Dashboard → Connect):

```bash
psql "postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres" \
  -f supabase/seed.sql
```

Port 6543 (transaction pooler) does not support the settings the seed needs.

Then put the project URL and the anon/publishable key from Dashboard → Project
Settings → API into `.env.local`.

> **Never commit keys.** `.env*` files are git-ignored. Never use the
> service-role key in the frontend: it bypasses RLS, which is the only
> authorization boundary here. If a service-role key was ever pasted into a file
> or a chat, rotate it.

## 3. Environment variables

| Name | Where it comes from | Used by |
|---|---|---|
| `VITE_SUPABASE_URL` | `supabase start`, or Dashboard → API → Project URL | frontend |
| `VITE_SUPABASE_ANON_KEY` | `supabase start`, or Dashboard → API → anon/publishable key | frontend |
| `VITE_DEMO_PASSWORD` | optional; only for the three throwaway demo accounts | demo account switcher |

Only `VITE_`-prefixed values reach the browser bundle. Do not put a service-role
key behind that prefix, and do not add other secrets there.

## 4. Auth settings

Local: `supabase/config.toml` enables email sign-up and turns off email
confirmation, so the demo accounts work immediately.

Hosted: Authentication → Providers → Email: enable the provider and turn off
"Confirm email" for the demo. Keep Authentication → URL Configuration → Site URL
pointed at the deployed frontend. The Supabase default minimum password length
(6) matches the UI rule.

Demo accounts are synthetic (see `docs/DEMO_ACCOUNTS.md`). Do not put real
student data in the seed or in the project.

## 5. Confirm the migrations applied

```bash
npx supabase migration list      # every row should appear on both sides
npx supabase db reset            # re-runs migrations and prints each file
```

Then check the objects:

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "\dt public.*"
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "\dv public.*"
```

Expected:

- Tables: `profiles`, `listings`, `exchanges`, `messages`.
- View: `discovery_listings`.
- Functions: the triggers and helpers (`touch_updated_at`, `handle_new_user`,
  `tags_are_valid`, `slots_are_valid`, `is_exchange_participant`,
  `is_listing_in_my_exchange`, `can_propose_exchange`). There are **no**
  `propose_exchange` / `respond_to_exchange` RPCs in v2; the UI writes tables
  directly.
- Every table has row level security on:

```sql
select relname, relrowsecurity from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r';
```

- Only `messages` and `exchanges` are in the realtime publication:

```sql
select schemaname, tablename from pg_publication_tables
where pubname = 'supabase_realtime';
```

## 6. Demo accounts

Local: `supabase db reset` already created them from `supabase/seed.sql`.

Hosted: run the seed with psql as above, then sign in with the accounts listed
in `docs/DEMO_ACCOUNTS.md`. If the auth users could not be created by the seed
(some hosts restrict writes to the `auth` schema), create them once in Dashboard
→ Authentication → Users with the same emails and password, then run the part of
`supabase/seed.sql` that writes profiles, listings, exchanges and messages.

## 7. Run the app

```bash
npm run dev
```

Open the URL Vite prints (default http://localhost:5173). `npm test` runs the
matchmaker tests. `npm run build` produces `dist/`.

## 8. Run the privacy check

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  bash scripts/verify-rls.sh --seed
```

The script runs `tests/rls_check.sql` in one transaction that is always rolled
back. It switches identity with `SET LOCAL ROLE` and `request.jwt.claims`, so the
connection must be the project's `postgres` user. Never point it at the
service-role key: it bypasses RLS and the test would prove nothing. Exit status 0
means every check passed; a failure names the broken rule.

Manual check in the browser:

1. Sign in as Aisha, propose the swap with Maya from Matches, then sign in as
   Maya and accept it. Note the exchange URL.
2. Sign in as Maya. The same exchange, its four listings and its messages are
   visible.
3. Sign in as Sam. Sam sees neither the exchange nor its messages, even with the
   id typed into the URL.
4. Sign out and load the exchange URL. The app shows nothing and the read
   returns zero rows.

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `supabase start` hangs or a port is taken | 54321–54323 already in use | stop the other stack (`npx supabase stop --no-backup`) or change ports in `supabase/config.toml` |
| `db push` says the remote database is ahead | an applied migration was edited | never edit an applied migration; add a new one or reset the local stack |
| Seed fails with `password authentication failed` | wrong connection string or pooler port | use the direct/session connection, not port 6543 |
| Seed fails with `permission denied for schema auth` | host blocks writes to `auth` | create the three users in the dashboard, then run the app-data part of the seed |
| Sign-up works but sign-in says "Email not confirmed" | confirmation is on | turn off "Confirm email" for the demo, or confirm the user in the dashboard |
| Every table read returns `[]` | no session, or RLS hides the rows | check `supabase.auth.getSession()`; an unsigned request is `anon` and matches no policy |
| `new row violates row-level security policy` | wrong `owner_id`/`sender_id`, or a non-participant wrote | send `auth.uid()` as the id; check the caller is a participant |
| `23505` on propose | a live exchange for the quartet already exists | show the existing exchange instead of a second proposal |
| `permission denied for table ...` | grants missing, not RLS | re-run `db reset`; check the grants in `0002_rls.sql` |
| Realtime sends nothing | table missing from the publication, or the exchange is not `accepted` | `select * from pg_publication_tables where pubname = 'supabase_realtime';` |
| Profile missing after sign-up | trigger not applied, or sign-up did not finish | check the `on auth.users` trigger; fall back to an upsert of `profiles` |

## 10. Security checklist before any demo

- [ ] `.env.local` is not tracked: `git check-ignore .env.local` prints the path.
- [ ] No service-role key in any tracked file: search the repo for `service_role`.
- [ ] RLS is on for all four tables.
- [ ] `scripts/verify-rls.sh` passes against the deployed database.
- [ ] Seed data is synthetic: no real names, emails, phone numbers or addresses.
- [ ] No verified-student badge appears anywhere.
