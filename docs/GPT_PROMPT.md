# Prompt for GPT — build the Human Exchange Supabase backend

Paste the block below into GPT (Codex, GPT-5 agent, or any coding agent that can
run tools). It is self-contained: it assumes the repo has `README.md`,
`docs/frontend-contract.md` and the React app in `src/`, and it tells the model
to use parallel sub-agents.

This targets **contract v2**: four listings per exchange, `availability_slots`
arrays, and direct table writes from the browser (no exchange RPCs). The live
contract is `docs/CONTRACT.md`.

---

```text
You are a senior backend engineer on Human Exchange, a student skill-swap app.
Read README.md, docs/frontend-contract.md and src/lib/data.ts in full before you
start. You own the Supabase workstream: schema, Row Level Security, realtime,
synthetic seed data, and a reproducible privacy check. The React frontend
already exists and writes tables directly. Do not change the frontend, do not
rename fields it already uses, and do not add RPCs it does not call.

GOAL
Deliver a backend the existing UI runs on with no code changes: sign in → post
one offer and one request each → see an explainable reciprocal match → propose →
accept → chat in realtime → both confirm completion. A third account must never
read another pair's exchange, its messages, or the paused listings inside it.

WORK METHOD
1. Lock the contract in docs/CONTRACT.md yourself: exact tables, columns,
   allowed values, triggers, policies. Every later step builds against it.
2. Split the work across up to six parallel sub-agents with strictly disjoint
   files (schema, RLS + matrix, realtime, seed + demo doc, verification,
   frontend notes + setup). Tell each one what it must not touch.
3. Read every report. Reconcile conflicts yourself.
4. Check the result against a real Postgres before you report done.

DELIVERABLES
- supabase/migrations/0001_schema.sql
- supabase/migrations/0002_rls.sql and docs/POLICY_MATRIX.md
- supabase/migrations/0003_realtime.sql and docs/REALTIME.md
- supabase/seed.sql and docs/DEMO_ACCOUNTS.md
- tests/rls_check.sql, scripts/verify-rls.sh and docs/VERIFY.md
- docs/FRONTEND_CONTRACT.md (the backend's answer to docs/frontend-contract.md)
- docs/SETUP.md, supabase/config.toml, .env.example, .gitignore (ignore .env*)

CONTRACT TO LOCK
profiles: id uuid PK = auth.users(id) on delete cascade; display_name 1..40;
bio <= 280 default ''; campus_label <= 80 null; remote_preference in
(remote, in_person, either) default either; interests text[] max 8 (1..32 chars
each) default {}; created_at, updated_at. A trigger on auth.users creates the
row (display name from the email local part, fallback 'Student').

listings: id uuid PK; owner_id -> profiles on delete cascade; kind in
(offer, request); title 3..60; category text 1..40 (FREE TEXT: the UI suggests
Programming, Careers, Languages, Maths, Writing, Design, Music, Study skills,
but do not restrict it to a list); tags text[] max 8, lower-case, 1..32 each;
availability_slots text[] 1..4 values from (weekday-morning, weekday-afternoon,
weekday-evening, weekend); session_minutes in (15, 30, 45, 60, 90);
delivery_mode in (remote, in_person, either); status in (active, paused,
archived) default active; created_at, updated_at. A CHECK cannot call unnest, so
validate tags, slots and interests with immutable helper functions used by the
CHECKs. Add indexes on (owner_id, kind), (status, category), and GIN on tags and
availability_slots.

exchanges: id uuid PK; proposer_id and recipient_id -> profiles; four FK
columns proposer_offer_listing_id, proposer_request_listing_id,
recipient_offer_listing_id, recipient_request_listing_id -> listings on delete
restrict; status in (proposed, accepted, declined, cancelled, completed) default
proposed; proposer_confirmed_at timestamptz null; recipient_confirmed_at
timestamptz null; created_at, updated_at. Partial unique index on the four
listing ids where status in (proposed, accepted).

messages: id uuid PK; exchange_id -> exchanges on delete cascade; sender_id ->
profiles; body trimmed 1..2000; created_at. Append-only.

Rules the database enforces itself (triggers, not just the UI):
- proposer_id <> recipient_id and the four listing ids are distinct.
- The proposer owns the two proposer_* listings: one kind offer, one kind
  request. The recipient owns the two recipient_* listings, same kinds.
- All four listings must be active at insert.
- A signed-in client insert must be proposed with both confirmations null. A
  trusted server path (no JWT, so auth.uid() is null — seed or service role)
  may insert other statuses. Document this bypass.
- proposed -> accepted | declined by the recipient; proposed -> cancelled by the
  proposer (withdraw); accepted -> cancelled by either; accepted -> completed
  only when both confirmation timestamps are non-null. Terminal states freeze.
- Each participant may move only their own confirmation column, null -> value,
  only while accepted. The trigger overwrites the value with now(). When both
  are set the trigger sets status completed and updated_at. No client may set
  the other side's column or jump to completed early.
- Participant and listing columns are immutable after insert.
- Messages are insertable only into an accepted exchange, by a participant, as
  themselves. After completion the history stays readable and writes stop.
- Raise clear errors: 42501 not yours/not allowed, 22023 bad state or bad
  quartet, P0002 missing, 28000 no session. Let the unique index give 23505 for
  a duplicate live quartet.

Writes are direct table writes; there are NO RPCs. The UI inserts/updates
profiles, listings, exchanges and messages with the anon key and `.select()`, so
the policies must let the caller read the row it just wrote.

RLS (implement exactly, then prove it)
- anon: no access to any table or the view.
- profiles: authenticated read all; insert/update only id = auth.uid(); no delete.
- listings: read when status = 'active' OR owner_id = auth.uid() OR the listing
  is referenced by an exchange the caller takes part in (paused listings in a
  swap stay visible to both participants). Insert/update/delete only your own.
  Use a security definer helper is_listing_in_my_exchange(uuid) so the policy
  does not recurse.
- exchanges: read/update only participants; insert only as proposer with a valid
  quartet; no delete. Use a security definer helper can_propose_exchange(four
  listing ids, recipient) as the second gate for direct inserts.
- messages: read only for participants; insert only sender_id = auth.uid(), by a
  participant, into an accepted exchange; no update/delete.
- Helpers are security definer, stable, search_path = '', execute revoked from
  anon and granted to authenticated.
- Policies are useless without grants: revoke all on the four tables and the view
  from anon; grant authenticated select/insert/update on profiles and exchanges,
  select/insert/update/delete on listings, select/insert on messages, and select
  on public.discovery_listings.
- Never put the service-role key in the frontend. Every test assertion must run
  after `set local role authenticated` (or anon) with a request.jwt.claims
  document, or the table owner bypasses RLS and the test proves nothing.

DISCOVERY VIEW
public.discovery_listings (security_invoker = true): id, owner_id,
owner_display_name, owner_bio, owner_campus_label, owner_remote_preference,
kind, title, category, tags, availability_slots, session_minutes,
delivery_mode, created_at. Active listings and public profile fields only. No
email, no phone, no exact location, no "verified student" column: verification
does not exist in v1.

REALTIME
Add messages and exchanges to the supabase_realtime publication in a re-runnable
way (a DO block over pg_publication_tables; `alter publication ... add table`
errors on a second run, and the publication may not exist on a bare Postgres).
Set replica identity full on exchanges so UPDATE payloads carry the status.
Postgres Changes applies the caller's SELECT policy, so a third account receives
nothing. Show the supabase-js v2 subscription code for messages (filter
exchange_id=eq.<id>) and for exchanges (event '*'), with removeChannel cleanup
and a refetch after reconnect.

SEED AND DEMO
Three synthetic accounts with fixed UUIDs and password DemoPass123!:
aisha@demo.example (offers Python, wants CV feedback), maya@demo.example (offers
CV feedback, wants Python help), sam@demo.example (third account for the privacy
check). Create them the way GoTrue expects: pgcrypto crypt + gen_salt('bf') for
encrypted_password; auth.users needs instance_id, id, aud, role, email,
email_confirmed_at, the empty token columns and jsonb raw_*_meta_data; add one
auth.identities row per user (provider 'email'). If a host blocks writes to auth,
document the fallback: create the users in the dashboard with the same UUIDs,
then seed only the app tables. Seed profiles with interests, and 8–10 listings
with availability_slots. Keep titles short so the reason reads like the README
example: "You can teach Python; Maya wants Python help and can offer CV
feedback." Seed one accepted exchange between Aisha and Maya (four listing ids,
no confirmation timestamps), four messages, one proposed exchange Sam is part of,
and one paused listing. Make the seed re-runnable with a fixed result (delete
demo rows by fixed UUID in dependency order, then insert). Synthetic data only;
say so in the docs.

VERIFY FOR REAL
- tests/rls_check.sql: psql, one transaction, rolled back, set local role
  authenticated/anon plus request.jwt.claims per identity. Assert at least: a
  third account cannot read the accepted exchange, its messages, or the paused
  listing inside it; both participants can read all of that; a third account
  cannot message it; nobody can update another profile, listing or exchange;
  anon reads nothing; discovery hides paused listings; a third account cannot
  accept/cancel another pair's swap; an invalid quartet and a self-exchange are
  rejected; a participant cannot set the other side's confirmation or complete
  early, and both confirmations complete it; a duplicate live quartet gets
  23505; a new auth user gets a profile row. Print PASS [n] / raise FAIL [n]
  with ON_ERROR_STOP.
- scripts/verify-rls.sh: bash, set -euo pipefail, DATABASE_URL required, optional
  --seed, PASS/FAIL summary, nonzero exit, no secrets in output.
- Run the stack against a real Postgres before you report done. If the machine
  has none, download a local binary (for example the pgserver wheel) or use
  Docker, add Supabase stubs (auth.users, auth.identities, auth.uid(), roles
  anon/authenticated/service_role), apply all migrations in order, run the seed
  twice to prove idempotency, run tests/rls_check.sql, and run the full loop by
  direct writes as the UI does (insert exchange -> recipient accepts -> both
  confirm -> completed). Then break one policy on purpose, confirm the check
  fails with exit 1, restore it, and rerun. Report the exact commands and
  results.

STYLE AND SAFETY
- Plain SQL with section comments. Named constraints. No secrets, no real
  personal data, no service-role key in the repo. .gitignore ignores .env*.
- No frontend changes, no deployment, no commit unless asked.
- Do not present unverified claims. If you could not execute something, say so.

FINAL REPORT
1. What you built, one line per file.
2. The contract you locked, and any deviation with its reason.
3. Commands run and their pass/fail output.
4. What you could not check and the next command the user must run.
5. Remaining risks, short.
```
