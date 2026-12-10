# Demo accounts and demo script

All accounts, names, bios and messages below are **synthetic**. They are made-up
students for a scripted demo. Do not describe them as real users, real adoption,
or verified students: v1 has no student verification.

The seed lives in `supabase/seed.sql` and runs automatically with
`supabase db reset` (and on `supabase start` the first time).

## Accounts

| Role in the demo | Sign-in email | Password | Display name | Fixed UUID |
|---|---|---|---|---|
| Proposer | `aisha@demo.humanexchange.test` | `DemoPass123!` | Aisha | `11111111-1111-4111-8111-111111111111` |
| Recipient | `maya@demo.humanexchange.test` | `DemoPass123!` | Maya | `22222222-2222-4222-8222-222222222222` |
| Third account (privacy check) | `sam@demo.humanexchange.test` | `DemoPass123!` | Sam | `33333333-3333-4333-8333-333333333333` |

The credentials are demo-only and public on purpose. Never reuse this password
on a deployed project that holds any real account.

## What each account has

**Aisha** (North Campus, prefers either)

| Kind | Listing | Category | Availability | Length |
|---|---|---|---|---|
| offer | Python | coding | weekday evening | 60 min, either |
| request | CV feedback | career | weekend | 45 min, remote |
| offer | Study plans that survive exam week | study_skills | weekday day | 30 min, remote |

**Maya** (North Campus, prefers either)

| Kind | Listing | Category | Availability | Length |
|---|---|---|---|---|
| offer | CV feedback | career | weekend | 45 min, remote |
| request | Python help | coding | weekday evening | 60 min, remote |
| offer | Figma layout review before you submit | design | flexible | 30 min, remote |
| request | Conversational Spanish practice (**paused**) | languages | flexible | 30 min, either |

The paused listing must not appear in discovery. If it does, the discovery
filter is broken.

**Sam** (Riverside Campus, prefers remote)

| Kind | Listing | Category | Availability | Length |
|---|---|---|---|---|
| offer | Statistics and spreadsheet basics | science | weekday day | 45 min, either |
| request | Proofreading for essays | writing | weekend | 30 min, remote |

## Seeded exchanges

| Exchange | Pair | Listing pair | Status |
|---|---|---|---|
| `ddddddd1-…-0001` | Aisha → Maya | Aisha's Python offer + Maya's Python request | `accepted`, 4 messages, no completion confirmations yet |
| `ddddddd1-…-0002` | Sam → Aisha | Sam's statistics offer + Aisha's CV request | `proposed` |

Expected inboxes after the seed:

- **Aisha** sees 2 exchanges: the accepted one with Maya, and Sam's proposal.
- **Maya** sees 1 exchange, the accepted one with Aisha.
- **Sam** sees 1 exchange, his proposal to Aisha.

Maya must not see Sam's proposal, and Sam must not see the Aisha–Maya exchange
or its messages. That is the third-account privacy case.

## Six-step demo script (from the README)

1. **Aisha signs in.** `aisha@demo.humanexchange.test` / `DemoPass123!`. Her
   profile and her offer/request pair are already there, so the screen shows the
   products of sign-up without a slow form.
2. **Maya signs in** in a second browser window (normal window + private
   window). `maya@demo.humanexchange.test` / `DemoPass123!`. Her complementary
   pair is there too.
3. **Show the reciprocal match.** As Aisha, open the match screen. It must
   propose Maya and explain the fit in plain words: you can teach Python, Maya
   wants Python help and can offer CV feedback. Sam appears lower or not at all
   because his offer is statistics, not an exact fit.
4. **Aisha proposes, Maya accepts.** Aisha sends the proposal. In Maya's window
   the proposal arrives; she is the recipient and only she can accept. Accept it.
5. **They chat live.** As Maya, send a message. It appears in Aisha's window
   without a reload.
6. **Both confirm completion.** Each side confirms. After the second
   confirmation the exchange status becomes `completed` and the completion time
   is set.

Then show the privacy point: sign in as Sam and open the exchange list. The
Aisha–Maya exchange and its messages are not there. The same check runs in SQL
through `tests/rls_check.sql`.

The seeded Aisha–Maya exchange is already `accepted` with history. If you want
the full loop on a clean button press, open the exchange list and use a second
pair (for example Aisha's study-skills offer and Sam's essay request), or reset
the data and propose again.

## Reset the demo data

Local Supabase:

```sh
supabase db reset          # re-applies migrations and re-runs supabase/seed.sql
```

Hosted project, from the project root, with the database connection string:

```sh
psql "$DATABASE_URL" -f supabase/seed.sql
```

The seed deletes every demo row by its fixed UUID before it inserts, so it is
safe to run again. It touches only the three demo users. Flipping the
completion flags or accepting the second proposal is also undone by a rerun.

## Notes for the build

- The seed inserts the Aisha–Maya exchange directly with `status = 'accepted'`
  so the demo has chat history. The transition trigger must allow a valid row to
  be inserted in any status; it should only police later `update`s. Seeding runs
  as the database owner, so RLS does not block it.
- The seed needs `pgcrypto` (`crypt`, `gen_salt`), which Supabase enables by
  default. If `crypt` is missing, run `create extension if not exists pgcrypto;`.
- The demo password is hashed with bcrypt in the seed, so sign-in works through
  the normal Supabase Auth email/password flow. Email confirmation is already
  set, and no email is sent.
