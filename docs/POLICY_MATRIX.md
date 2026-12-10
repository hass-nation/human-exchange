# Row Level Security — allow/deny matrix (contract v2)

Companion to `supabase/migrations/0002_rls.sql`. It describes what the database
allows a caller to do, whatever the UI shows. Policies decide rows; grants decide
which verbs exist at all. `anon` has no table or view grant anywhere.

Roles in the matrix:

- `anon` — signed out, anon/publishable key only.
- `auth owner` — signed in, owns the row.
- `auth counterpart` — signed in, the other participant of that exchange.
- `auth third` — signed in, part of neither side.
- `service_role` — server key. Bypasses RLS by design. Never shipped to a browser.

## Helper predicates

| Function | Answers | Why it exists |
|---|---|---|
| `is_exchange_participant(exchange_id)` | Is the caller proposer or recipient? | Chat read gate; reused by tests. Queries `exchanges`, not `messages`. |
| `is_listing_in_my_exchange(listing_id)` | Is this listing one of the four in an exchange I am part of? | Lets a participant keep reading a counterpart's listing after it is paused. Queries `exchanges`, never `listings`, so the listings policy does not recurse. |
| `can_message_in_exchange(exchange_id)` | Participant **and** status `accepted`? | Chat write gate. Checks `accepted`, so a proposed, declined or completed swap accepts no new messages. |
| `can_propose_exchange(4 listing ids, recipient_id)` | Is this a valid quartet the caller may propose? | Second gate for a direct insert. Verifies the caller is not the recipient, the ids are distinct, and each listing is owned by the right side with the right kind and status. |

All four are `security definer`, `stable`, `search_path = ''`, revoked from
`anon`, granted to `authenticated`. Because they run as the owner, the caller's
own row visibility cannot widen an answer.

## `profiles`

| Caller | Select | Insert | Update | Delete |
|---|---|---|---|---|
| `anon` | Deny — no grant | Deny | Deny | Deny |
| `auth owner` | Allow — display fields are discoverable | Allow — `id = auth.uid()` | Allow — own row only | Deny — no policy, no grant |
| `auth counterpart` | Allow — same as any signed-in user | Deny — cannot create a row for someone else | Deny — `id <> auth.uid()` | Deny |
| `auth third` | Allow | Deny | Deny | Deny |
| `service_role` | Allow | Allow | Allow | Allow |

No email, phone or exact location is stored, so "read all profiles" exposes no
contact data.

## `listings`

| Caller | Select | Insert | Update | Delete |
|---|---|---|---|---|
| `anon` | Deny — no grant | Deny | Deny | Deny |
| `auth owner` | Allow — own rows of any status | Allow — `owner_id = auth.uid()` | Allow — own row; owner cannot be changed | Allow — own row |
| `auth counterpart` | Allow — active rows, plus listings referenced by a shared exchange (even if paused) | Deny | Deny | Deny |
| `auth third` | Allow — active rows only | Deny | Deny | Deny |
| `service_role` | Allow | Allow | Allow | Allow |

## `exchanges`

| Caller | Select | Insert | Update | Delete |
|---|---|---|---|---|
| `anon` | Deny | Deny | Deny | Deny |
| proposer | Allow | Allow — `proposer_id = auth.uid()` on a valid quartet, status `proposed` | Allow — lifecycle and confirmation rules apply | Deny — no policy, no grant |
| recipient | Allow | Deny — a recipient cannot create a proposal that claims to come from the other person | Allow — accept/decline/cancel/confirm | Deny |
| `auth third` | Deny — a select by id returns 0 rows | Deny — cannot satisfy `proposer_id = auth.uid()` | Deny — row is invisible to `using` | Deny |
| `service_role` | Allow | Allow — inserts non-proposed states for the seed | Allow | Allow |

Lifecycle rules that the trigger adds on top of RLS:

- new rows from a signed-in caller: `status = 'proposed'`, no confirmations;
- `proposed → accepted | declined`: recipient only;
- `proposed → cancelled`: proposer only (withdraw);
- `accepted → cancelled`: either participant;
- `accepted → completed`: only when both confirmation timestamps are set;
- terminal states never change;
- participants and listing ids are immutable;
- each confirmation column goes null → `now()`, only by its own participant, only
  while `accepted`;
- both confirmations set `status = 'completed'`.

## `messages`

| Caller | Select | Insert | Update | Delete |
|---|---|---|---|---|
| `anon` | Deny | Deny | Deny | Deny |
| participant | Allow | Allow — `sender_id = auth.uid()` and exchange `accepted` | Deny — no policy, no grant | Deny |
| `auth third` | Deny — 0 rows | Deny — fails the exchange check | Deny | Deny |
| `service_role` | Allow | Allow | Allow | Allow |

## `discovery_listings` (view, `security_invoker = true`)

| Caller | Select | Write |
|---|---|---|
| `anon` | Deny — no grant | Deny |
| `authenticated` | Allow — active listings only; public profile fields only | Deny — it is a view |

## Bypass attempts and the failure each hits

| Attempt | Result |
|---|---|
| Read another pair's exchange by id | Policy `exchanges_select_participant` filters it; 0 rows. The UI shows "Exchange not found", which does not reveal that it exists. |
| Read another pair's messages | `is_exchange_participant` is false; 0 rows. |
| Send a message into another pair's chat | `can_message_in_exchange` is false; `42501` (new row violates row-level security policy). |
| Send a message before acceptance | Same check requires `status = 'accepted'`; denied. |
| Send a message as another participant | `sender_id = auth.uid()` fails; denied. |
| Propose as someone else | `proposer_id = auth.uid()` fails; `42501`. |
| Propose a swap with a listing you do not own | `can_propose_exchange` fails; `42501`. |
| Propose the same listing for both sides, or with a wrong kind | Predicate requires four distinct ids, correct owners and kinds; denied. Plus the trigger repeats the checks with a clear message. |
| Propose to yourself | `proposer_id <> recipient_id`; denied. |
| Create an exchange already `accepted` or `completed` | Trigger rejects a client insert that is not `proposed` (`22023`). |
| Accept your own proposal | Trigger: only the recipient may accept (`42501`). |
| Set the other side's confirmation timestamp | Trigger: each caller owns only their own column (`42501`). |
| Mark the exchange completed alone | Completion needs both timestamps; a lone `status = 'completed'` is rejected (`22023`). |
| Back-date `proposer_confirmed_at` | The trigger overwrites the value with `now()`. |
| Update another student's profile or listing | Row is invisible to the `using` clause; 0 rows updated. |
| Move an exchange to a different participant or listing | Trigger rejects the immutable columns (`22023`). |
| Pause a listing that is part of a live swap | The owner may do this, but `is_listing_in_my_exchange` keeps it readable to both participants, and the swap itself is not deleted. |
| Read a paused listing you are not in a swap with | `status = 'active'` fails and neither ownership condition matches; 0 rows. |
| Chat after the swap is completed | `can_message_in_exchange` requires `accepted`; denied. History stays readable. |
| Delete a profile, exchange or message | No delete policy and no grant; denied. |

## Where the third-account check proves this

`tests/rls_check.sql` signs in as the third demo account with the
`authenticated` role and its own JWT claims, then reads the Aisha–Maya exchange
and its messages. It asserts 0 rows, asserts that the participants do get the
rows, and asserts that the third account cannot insert, accept, cancel or
confirm. It repeats the read checks as `anon` and rolls everything back.

## Not implemented

There is no "verified student" feature. `campus_label` is a self-entered broad
label, not proof of enrolment, and the UI must not show a verified badge.
