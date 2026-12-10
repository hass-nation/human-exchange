-- 0002_rls.sql — Row Level Security for Human Exchange
--
-- RLS is the authorization boundary for this product. The React app also hides
-- buttons and filters lists, but those checks are user experience only. Every
-- rule below must hold when a caller uses the anon/publishable key and talks to
-- PostgREST directly, with no UI in the middle.
--
-- Table owner (the migration runner) still bypasses RLS, which is intended:
-- the security-definer RPCs in this schema run as the owner and do their own
-- explicit permission checks with auth.uid(). We do NOT use FORCE ROW LEVEL
-- SECURITY, because that would make those RPCs fail.
--
-- Requires: public.profiles, public.listings, public.exchanges, public.messages
-- (0001_schema.sql).

-- ---------------------------------------------------------------------------
-- 1. Helper predicates
--
-- All helpers are SECURITY DEFINER + STABLE so that:
--   * a policy never recurses into itself (a messages policy that queries
--     exchanges would otherwise re-run the exchanges policies),
--   * the check cannot be widened by the caller's own RLS visibility.
-- search_path is pinned to '' and every name below is schema-qualified, so a
-- crafted search_path cannot redirect the lookup to a shadow table.
-- ---------------------------------------------------------------------------

-- True when the signed-in user is one of the two participants of the exchange.
create or replace function public.is_exchange_participant(p_exchange_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.exchanges e
    where e.id = p_exchange_id
      and (
        e.proposer_id = (select auth.uid())
        or e.recipient_id = (select auth.uid())
      )
  );
$$;

-- True when the signed-in user owns the listing. Used by tests and by the
-- policy review, not required by a policy (owner_id = auth.uid() is cheaper).
create or replace function public.owns_listing(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.listings l
    where l.id = p_listing_id
      and l.owner_id = (select auth.uid())
  );
$$;

-- True when the signed-in user is a participant AND the exchange is accepted.
-- This is the gate for writing chat messages: no chat before acceptance.
create or replace function public.can_message_in_exchange(p_exchange_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.exchanges e
    where e.id = p_exchange_id
      and e.status = 'accepted'
      and (
        e.proposer_id = (select auth.uid())
        or e.recipient_id = (select auth.uid())
      )
  );
$$;

-- True when the pair is a complementary swap the actor may propose:
--   * the actor owns the offer listing, and it is an active offer,
--   * the recipient owns the request listing, and it is an active request,
--   * the two listings have different owners.
-- The schema trigger enforces the same rules on every insert. This predicate is
-- the RLS gate for a direct PostgREST insert that bypasses the RPC.
create or replace function public.can_propose_exchange(
  p_offer_listing_id uuid,
  p_request_listing_id uuid,
  p_recipient_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.listings o
    join public.listings r on r.id = p_request_listing_id
    where o.id = p_offer_listing_id
      and o.kind = 'offer'
      and o.status = 'active'
      and o.owner_id = (select auth.uid())
      and r.kind = 'request'
      and r.status = 'active'
      and r.owner_id = p_recipient_id
      and o.owner_id <> r.owner_id
  );
$$;

revoke all on function public.is_exchange_participant(uuid) from public, anon;
revoke all on function public.owns_listing(uuid) from public, anon;
revoke all on function public.can_message_in_exchange(uuid) from public, anon;
revoke all on function public.can_propose_exchange(uuid, uuid, uuid) from public, anon;

grant execute on function public.is_exchange_participant(uuid) to authenticated, service_role;
grant execute on function public.owns_listing(uuid) to authenticated, service_role;
grant execute on function public.can_message_in_exchange(uuid) to authenticated, service_role;
grant execute on function public.can_propose_exchange(uuid, uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Enable RLS
-- ---------------------------------------------------------------------------

alter table public.profiles  enable row level security;
alter table public.listings  enable row level security;
alter table public.exchanges enable row level security;
alter table public.messages  enable row level security;

-- A table with RLS enabled and no policy denies every row, so the safe default
-- for a mistake is "closed", not "open". Tables are listed below on purpose.

-- ---------------------------------------------------------------------------
-- 3. Table privileges
--
-- Supabase's default privileges hand anon and authenticated broad table rights.
-- Take them back first, then grant the minimum each table needs. RLS still
-- filters rows; the grants decide which verbs are reachable at all.
-- ---------------------------------------------------------------------------

revoke all on table public.profiles  from anon;
revoke all on table public.listings  from anon;
revoke all on table public.exchanges from anon;
revoke all on table public.messages  from anon;

revoke insert, update, delete, truncate, references, trigger
  on table public.profiles, public.listings, public.exchanges, public.messages
  from authenticated;

-- profiles: read, create own, edit own. No delete verb at all (no policy either).
grant select, insert, update on table public.profiles to authenticated;

-- listings: read, create, edit, delete own.
grant select, insert, update, delete on table public.listings to authenticated;

-- exchanges: read own, propose, respond/cancel. Never delete (history is kept).
grant select, insert, update on table public.exchanges to authenticated;

-- messages: read own, send. Immutable after insert.
grant select, insert on table public.messages to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Profiles
-- ---------------------------------------------------------------------------

-- Any signed-in student can discover any other profile. There is no secret
-- column on this table: no email, no phone, no exact location.
create policy profiles_select_signed_in
  on public.profiles
  for select
  to authenticated
  using (true);

-- A profile row always uses the caller's own auth id.
create policy profiles_insert_self
  on public.profiles
  for insert
  to authenticated
  with check (id = (select auth.uid()));

-- The caller may only edit their own row, and may not hand it to someone else.
create policy profiles_update_self
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No delete policy: profiles are removed only when the auth user is deleted
-- (cascade), which no signed-in client can do.

-- ---------------------------------------------------------------------------
-- 5. Listings
-- ---------------------------------------------------------------------------

-- Discovery reads active listings. Owners additionally see their own paused and
-- archived listings so they can manage them.
create policy listings_select_active_or_own
  on public.listings
  for select
  to authenticated
  using (
    status = 'active'
    or owner_id = (select auth.uid())
  );

create policy listings_insert_own
  on public.listings
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

-- using: only rows the caller owns are visible to the update.
-- with check: the row must still belong to the caller after the update.
create policy listings_update_own
  on public.listings
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy listings_delete_own
  on public.listings
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. Exchanges
--
-- Lifecycle rules (who may move proposed -> accepted, two-party completion)
-- live in the 0001_schema.sql trigger and in the RPCs. RLS adds the row-level
-- gate: you can only see and touch exchanges you take part in.
-- ---------------------------------------------------------------------------

create policy exchanges_select_participant
  on public.exchanges
  for select
  to authenticated
  using (
    proposer_id = (select auth.uid())
    or recipient_id = (select auth.uid())
  );

-- The caller is always the proposer, never the recipient, and always proposes a
-- real complementary pair of active listings. A crafted insert that skips the
-- RPC still cannot post a proposal as someone else.
create policy exchanges_insert_as_proposer
  on public.exchanges
  for insert
  to authenticated
  with check (
    proposer_id = (select auth.uid())
    and proposer_id <> recipient_id
    and public.can_propose_exchange(
      offer_listing_id,
      request_listing_id,
      recipient_id
    )
  );

-- Participants only. Status legality and the immutable participant columns are
-- checked by the schema trigger, so a direct UPDATE cannot skip a state.
create policy exchanges_update_participant
  on public.exchanges
  for update
  to authenticated
  using (
    proposer_id = (select auth.uid())
    or recipient_id = (select auth.uid())
  )
  with check (
    proposer_id = (select auth.uid())
    or recipient_id = (select auth.uid())
  );

-- No delete policy: an exchange is never erased by a client. Messages cascade
-- when the exchange is removed by the system.

-- ---------------------------------------------------------------------------
-- 7. Messages
-- ---------------------------------------------------------------------------

-- Read: the two participants of that exchange, and nobody else.
create policy messages_select_participant
  on public.messages
  for select
  to authenticated
  using (public.is_exchange_participant(exchange_id));

-- Write: the sender is the caller, the caller takes part in the exchange, and
-- the exchange is accepted (no chat before both sides agreed).
create policy messages_insert_participant
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.can_message_in_exchange(exchange_id)
  );

-- No update policy and no delete policy: a sent message cannot be rewritten or
-- quietly removed. This also protects the record used to show the demo.
