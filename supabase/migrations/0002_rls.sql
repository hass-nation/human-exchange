-- 0002_rls.sql — Row Level Security for Human Exchange (contract v2)
--
-- RLS is the authorization boundary. The React app also hides buttons and
-- filters lists, but every rule below must hold when a caller uses the
-- anon/publishable key and talks to PostgREST directly.
--
-- v2 detail: the UI writes exchanges with plain INSERT/UPDATE calls, so the
-- policies, grants and the 0001 trigger together must carry every rule. There
-- are no RPCs in this version.
--
-- Requires: public.profiles, public.listings, public.exchanges,
-- public.messages and the view public.discovery_listings (0001_schema.sql).
--
-- Helpers below are SECURITY DEFINER + STABLE + search_path = '':
--   * a policy never re-enters the table it protects (no recursion),
--   * the answer does not change because of the caller's own row visibility,
--   * every name is schema-qualified, so a crafted search_path cannot redirect
--     the lookup to a shadow table.
-- The table owner (the migration runner and the seed) still bypasses RLS; no
-- signed-in client ever runs as the owner.

-- ---------------------------------------------------------------------------
-- 1. Helper predicates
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

-- True when the listing is one of the four listings of an exchange the caller
-- takes part in. Lets both participants keep reading each other's listing after
-- it is paused. Queries exchanges, never listings, so the listings policy does
-- not recurse into itself.
create or replace function public.is_listing_in_my_exchange(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.exchanges e
    where (
        e.proposer_id = (select auth.uid())
        or e.recipient_id = (select auth.uid())
      )
      and p_listing_id in (
        e.proposer_offer_listing_id,
        e.proposer_request_listing_id,
        e.recipient_offer_listing_id,
        e.recipient_request_listing_id
      )
  );
$$;

-- True when the caller is a participant AND the exchange is accepted. Writing
-- chat messages requires both. Read access does not require `accepted`.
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

-- True when the caller may propose this exact four-listing swap:
--   * the caller is the proposer and not the recipient,
--   * the four listing ids are distinct,
--   * the caller owns an active offer and an active request,
--   * the recipient owns an active offer and an active request.
-- The 0001 trigger enforces the same shape on every insert. This predicate is
-- the RLS gate for a direct PostgREST insert.
create or replace function public.can_propose_exchange(
  p_proposer_offer_listing_id uuid,
  p_proposer_request_listing_id uuid,
  p_recipient_offer_listing_id uuid,
  p_recipient_request_listing_id uuid,
  p_recipient_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and p_recipient_id is not null
    and p_recipient_id <> (select auth.uid())
    -- Four different listings: a student cannot swap a listing with itself.
    and p_proposer_offer_listing_id not in (
      p_proposer_request_listing_id,
      p_recipient_offer_listing_id,
      p_recipient_request_listing_id
    )
    and p_proposer_request_listing_id not in (
      p_recipient_offer_listing_id,
      p_recipient_request_listing_id
    )
    and p_recipient_offer_listing_id <> p_recipient_request_listing_id
    and exists (
      select 1 from public.listings l
      where l.id = p_proposer_offer_listing_id
        and l.owner_id = (select auth.uid())
        and l.kind = 'offer'
        and l.status = 'active'
    )
    and exists (
      select 1 from public.listings l
      where l.id = p_proposer_request_listing_id
        and l.owner_id = (select auth.uid())
        and l.kind = 'request'
        and l.status = 'active'
    )
    and exists (
      select 1 from public.listings l
      where l.id = p_recipient_offer_listing_id
        and l.owner_id = p_recipient_id
        and l.kind = 'offer'
        and l.status = 'active'
    )
    and exists (
      select 1 from public.listings l
      where l.id = p_recipient_request_listing_id
        and l.owner_id = p_recipient_id
        and l.kind = 'request'
        and l.status = 'active'
    );
$$;

revoke all on function public.is_exchange_participant(uuid) from public, anon;
revoke all on function public.is_listing_in_my_exchange(uuid) from public, anon;
revoke all on function public.can_message_in_exchange(uuid) from public, anon;
revoke all on function public.can_propose_exchange(uuid, uuid, uuid, uuid, uuid) from public, anon;

grant execute on function public.is_exchange_participant(uuid) to authenticated;
grant execute on function public.is_listing_in_my_exchange(uuid) to authenticated;
grant execute on function public.can_message_in_exchange(uuid) to authenticated;
grant execute on function public.can_propose_exchange(uuid, uuid, uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Enable RLS
--
-- A table with RLS enabled and no policy denies every row, so a mistake fails
-- closed. FORCE ROW LEVEL SECURITY is not used: the seed and the triggers run
-- as the table owner and must be able to prepare and repair data.
-- ---------------------------------------------------------------------------

alter table public.profiles  enable row level security;
alter table public.listings  enable row level security;
alter table public.exchanges enable row level security;
alter table public.messages  enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Table and view privileges
--
-- Policies decide which rows; grants decide which verbs exist. Supabase gives
-- anon and authenticated broad rights by default, so take them back first.
-- ---------------------------------------------------------------------------

revoke all on table public.profiles  from anon;
revoke all on table public.listings  from anon;
revoke all on table public.exchanges from anon;
revoke all on table public.messages  from anon;

revoke all on table public.profiles, public.listings, public.exchanges, public.messages
  from authenticated;

grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.listings to authenticated;
grant select, insert, update on table public.exchanges to authenticated;
grant select, insert on table public.messages to authenticated;

-- The discovery view is read-only. Anon gets nothing.
revoke all on table public.discovery_listings from anon;
grant select on table public.discovery_listings to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Profiles
-- ---------------------------------------------------------------------------

create policy profiles_select_signed_in
  on public.profiles
  for select
  to authenticated
  using (true);

create policy profiles_insert_self
  on public.profiles
  for insert
  to authenticated
  with check (id = (select auth.uid()));

create policy profiles_update_self
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No delete policy: a profile goes away only with its auth user (cascade).

-- ---------------------------------------------------------------------------
-- 5. Listings
-- ---------------------------------------------------------------------------

-- Read: active listings for discovery, your own rows of any status so you can
-- manage them, and any listing that belongs to one of your exchanges so a
-- paused listing in an accepted swap stays visible to both participants.
create policy listings_select_active_or_own_or_exchange
  on public.listings
  for select
  to authenticated
  using (
    status = 'active'
    or owner_id = (select auth.uid())
    or public.is_listing_in_my_exchange(id)
  );

create policy listings_insert_own
  on public.listings
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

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
-- Lifecycle rules (who may accept, who may withdraw, two-party completion,
-- immutable participants) live in the 0001 trigger. RLS adds the row gate: you
-- can only see and touch exchanges you take part in, and you can only create
-- one as yourself on a valid quartet.
-- ---------------------------------------------------------------------------

create policy exchanges_select_participant
  on public.exchanges
  for select
  to authenticated
  using (
    proposer_id = (select auth.uid())
    or recipient_id = (select auth.uid())
  );

create policy exchanges_insert_as_proposer
  on public.exchanges
  for insert
  to authenticated
  with check (
    proposer_id = (select auth.uid())
    and proposer_id <> recipient_id
    and public.can_propose_exchange(
      proposer_offer_listing_id,
      proposer_request_listing_id,
      recipient_offer_listing_id,
      recipient_request_listing_id,
      recipient_id
    )
  );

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

-- No delete policy: history is kept.

-- ---------------------------------------------------------------------------
-- 7. Messages
-- ---------------------------------------------------------------------------

create policy messages_select_participant
  on public.messages
  for select
  to authenticated
  using (public.is_exchange_participant(exchange_id));

-- Write: yourself, as a participant, into an accepted exchange.
create policy messages_insert_participant
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.can_message_in_exchange(exchange_id)
  );

-- No update or delete policy, and no grant: a sent message cannot be rewritten
-- or removed by a client.
