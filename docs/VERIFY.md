# Verify that Row Level Security holds

`tests/rls_check.sql` proves, against a real database, that a signed-in account
that is not part of an exchange cannot read it, read its messages, write into
it, or move its status. It runs through `scripts/verify-rls.sh`.

This is the check the README asks for: *"a reproducible way to check that an
unrelated signed-in account cannot read another exchange or its messages."*

## What you need

1. The migrations applied: `supabase/migrations/0001_schema.sql`,
   `0002_rls.sql`, `0003_realtime.sql`.
2. The demo data: `supabase/seed.sql` (creates Aisha, Maya and Sam).
3. `psql` on your machine.
4. A connection string for the project's Postgres database. Use the **direct
   connection as `postgres`**, not the pooled connection and not a
   `service_role` key. The test switches role itself with
   `set local role authenticated` / `anon`, so the connecting role only needs
   permission to `SET ROLE`.

## Run it

Hosted project: Dashboard → Project Settings → Database → Connection string →
URI. Then:

```bash
DATABASE_URL='postgresql://postgres:PASSWORD@db.<project-ref>.supabase.co:5432/postgres' \
  ./scripts/verify-rls.sh
```

Local stack (`supabase start` or `supabase db reset`):

```bash
DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:54322/postgres' \
  ./scripts/verify-rls.sh --seed
```

`--seed` loads `supabase/seed.sql` first (demo accounts Aisha, Maya, Sam). It is
off by default because seeding rewrites the demo rows. Use it on a fresh local
database, or when a hosted demo lost its data.

Output on success:

```
==> Running RLS privacy checks
NOTICE:  PASS [1]: third account cannot read another pair's exchange ...
...
PASS: all RLS checks held. A third account cannot read another pair's exchange or messages.
```

Exit status is `0` only when every check passed, `1` otherwise.

## What each check proves

The test finds the demo accounts by display name (Aisha, Maya, Sam), falling
back to the fixed UUIDs written by `supabase/seed.sql`. It picks the accepted
Aisha–Maya exchange and uses Sam as the unrelated account. It creates any
missing data as throwaway fixtures inside one transaction and **always rolls
back**, so it never changes the demo.

| Check | Rule it proves |
|---|---|
| [1] | Sam cannot select the accepted exchange, nor a proposed exchange he is not part of. |
| [2] | Sam cannot select any message of that exchange. |
| [3] | Aisha (proposer) and Maya (recipient) each read the exchange and all of its messages. |
| [4a] / [4b] | Sam cannot insert a message into the exchange (RLS and the message trigger reject it); a participant can. |
| [5a]–[5c] | Sam cannot update another user's profile, another user's listing, or another pair's exchange (0 rows affected). |
| [5d] | Control: a user can still update their own profile, so the checks above are not passing because everything is blocked. |
| [6] | A signed-out visitor (`anon`) reads nothing from profiles, listings, exchanges, messages or the discovery view. Permission errors count as a denial. |
| [7] | The discovery view hides a non-active listing, even from its owner, and still returns active listings. |
| [8a] / [8b] | Sam cannot accept a proposed exchange that is not his, and cannot cancel an accepted exchange that is not his. Both RPCs raise; the status stays unchanged. |
| [9] | Both participants see the accepted status and the counterpart's id. |

The test talks to Postgres directly. It does not use the UI or PostgREST, so a
pass means the database itself enforces the rules, not the React app.

## Reading a failure

The first broken rule stops the run:

```
ERROR:  FAIL [2]: a third account can read exchange messages (4 rows)
```

`FAIL [2]` points at the rule that broke. Look for the matching policy in
`docs/POLICY_MATRIX.md` and `supabase/migrations/0002_rls.sql`, fix the policy,
re-run. Common causes:

- A migration was not applied, so a table has RLS disabled or no policy.
- A policy uses `USING (true)` where it should name the participant.
- A helper function used in a policy is not `security definer` (the policy then
  recurses or sees the caller's filtered rows).
- `FAIL [7]` while the discovery view looks empty: the seed data is missing.
  Re-run with `--seed`.

`Setup: no accepted exchange found` or `need a third account` means the demo
data is missing. Run with `--seed`.

## Known limits

- It reads the database directly, so it proves the RLS rules but not what the UI
  renders. The demo acceptance checklist also needs one manual pass through the
  two-account flow.
- Realtime delivery is not asserted here. Realtime Postgres Changes reuses the
  `SELECT` policies, so the read checks above are the relevant guarantee; see
  `docs/REALTIME.md` for the subscription test.
- `service_role` and the table owner bypass RLS. Never point the script at a
  service-role connection and treat a pass as proof: the connection would see
  everything. The script connects as `postgres` only to be able to
  `SET ROLE authenticated`; every assertion runs as `authenticated` or `anon`.
- The checks use the demo accounts. A different seed with other display names
  falls back to "any accepted exchange plus any third profile", so the script
  still runs, but the printed identities differ.
- `supabase/seed.sql` needs `pgcrypto` (`crypt`, `gen_salt`), which Supabase
  provides by default.
