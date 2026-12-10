# Verify the privacy rules

`tests/rls_check.sql` proves that Row Level Security is the authorization
boundary for Human Exchange (contract v2). It runs as plain SQL against a real
database, so it tests the same gate the app hits: no UI, no API layer, no
service-role key.

## Run it

Hosted project (use the direct connection string and your database password):

```bash
DATABASE_URL='postgresql://postgres:PASSWORD@db.<project-ref>.supabase.co:5432/postgres' \
  ./scripts/verify-rls.sh --seed
```

Local Supabase stack:

```bash
supabase start
DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:54322/postgres' \
  ./scripts/verify-rls.sh --seed
```

`--seed` loads `supabase/seed.sql` first, because the check needs the three demo
accounts (Aisha, Maya, Sam). The check then builds its own listings, one accepted
exchange with four messages, and Sam's own proposal inside **one transaction that
is always rolled back**. It does not depend on the seed's listing ids and leaves
no rows behind.

The connection must be able to `SET ROLE` (the project's `postgres` user does).
Never use a service-role connection, and never run the file as the table owner
with `BYPASSRLS`: either would make every check pass for the wrong reason.

## What each assertion means

| Check | Proves |
|---|---|
| [1] | Sam cannot read the Aisha–Maya exchange, even by its id. |
| [2] | Sam cannot read its messages. |
| [3] | Aisha and Maya read the exchange and all four messages. |
| [3b] | Aisha reads all four listings of the exchange, including one paused after the swap was made; Sam cannot read that paused listing. |
| [4] | Sam cannot insert a message into the exchange; a participant can while it is `accepted`. |
| [5] | Nobody can update another user's profile or listing. |
| [6] | A signed-out visitor reads nothing from any table, the view included. |
| [7] | Discovery hides paused listings and still returns active ones. |
| [8] | Sam cannot accept or cancel an exchange that is not his (the row is invisible, so the update changes nothing). |
| [9] | A client cannot create an exchange with someone else's listing, with the wrong listing kind, or with itself. |
| [10] | A participant can confirm only their own side, cannot complete early, and both confirmations move the exchange to `completed` by trigger. |
| [11] | A second live exchange over the same four listings is rejected with SQLSTATE `23505`. |
| [12] | A new auth user gets a profile row from the database trigger. |

A failure raises `FAIL [n]: ...` with the expected and actual values. psql stops
at the first failure (`ON_ERROR_STOP`), the wrapper prints `FAIL` and exits 1.
Read the message, fix the rule, run again.

## What it does not cover

- Realtime delivery: a third account cannot receive `postgres_changes` rows
  because Realtime applies the same SELECT policies. Check that by hand with two
  browser sessions (see `docs/REALTIME.md`); the SQL test cannot subscribe.
- Rate limits, email confirmation, and Auth configuration.
- The frontend. It never trusts the UI: the test connects directly.

## Negative control

To see the check fail, drop one policy in a scratch database:

```sql
drop policy messages_select_participant on public.messages;
```

Run the check again. It must fail and exit nonzero. Restore the policy after.
