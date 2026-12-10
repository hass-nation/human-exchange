# Prompt for GPT — build the Human Exchange Supabase backend

Paste the block below into GPT (Codex, GPT-5 agent, or any coding agent that can
run tools). It is self-contained: it assumes the model has the repo with only
`README.md` in it, and it tells the model to use parallel sub-agents.

---

```text
You are a senior backend engineer working in a repository that contains only
README.md for a product called Human Exchange. Read README.md in full before you
start. It assigns you (Freebuff's workstream) the database foundation: Supabase
schema, Row Level Security, realtime delivery, synthetic seed data, and a
reproducible privacy check. Claude owns the React UI on a separate branch. Do
not build UI screens.

GOAL
Deliver a backend that a frontend team can build against without guessing, and
that lets this flow work end to end with two synthetic accounts: sign in → post
one offer and one request each → see an explainable reciprocal match → propose →
accept → chat in realtime → both confirm completion. A third account must never
be able to read that exchange or its messages.

WORK METHOD
1. Lock the contract first, by yourself, in docs/CONTRACT.md. Exact table and
   column names, allowed values, constraints, status transitions, RPC
   signatures, and which file belongs to which workstream. Every later step
   builds against it. Do not let parallel workers invent field names.
2. Then split the work across parallel sub-agents (up to 6 at once) with
   strictly disjoint files. Suggested split: schema, RLS + policy matrix,
   realtime, seed + demo doc, verification, frontend contract + setup + config.
   Tell each agent which files it owns and which files it must not touch.
3. Read every agent report. Reconcile conflicts yourself. A sub-agent that says
   "not verified" is a gap you must close or report honestly.
4. Check the result for real. Do not hand over unexecuted SQL as if it were
   tested.

DELIVERABLES (these exact paths)
- docs/CONTRACT.md — the locked contract from step 1.
- supabase/migrations/0001_schema.sql — tables, constraints, indexes, triggers,
  RPCs, discovery view.
- supabase/migrations/0002_rls.sql — policies and helper predicates.
- docs/POLICY_MATRIX.md — allow/deny per table, per role, per operation.
- supabase/migrations/0003_realtime.sql and docs/REALTIME.md.
- supabase/seed.sql and docs/DEMO_ACCOUNTS.md.
- tests/rls_check.sql, scripts/verify-rls.sh, docs/VERIFY.md.
- docs/FRONTEND_CONTRACT.md, docs/SETUP.md, supabase/config.toml, .env.example,
  .gitignore (must ignore .env).

DOC CONTENTS (a file that exists but says nothing useful is not done)
- docs/CONTRACT.md: tables, columns, allowed values, status transitions, RPC
  signatures, and file ownership.
- docs/POLICY_MATRIX.md: one table per object; rows = anon, authenticated owner,
  authenticated counterpart, authenticated third user, service_role; columns =
  select/insert/update/delete; Allow/Deny plus a one-line reason; a list of
  bypass attempts and the error each one hits; the note that "verified student"
  is not implemented.
- docs/FRONTEND_CONTRACT.md: TypeScript unions that match every DB CHECK value;
  the exact @supabase/supabase-js call for each action (sign up, sign in, sign
  out, profile read/update, listing create/update/archive, discovery select,
  the four RPCs, exchange inbox, messages select, realtime); the pure
  deterministic matchmaker (inputs, eligibility, ranking order: category match
  > tag overlap > availability compatibility > delivery mode, the exact reason
  string format, and a short reference implementation); loading, empty,
  validation and error states; a SQLSTATE -> user-message map built from your
  real error strings; the statement that there is no verified badge.
- docs/REALTIME.md: what is published, subscription code, reconnect refetch,
  ordering and de-duplication, and a two-browser manual test.
- docs/DEMO_ACCOUNTS.md: accounts and passwords, what each has, the README
  six-step demo mapped to them, how to reset, and that all data is synthetic.
- docs/SETUP.md: local (supabase start, db reset) and hosted (login, link, db
  push) steps, env var names, how to confirm migrations and RLS are applied,
  how to run the privacy check, troubleshooting, and the service-role warning.
- docs/VERIFY.md: how to run the check, what each assertion proves, how to read
  a failure, and the limit that the script connects directly so it also proves
  RLS holds without the UI.

CONTRACT TO LOCK (adapt only if README.md contradicts it, and say so)
Tables in schema public:
- profiles: id uuid PK = auth.users(id) on delete cascade, display_name text
  1..60, bio text <= 500 default '', campus_label text <= 80 null,
  remote_preference in (remote, in_person, either) default either, created_at,
  updated_at. A trigger on auth.users creates the row automatically.
- listings: id uuid PK default gen_random_uuid(), owner_id -> profiles on delete
  cascade, kind in (offer, request), title 3..120, category in (coding, maths,
  languages, writing, design, music, science, career, study_skills, other),
  tags text[] max 8 (lower-case, 1..32 chars each), availability in
  (weekday_day, weekday_evening, weekend, flexible), session_minutes in
  (30, 45, 60, 90), delivery_mode in (remote, in_person, either), status in
  (active, paused, archived), created_at, updated_at. A plain CHECK cannot call
  unnest or hold a subquery, so validate the tags with an immutable helper
  function used by the CHECK (or a BEFORE trigger) — do not drop the rule and do
  not write SQL that fails to apply.
- exchanges: id uuid PK, offer_listing_id and request_listing_id -> listings on
  delete restrict, proposer_id and recipient_id -> profiles, status in
  (proposed, accepted, declined, cancelled, completed) default proposed,
  proposer_completed bool default false, recipient_completed bool default false,
  created_at, updated_at, responded_at null, completed_at null.
- messages: id uuid PK, exchange_id -> exchanges on delete cascade, sender_id ->
  profiles, body 1..2000 trimmed, created_at. Append-only.

Rules the database must enforce itself, not only the UI:
- proposer_id <> recipient_id; the offer row is kind 'offer' and owned by the
  proposer; the request row is kind 'request' and owned by the recipient; the
  two listings have different owners.
- At most one live exchange per listing pair: partial unique index on
  (offer_listing_id, request_listing_id) where status in (proposed, accepted).
- Transitions: proposed→accepted|declined (recipient only), proposed|accepted→
  cancelled (either participant), accepted→completed only when both completion
  flags are true. Terminal states cannot change. A new row from a signed-in
  client must start as proposed; only a trusted server-side path (seed, service
  role, where auth.uid() is null) may insert other states. Document this bypass.
- Completion flags go false→true only, by the matching participant, only while
  accepted. responded_at and completed_at are stamped by the trigger.
- Participant and listing columns are immutable after insert.
- Messages can be inserted only into an accepted exchange, by a participant,
  as themselves. After completion the history stays readable and writes stop.

RPCs, all security definer, search_path = '', actor from auth.uid() (never a
parameter), execute revoked from anon and granted to authenticated:
propose_exchange(offer_listing_id, request_listing_id) returns uuid;
respond_to_exchange(exchange_id, accept boolean) returns exchanges;
cancel_exchange(exchange_id) returns exchanges;
confirm_exchange_completion(exchange_id) returns exchanges.
Raise clear errors with useful SQLSTATEs (42501 not yours, 22023 bad state,
23505 duplicate live pair, P0002 missing, 28000 no session).

Reads are plain selects under RLS. Provide public.discovery_listings as a view
(security_invoker = true) of active listings plus only these public profile
fields: display_name, bio, campus_label, remote_preference. No email, no phone,
no exact location, and no "verified student" column or badge — verification does
not exist in v1, so do not claim it.

RLS MATRIX (implement exactly, and prove it)
- anon: no access to any table or the view.
- profiles: authenticated read all; insert/update only id = auth.uid(); no delete.
- listings: authenticated read active rows plus their own rows of any status;
  insert/update/delete only where owner_id = auth.uid().
- exchanges: read and update only the two participants; insert only as the
  proposer on a valid active pair; delete denied, grant revoked.
- messages: read only for participants; insert only sender_id = auth.uid() and
  the exchange is accepted; update and delete denied, grants revoked.
- Helper predicates (is_exchange_participant, owns_listing, can_propose_exchange,
  can_message_in_exchange) must be security definer, stable, and pinned.
- Policies are useless without grants. Revoke everything on all four tables
  from anon; grant select on all four plus the view to authenticated, insert and
  update where the matrix allows, and delete on listings only. Grant execute on
  the RLS helper predicates to authenticated. If you skip this, the frontend
  gets "permission denied for table profiles" even though the policies are right.
- Never use the service-role key in the frontend. RLS is the only authorization
  boundary. Make sure the table owner does not quietly bypass RLS in your tests:
  every assertion must run after `set local role authenticated` (or anon) with a
  `request.jwt.claims` document, or it proves nothing.

REALTIME
Add messages and exchanges to the supabase_realtime publication in a re-runnable
way: a DO block that checks pg_publication_tables (and creates the publication
if it is missing) because `alter publication ... add table` errors on a second
run. Set `replica identity full` on exchanges so UPDATE payloads carry the new
status, not only the key. Postgres Changes with RLS is the delivery filter, so a
third account cannot receive the rows. Show the exact @supabase/supabase-js v2
subscription code with the exchange_id filter and removeChannel cleanup, plus
how to refetch after a reconnect. No private broadcast channels in v1.

SEED AND DEMO
Three synthetic accounts with known passwords: Aisha (offers Python, wants CV
feedback), Maya (offers CV feedback, wants Python help), Sam (third account used
to prove privacy). Keep listing titles short so the match reason reads like the
README example: "You can teach Python; Maya wants Python help and can offer CV
feedback." Create the auth users in SQL the way GoTrue expects (pgcrypto `crypt`
with `gen_salt('bf')` for `encrypted_password`; `auth.users` needs instance_id,
id, aud, role, email, email_confirmed_at, the empty token columns and jsonb
raw_app_meta_data/raw_user_meta_data; add one `auth.identities` row with the
provider 'email' and the sub/email identity_data, because email sign-in needs
it). If a host blocks writes to the auth schema, document the fallback: create
the three users in the dashboard or Admin API with the same fixed UUIDs, then
run a seed that only writes profiles, listings, exchanges and messages.
Seed 6–10 listings including one paused listing, one accepted exchange between
Aisha and Maya with a few messages, and one proposed exchange Sam is part of. Make the seed re-runnable with a fixed result (delete by fixed
UUIDs in dependency order, then insert). Only a clearly synthetic email domain.
State in the docs that nothing is real adoption or verification.

VERIFY FOR REAL
- tests/rls_check.sql must run as psql, set role authenticated plus
  request.jwt.claims per identity, and roll everything back. Assert at least:
  Sam cannot read the Aisha–Maya exchange or its messages; both participants
  can; Sam cannot insert a message; no one can update another profile, listing
  or exchange; anon reads nothing; discovery hides the paused listing; Sam
  cannot accept or cancel another pair's exchange; a duplicate live pair is
  rejected with 23505; the proposer cannot accept their own proposal; an
  outsider cannot confirm completion; messages become read-only once completed;
  and a new auth user gets a profile row automatically. Raise an exception with
  "FAIL [n]" on the first broken rule and print "PASS [n]" on success.
- scripts/verify-rls.sh: bash, set -euo pipefail, DATABASE_URL required,
  optional --seed, ON_ERROR_STOP, clear PASS/FAIL, nonzero exit on failure.
- Run the stack against a real Postgres before you report done. If the machine
  has no Postgres, install or download a local binary or Docker image, add
  Supabase stubs (auth.users, auth.identities, auth.uid(), roles anon,
  authenticated, service_role), apply all migrations in order, run the seed
  twice to prove it is idempotent, run tests/rls_check.sql, and run the RPC loop
  (propose → accept → both confirm → completed). Then break one policy on
  purpose and confirm the check fails with exit 1. Restore the policy and rerun.
  Report the exact commands and results.

STYLE AND SAFETY
- Plain SQL with section comments. Named constraints. No secrets, no real
  personal data, no service-role key anywhere in the repo. .gitignore must
  ignore .env.
- No UI work, no deployment, no commit unless asked.
- Do not present unverified claims. If you could not execute something, say so
  in one sentence and say what the reader must run.

FINAL REPORT FORMAT
1. What you built, one line per file.
2. The contract you locked and any deviation from this prompt, with the reason.
3. Checks you ran, with the commands and the pass/fail output.
4. What you could not check, and the exact next command the user should run.
5. Remaining risks, short.
```
