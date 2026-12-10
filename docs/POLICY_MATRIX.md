# Human Exchange — RLS allow/deny matrix

Scope: `supabase/migrations/0002_rls.sql`. This document is the reviewer-facing
proof that the four exposed tables follow the contract in `docs/CONTRACT.md`.

Short version: **RLS is the authorization boundary.** The React app also hides
buttons, but a caller with the anon/publishable key can talk to PostgREST
directly, and every table below still denies what it should deny.

## Roles in the matrix

| Name | What it means |
|---|---|
| `anon` | Visitor with the anon key and no session. |
| `auth owner` | Signed-in user who owns the row (profile, listing, or exchange participant). |
| `auth counterpart` | Signed-in user who is the other participant of an exchange. |
| `auth third` | Signed-in user who is not a participant and owns nothing here. |
| `service_role` | Server key. Bypasses RLS. Never shipped to the browser. |

`authenticated` is the Postgres role for every signed-in user; ownership is
decided by `auth.uid()` inside the policy, not by a database role.

## `public.profiles`

Policy names: `profiles_select_signed_in`, `profiles_insert_self`,
`profiles_update_self`.

| Role | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `anon` | Deny — no grant, no policy | Deny — no grant | Deny — no grant | Deny — no grant |
| `auth owner` | Allow — any signed-in student can be discovered | Allow — `id = auth.uid()` | Allow — `id = auth.uid()`, and the id cannot change | Deny — no policy for DELETE |
| `auth counterpart` | Allow — same as any signed-in user | Deny — cannot create a profile with someone else's id | Deny — `id <> auth.uid()` | Deny — no delete policy |
| `auth third` | Allow — this is the discovery directory | Deny | Deny | Deny |
| `service_role` | Allow — bypasses RLS | Allow | Allow | Allow |

Why read is open to signed-in users: a profile holds `display_name`, `bio`,
`campus_label`, `remote_preference` and timestamps only. There is no email,
phone, or exact address column to leak.

## `public.listings`

Policy names: `listings_select_active_or_own`, `listings_insert_own`,
`listings_update_own`, `listings_delete_own`.

| Role | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `anon` | Deny — no grant | Deny | Deny | Deny |
| `auth owner` | Allow — active rows plus own rows of any status | Allow — `owner_id = auth.uid()` | Allow — own rows only, owner cannot change | Allow — own rows only |
| `auth counterpart` | Allow — but only `status = 'active'` rows | Deny — `owner_id <> auth.uid()` | Deny | Deny |
| `auth third` | Allow — active rows only | Deny | Deny | Deny |
| `service_role` | Allow | Allow | Allow | Allow |

Note: a paused or archived listing disappears from discovery for everyone except
its owner. An owner can still read a listing that an exchange points to, because
`owner_id = auth.uid()` matches.

## `public.exchanges`

Policy names: `exchanges_select_participant`, `exchanges_insert_as_proposer`,
`exchanges_update_participant`.

| Role | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `anon` | Deny — no grant | Deny | Deny | Deny |
| `auth owner` (proposer) | Allow — proposer or recipient | Allow — only with `proposer_id = auth.uid()` on a valid active offer, to that recipient's active request | Allow — participants only; trigger limits which status change is legal | Deny — no delete policy, no delete grant |
| `auth counterpart` (recipient) | Allow — the proposal is addressed to them | Deny — cannot insert as proposer for someone else's listings | Allow — accept/decline/cancel/complete, subject to the trigger | Deny |
| `auth third` | Deny — row is invisible, a select by id returns 0 rows | Deny — cannot satisfy `proposer_id = auth.uid()` **and** own the offer listing | Deny — row is invisible to the `using` clause | Deny |
| `service_role` | Allow | Allow | Allow | Allow |

The insert policy re-checks the pair itself (`public.can_propose_exchange`), not
only the RPC. A caller who skips `propose_exchange()` and posts a row straight to
`/rest/v1/exchanges` is still limited to their own offer, an active offer, an
active request owned by the named recipient, and two different people. The unique
index on live `(offer_listing_id, request_listing_id)` pairs stops duplicates.

## `public.messages`

Policy names: `messages_select_participant`, `messages_insert_participant`.

| Role | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `anon` | Deny — no grant | Deny | Deny | Deny |
| `auth owner` (participant) | Allow — participant of that exchange | Allow — `sender_id = auth.uid()` and the exchange is `accepted` | Deny — no policy, no grant | Deny — no policy, no grant |
| `auth counterpart` | Allow — the other participant | Allow — same rule, as themselves | Deny | Deny |
| `auth third` | Deny — `is_exchange_participant()` is false, select returns 0 rows even with the exchange id | Deny — predicate false; the foreign key alone would not stop a crafted body | Deny | Deny |
| `service_role` | Allow | Allow | Allow | Allow |

Messages are append-only by policy. Nothing in the product lets a student edit or
delete what the other person already read.

## Helper functions

| Function | Why it exists |
|---|---|
| `is_exchange_participant(exchange_id)` | A `messages` policy that joined `exchanges` directly would re-enter the `exchanges` policies. A `security definer` predicate checks participation once, with no recursion, and its result does not depend on what the caller is allowed to see. |
| `can_message_in_exchange(exchange_id)` | Same, plus `status = 'accepted'`. Chat is impossible before the other person accepts. |
| `can_propose_exchange(offer_id, request_id, recipient_id)` | Lets the `exchanges` insert policy validate kinds, active status, and ownership in one statement, matching the schema trigger. |
| `owns_listing(listing_id)` | Small reusable predicate for tests and future policies; the listings policies use the cheaper `owner_id = auth.uid()` inline. |

All four are `stable`, `security definer`, `set search_path = ''`, use fully
qualified names, and have `execute` revoked from `public` and `anon`. Only
`authenticated` and `service_role` may call them.

## What an attacker with the anon key could try, and why it fails

| Attempt | Result |
|---|---|
| Read `exchanges` by guessing or listing ids as a third account | `exchanges_select_participant` filters the row out; the query returns `[]`, not an error that confirms the id. |
| Read `messages?exchange_id=eq.<guessed>` as a third account | `messages_select_participant` calls `is_exchange_participant()`, which is false. `[]`. |
| Insert a message as another participant (`sender_id` = victim) | `messages_insert_participant` needs `sender_id = auth.uid()`; it fails. |
| Insert a message into a `proposed` exchange | `can_message_in_exchange()` requires `accepted`; it fails. |
| Insert an exchange with `proposer_id` = victim | The `with check` compares `proposer_id` to `auth.uid()`; it fails. |
| Insert an exchange pairing two listings they do not own | `can_propose_exchange()` requires the actor to own the offer and the recipient to own the request; it fails. |
| Insert an exchange that pairs a `request` in the offer slot | Kind checks in `can_propose_exchange()` and in the schema trigger both fail. |
| Propose to themselves | `check (proposer_id <> recipient_id)` plus the policy predicate; it fails. |
| Move `proposed` to `accepted` as the proposer | RLS lets a participant update the row, so the schema trigger is the gate: only the recipient may accept. Both levels are tested. |
| Mark the exchange completed alone | Completion needs both `proposer_completed` and `recipient_completed`; the RPC sets only the caller's flag and the trigger flips the status. |
| Set `responded_at` or `completed_at` directly | The exchange trigger rejects any change to these columns that it did not make itself (`22023`). |
| Edit or delete a sent message | No update or delete policy exists, and the verbs are revoked; the statement fails. |
| Delete an exchange to erase the record | No delete policy, no delete grant. |
| Read another student's paused listing | `listings_select_active_or_own` allows only `active` rows to non-owners. |
| Read profiles without signing in | `anon` has no table privilege at all; the request fails before RLS is evaluated. |

## How the third-account check proves privacy

`tests/rls_check.sql` runs as three real `auth.users` rows (Aisha, Maya, and a
third student, Sam) and asserts, inside a transaction that is rolled back:

1. Aisha and Maya can each read the exchange and both messages.
2. Sam, signed in with the `authenticated` role and Sam's `auth.uid()`,
   receives **zero** rows from `public.exchanges` for that exchange id, and
   **zero** rows from `public.messages` for that exchange id.
3. Sam's `insert` into `messages` for that exchange is rejected.
4. Sam's `update` and `delete` of the exchange are rejected (0 rows / no policy).
5. `anon` cannot select from any of the four tables.

The script uses `set local role authenticated` plus
`set local request.jwt.claims = '{"sub":"<uuid>","role":"authenticated"}'`, which
is exactly how PostgREST presents a signed-in user, so the result reflects the
real API path and not a UI shortcut. Any failing assertion raises an exception
and stops the run with a non-zero exit code.

## Explicit non-goals

- **"Verified student" is not implemented.** There is no verification column, no
  badge, and no claim. `campus_label` is self-entered text and proves nothing.
  The UI must not describe any account as verified.
- RLS does not stop a user from reading data they were legitimately given. If
  both participants can read an exchange, either of them can screenshot it.
  That is normal for a two-party product.
- `service_role` bypasses RLS by design. It stays server-side in scripts and
  seeds only. A leaked `service_role` key means full database access, so it is
  never put in `VITE_*` variables.
- Denial of service, rate limiting, and spam throttling are outside v1.
