# Setup

How to get Human Exchange running against Supabase, from an empty machine.

Files this covers: `supabase/config.toml`, `supabase/migrations/`, `supabase/seed.sql`,
`.env.example`. Contract: `docs/CONTRACT.md`. Data access: `docs/FRONTEND_CONTRACT.md`. Realtime:
`docs/REALTIME.md`. Demo accounts: `docs/DEMO_ACCOUNTS.md`. Automated privacy
check: `scripts/verify-rls.sh` and `tests/rls_check.sql`.

## 1. Prerequisites

- Node.js 20 or newer and npm.
- Docker Desktop or another Docker engine (needed by the local Supabase stack).
- The Supabase CLI, installed once with `npm install -g supabase` or run with
  `npx supabase`.
- A Supabase project (free tier is enough) for the hosted demo, or no project at
  all if you use the local stack.

Test the CLI:

```bash
npx supabase --version
```

## 2. Install the app

```bash
npm install
```

## 3. Pick one backend

### Option A — local stack (recommended for development)

```bash
npx supabase start          # pulls images the first time, prints URL and keys
npx supabase db reset       # applies every migration, then runs supabase/seed.sql
```

`db reset` is destructive for the local database only. Use it freely.

Copy the printed `API URL` and `anon key` into `.env`:

```bash
cp .env.example .env
```

Local values are stable: `http://127.0.0.1:54321` and the anon key `supabase start`
prints. Studio is at http://127.0.0.1:54323. Postgres is on port 54322.

### Option B — hosted project

```bash
npx supabase login                       # opens a browser, do this once
npx supabase link --project-ref <ref>    # <ref> is in your project URL
npx supabase db push                     # applies supabase/migrations/*
```

Hosted projects do **not** run `supabase/seed.sql` automatically. Apply the seed
by hand once with psql and the database connection string (Dashboard -> Connect):

```bash
psql "postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres" \
  -f supabase/seed.sql
```

Use the direct or session-pooler connection for this. The transaction pooler on
port 6543 does not support the settings the seed needs.

Then copy your project URL and anon/publishable key from Dashboard -> Project
Settings -> API into `.env`.

> **Never commit keys.** `.env` is gitignored. Never use the service-role key in
> the frontend: it bypasses RLS, which is the only authorization boundary here.
> If a service-role key was ever pasted into a file or a chat, rotate it.

## 4. Environment variables

| Name | Where it comes from | Used by |
|---|---|---|
| `VITE_SUPABASE_URL` | `supabase start` output, or Dashboard -> API -> Project URL | frontend |
| `VITE_SUPABASE_ANON_KEY` | `supabase start` output, or Dashboard -> API -> anon/publishable key | frontend |

Only `VITE_`-prefixed variables reach the browser bundle. Do not add other
secrets with that prefix.

## 5. Auth settings

Local: `supabase/config.toml` already enables email sign-up and turns off email
confirmation, so the demo accounts work immediately.

Hosted: open Authentication -> Providers -> Email and make sure "Enable Email
provider" is on and "Confirm email" is off for the demo. Keep
Authentication -> URL Configuration -> Site URL pointed at the deployed frontend.

Password minimum length 6 is the Supabase default and matches the UI rule.

Demo accounts (`docs/DEMO_ACCOUNTS.md`) are synthetic. Do not put real student
data in the seed.

## 6. Confirm the migrations applied

Local:

```bash
npx supabase migration list          # local + remote column, every row should match
npx supabase db reset                # re-runs migrations, shows each one
```

Then check the objects exist:

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "\dt public.*"
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "\dv public.*"
```

Expected:

- Tables: `profiles`, `listings`, `exchanges`, `messages`.
- View: `discovery_listings`.
- Functions: `propose_exchange`, `respond_to_exchange`, `cancel_exchange`,
  `confirm_exchange_completion`, plus the helper predicates.
- Every table shows `rowsecurity = true`:

```sql
select relname, relrowsecurity from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r';
```

- Only `messages` and `exchanges` are in the realtime publication:

```sql
select schemaname, tablename from pg_publication_tables
where pubname = 'supabase_realtime';
```

## 7. Create the demo accounts

Local: `supabase db reset` already created them from `supabase/seed.sql`.

Hosted: run the seed with psql as shown above, then sign in with the accounts in
`docs/DEMO_ACCOUNTS.md`. If the auth users were not created by the seed, create
them once in Dashboard -> Authentication -> Users with the same emails and
passwords, then insert their profiles and listings with the SQL in
`supabase/seed.sql`.

## 8. Run the app

```bash
npm run dev
```

Open http://localhost:3000.

## 9. Run the privacy check

Automated (do this after any policy or RPC change, against local or hosted):

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  bash scripts/verify-rls.sh --seed
```

The script runs `tests/rls_check.sql` in one transaction that is always rolled
back. It switches identity with `SET LOCAL ROLE` and `request.jwt.claims`, so the
connection must be the project's `postgres` user — never the service-role key,
which bypasses RLS and would make the test meaningless. Exit status 0 means all
checks passed; any failure names the broken rule.

Manual, in the browser:

1. Sign in as Aisha (`docs/DEMO_ACCOUNTS.md`) and open the accepted exchange with
   Maya. Note its id.
2. Sign out, sign in as Maya. The same exchange and its messages are visible.
3. Sign out, sign in as Sam. Sam sees neither the exchange nor its messages, even
   when the id is typed into the URL. Sam's own proposal to Aisha is visible.
4. Try to open the exchange as Aisha in a second browser profile while signed out:
   the app shows nothing and the read returns zero rows.

| Symptom | Cause | Fix |
|---|---|---|
| Script stops with `permission denied to set role` | wrong database user | use `postgres`, not a pooler user without role rights |
| Every check fails with zero rows | RLS enabled but grants missing | re-run `supabase db reset`; check `0002_rls.sql` grants |
| A third account sees rows | a policy uses `using (true)` or forgets the participant check | fix `0002_rls.sql`; never widen a policy to make a screen work |

## 10. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `supabase start` hangs or fails on a port | 54321-54323 already in use | stop the other stack (`npx supabase stop --no-backup`) or change the ports in `supabase/config.toml` |
| `db push` says "remote database is ahead" | local migrations were edited after push | never edit an applied migration; add a new one, or reset the local stack |
| Seed fails with `password authentication failed` | wrong connection string or pooler port | use the session/direct connection, not port 6543 |
| Sign-up succeeds but sign-in says "Email not confirmed" | confirmation turned on | turn off "Confirm email" for the demo, or confirm the user in the dashboard |
| Every table read returns `[]` | no session, or RLS hides the rows | check `supabase.auth.getSession()`; an unsigned request is `anon` and matches no policy |
| `new row violates row-level security policy` | wrong `owner_id`/`sender_id`, or a non-participant wrote | send `auth.uid()` as the id; verify the caller is a participant |
| `duplicate key value violates unique constraint` on propose | a live exchange for that pair exists | show the existing exchange instead of a second proposal |
| Realtime sends nothing | table missing from the publication, or the exchange is not `accepted` | `select * from pg_publication_tables where pubname = 'supabase_realtime';` |
| Profile missing after sign-up | trigger not applied, or sign-up did not complete | check the `on auth.users` trigger; retry with an upsert on `profiles` |
| `permission denied for table ...` | grants missing, not RLS | migrations should grant table privileges to `authenticated`; check `0002_rls.sql` |

## 11. Security checklist before any demo

- [ ] `.env` is not tracked: `git check-ignore .env` prints the path.
- [ ] No service-role key in any tracked file: search the repo for `service_role`.
- [ ] RLS is on for all four tables.
- [ ] `scripts/verify-rls.sh` passes against the deployed database.
- [ ] Seed data is synthetic; no real names, emails, phone numbers or addresses.
- [ ] No verified-student badge appears anywhere.
