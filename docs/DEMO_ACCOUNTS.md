# Demo accounts and the seeded exchange

All accounts, names and messages below are **synthetic**. Nothing here is real
adoption, real student verification, or a real exchange. The emails use the
reserved `.example` domain, so no real mailbox receives anything.

## Accounts

| Role | Display name | Email | Password | User id |
|---|---|---|---|---|
| Proposer | Aisha | `aisha@demo.example` | `DemoPass123!` | `11111111-1111-4111-8111-111111111111` |
| Recipient | Maya | `maya@demo.example` | `DemoPass123!` | `22222222-2222-4222-8222-222222222222` |
| Third account | Sam | `sam@demo.example` | `DemoPass123!` | `33333333-3333-4333-8333-333333333333` |

The sign-in screen can offer a quick switcher for these three addresses. The
password is a public demo value for throwaway accounts only; never reuse it
anywhere real.

The seed gives these accounts listings on purpose, so the Aisha/Maya reciprocal
match exists at first sign-in (the README asks for exactly that).
`docs/frontend-contract.md` also describes a path where the demo switcher posts
scripted listings when an account has none; that path is only for a fresh
account, not for these seeded ones. Both behaviours are intentional.

## What each account has

**Aisha** — North Campus, prefers either. Offers *Python* (Programming,
weekday evenings, 60 min), *Study plans* (Study skills, weekday mornings,
30 min). Wants *CV feedback* (Careers, weekday evenings or weekends, 45 min),
*Essay structure* (Writing, weekends, 30 min).

**Maya** — North Campus, prefers either. Offers *CV feedback* (Careers,
weekday evenings or weekends, 45 min), *Figma review* (Design, weekends,
30 min). Wants *Python help* (Programming, weekday evenings, 60 min),
*Spanish practice* (Languages, weekday afternoons, 30 min, **paused**).

**Sam** — Riverside Campus, remote. Offers *Statistics* (Maths, weekday
afternoons, 45 min). Wants *Proofreading* (Writing, weekends, 30 min).

The paused Spanish listing must not appear in discovery. Its owner can still
read it, and so can any student who shares an exchange that references it.

## The seeded reciprocal match

The Aisha/Maya swap links four listings — one offer and one request from each
student:

| Side | Offer | Request |
|---|---|---|
| Aisha | `aaaaaaa1-0000-4000-8000-000000000001` — Python | `aaaaaaa1-0000-4000-8000-000000000002` — CV feedback |
| Maya | `bbbbbbb2-0000-4000-8000-000000000001` — CV feedback | `bbbbbbb2-0000-4000-8000-000000000002` — Python help |

## Seeded exchanges

| Exchange | Participants | Status | Listing ids (proposer offer / request, recipient offer / request) |
|---|---|---|---|
| `ddddddd1-0000-4000-8000-000000000001` | Aisha → Maya | `accepted` | Aisha Python, Aisha CV feedback, Maya CV feedback, Maya Python help |
| `ddddddd1-0000-4000-8000-000000000002` | Sam → Aisha | `proposed` | Sam Statistics, Sam Proofreading, Aisha Study plans, Aisha Essay structure |

The accepted swap has four messages from both sides. Both confirmation
timestamps are null, so the status is still `accepted` and the two-party
completion step can be shown live.

The seed writes the accepted row directly, with no JWT, so `auth.uid()` is null
and the trigger's "a new exchange from a signed-in client must start as
`proposed`" rule does not apply. A browser session can never take that path.

## Six-step demo

1. Sign in as **Aisha**. Her offers and requests already exist.
2. Sign in as **Maya** in a second browser or private window.
3. Open Matches as Aisha. The shared matcher proposes the Aisha↔Maya swap and
   explains why: shared `python`/`cv` tags, the Programming/Careers categories,
   the `weekday-evening` slot, and a compatible delivery mode.
4. Aisha proposes. Maya sees the proposal in her inbox.
5. Maya accepts. Both open the exchange and send a message; it appears live in
   the other window.
6. Aisha confirms completion. Maya confirms. The status becomes `completed`.

Then sign in as **Sam** and open the Aisha–Maya exchange id directly. RLS
returns nothing and the UI shows “Exchange not found”.

## Reset

```bash
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

The file deletes the demo rows by their fixed ids in dependency order, then
inserts them again, so the result is the same on every run. `supabase db reset`
also runs it when `[db.seed] sql_paths = ["./seed.sql"]` is set in
`supabase/config.toml`.

## Expected inboxes

| Signed in as | Visible exchanges |
|---|---|
| Aisha | the accepted swap with Maya, and Sam's proposal |
| Maya | the accepted swap with Aisha only |
| Sam | his own proposal to Aisha only |

## Notes

- The seed needs `pgcrypto` for `crypt` and `gen_salt`. Supabase enables it by
  default; if the functions are missing, run
  `create extension if not exists pgcrypto;` first.
- If a host blocks writes to the `auth` schema, create the three users in the
  dashboard or Admin API with the same fixed UUIDs and emails, then run the
  seed for the `public` tables only.
