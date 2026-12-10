-- =============================================================================
-- Human Exchange — schema v2
--
-- Matches docs/CONTRACT.md v2, the README data model and the shared matching
-- contract. The frontend writes these tables directly with the anon key, so
-- every rule below is enforced by the database itself (constraints + triggers).
-- There are no exchange RPCs.
--
-- Objects:
--   1. validation helpers for arrays that a CHECK cannot inspect
--   2. profiles, listings, exchanges, messages
--   3. updated_at triggers
--   4. profile creation on sign-up
--   5. exchange legality trigger (four listings, transitions, confirmations)
--   6. message guard trigger
--   7. grants and the discovery view
--
-- RLS lives in 0002_rls.sql. Realtime lives in 0003_realtime.sql.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Validation helpers
--    A CHECK constraint cannot call unnest or hold a subquery, so the array
--    rules live in small immutable functions that the CHECKs can call.
-- ---------------------------------------------------------------------------

create or replace function public.tags_are_valid(p_tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_tags is not null
     and coalesce(array_length(p_tags, 1), 0) <= 8
     and not exists (
       select 1
       from unnest(p_tags) as t(tag)
       where t.tag is null
          or char_length(btrim(t.tag)) = 0
          or char_length(t.tag) > 32
          or t.tag <> lower(t.tag)
     );
$$;

create or replace function public.interests_are_valid(p_interests text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_interests is not null
     and coalesce(array_length(p_interests, 1), 0) <= 8
     and not exists (
       select 1
       from unnest(p_interests) as i(interest)
       where i.interest is null
          or char_length(btrim(i.interest)) = 0
          or char_length(i.interest) > 32
     );
$$;

create or replace function public.exchange_listings_are_distinct(
  p_proposer_offer    uuid,
  p_proposer_request  uuid,
  p_recipient_offer   uuid,
  p_recipient_request uuid
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select count(distinct x) = 4
  from unnest(array[
    p_proposer_offer,
    p_proposer_request,
    p_recipient_offer,
    p_recipient_request
  ]) as t(x);
$$;

create or replace function public.slots_are_valid(p_slots text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_slots is not null
     and coalesce(array_length(p_slots, 1), 0) between 1 and 4
     and not exists (
       select 1
       from unnest(p_slots) as s(slot)
       where s.slot not in ('weekday-morning', 'weekday-afternoon', 'weekday-evening', 'weekend')
     );
$$;

-- These helpers appear in CHECK constraints, so the inserting role needs
-- EXECUTE on them. Do not "clean up" these grants: without them every insert
-- fails with "permission denied for function tags_are_valid".
revoke all on function public.tags_are_valid(text[]) from public, anon;
revoke all on function public.interests_are_valid(text[]) from public, anon;
revoke all on function public.slots_are_valid(text[]) from public, anon;
revoke all on function public.exchange_listings_are_distinct(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.tags_are_valid(text[]) to authenticated, service_role;
grant execute on function public.interests_are_valid(text[]) to authenticated, service_role;
grant execute on function public.slots_are_valid(text[]) to authenticated, service_role;
grant execute on function public.exchange_listings_are_distinct(uuid, uuid, uuid, uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------

-- 2.1 Discoverable student profile. No verification fields: student status is
--     not implemented, so the UI must not claim it.
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  display_name      text not null,
  bio               text not null default '',
  campus_label      text,
  remote_preference text not null default 'either',
  interests         text[] not null default '{}',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint profiles_display_name_length
    check (char_length(btrim(display_name)) between 1 and 40),
  constraint profiles_bio_length
    check (char_length(bio) <= 280),
  constraint profiles_campus_label_length
    check (campus_label is null or char_length(btrim(campus_label)) between 1 and 80),
  constraint profiles_remote_preference_values
    check (remote_preference in ('remote', 'in_person', 'either')),
  constraint profiles_interests_valid
    check (public.interests_are_valid(interests))
);

comment on table public.profiles is
  'Public-once-signed-in student profile. No email, phone, address or verification badge.';

-- 2.2 Skills a student offers or wants. One row is one side of a swap.
create table public.listings (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references public.profiles (id) on delete cascade,
  kind               text not null,
  title              text not null,
  category           text not null,
  tags               text[] not null default '{}',
  availability_slots text[] not null,
  session_minutes    integer not null default 60,
  delivery_mode      text not null default 'either',
  status             text not null default 'active',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint listings_kind_values
    check (kind in ('offer', 'request')),
  constraint listings_title_length
    check (char_length(btrim(title)) between 3 and 60),
  constraint listings_category_length
    check (char_length(btrim(category)) between 1 and 40),
  constraint listings_tags_valid
    check (public.tags_are_valid(tags)),
  constraint listings_slots_valid
    check (public.slots_are_valid(availability_slots)),
  constraint listings_session_minutes_values
    check (session_minutes in (15, 30, 45, 60, 90)),
  constraint listings_delivery_mode_values
    check (delivery_mode in ('remote', 'in_person', 'either')),
  constraint listings_status_values
    check (status in ('active', 'paused', 'archived'))
);

comment on table public.listings is
  'One offer or one request. Availability is a set of shared slot ids, not prose.';

create index listings_owner_kind_idx    on public.listings (owner_id, kind);
create index listings_status_category_idx on public.listings (status, category);
create index listings_tags_gin_idx       on public.listings using gin (tags);
create index listings_slots_gin_idx      on public.listings using gin (availability_slots);

-- 2.3 A reciprocal swap: an offer and a request from each student, four
--     listings in total. Created by the proposer, answered by the recipient.
create table public.exchanges (
  id                            uuid primary key default gen_random_uuid(),
  proposer_id                   uuid not null references public.profiles (id),
  recipient_id                  uuid not null references public.profiles (id),
  proposer_offer_listing_id     uuid not null references public.listings (id) on delete restrict,
  proposer_request_listing_id   uuid not null references public.listings (id) on delete restrict,
  recipient_offer_listing_id    uuid not null references public.listings (id) on delete restrict,
  recipient_request_listing_id  uuid not null references public.listings (id) on delete restrict,
  status                        text not null default 'proposed',
  proposer_confirmed_at         timestamptz,
  recipient_confirmed_at        timestamptz,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),

  constraint exchanges_two_students
    check (proposer_id <> recipient_id),
  constraint exchanges_four_distinct_listings
    check (public.exchange_listings_are_distinct(
      proposer_offer_listing_id,
      proposer_request_listing_id,
      recipient_offer_listing_id,
      recipient_request_listing_id
    )),
  constraint exchanges_status_values
    check (status in ('proposed', 'accepted', 'declined', 'cancelled', 'completed'))
);

comment on table public.exchanges is
  'Four listings of a reciprocal swap plus two-party completion confirmations.';

create index exchanges_proposer_idx      on public.exchanges (proposer_id);
create index exchanges_recipient_idx     on public.exchanges (recipient_id);
create index exchanges_status_idx        on public.exchanges (status);
create index exchanges_updated_at_idx    on public.exchanges (updated_at desc);

-- At most one live exchange for the same four listings.
create unique index exchanges_live_quartet_uidx
  on public.exchanges (
    proposer_offer_listing_id,
    proposer_request_listing_id,
    recipient_offer_listing_id,
    recipient_request_listing_id
  )
  where status in ('proposed', 'accepted');

-- 2.4 Private coordination for an accepted exchange. Append-only.
create table public.messages (
  id          uuid primary key default gen_random_uuid(),
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  sender_id   uuid not null references public.profiles (id),
  body        text not null,
  created_at  timestamptz not null default now(),

  constraint messages_body_length
    check (char_length(btrim(body)) between 1 and 2000)
);

create index messages_exchange_created_idx on public.messages (exchange_id, created_at);

-- ---------------------------------------------------------------------------
-- 3. updated_at
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  new.updated_at := now();
  return new;
end;
$fn$;

revoke all on function public.touch_updated_at() from public, anon;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists listings_touch_updated_at on public.listings;
create trigger listings_touch_updated_at
  before update on public.listings
  for each row execute function public.touch_updated_at();

drop trigger if exists exchanges_touch_updated_at on public.exchanges;
create trigger exchanges_touch_updated_at
  before update on public.exchanges
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. One profile per auth user
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_name text;
begin
  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');

  if v_name is null then
    v_name := nullif(split_part(coalesce(new.email, ''), '@', 1), '');
  end if;

  if v_name is null then
    v_name := 'Student';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, left(v_name, 40))
  on conflict (id) do nothing;

  return new;
end;
$fn$;

revoke all on function public.handle_new_user() from public, anon;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 5. Exchange legality
--    Validates the quartet on insert, then enforces the transition table and
--    the two-party confirmation. Actor checks are skipped when auth.uid() is
--    null: that is the trusted server-side path (seed or service role). A
--    signed-in client always carries a JWT.
-- ---------------------------------------------------------------------------

create or replace function public.exchanges_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor   uuid := auth.uid();
  v_row     record;
  v_owner   uuid;
  v_kind    text;
  v_status  text;
begin
  -- -------------------------------------------------------------------------
  -- Columns that can never change
  -- -------------------------------------------------------------------------
  if tg_op = 'UPDATE' then
    if new.id <> old.id
       or new.proposer_id <> old.proposer_id
       or new.recipient_id <> old.recipient_id
       or new.proposer_offer_listing_id <> old.proposer_offer_listing_id
       or new.proposer_request_listing_id <> old.proposer_request_listing_id
       or new.recipient_offer_listing_id <> old.recipient_offer_listing_id
       or new.recipient_request_listing_id <> old.recipient_request_listing_id
       or new.created_at <> old.created_at then
      raise exception 'exchange id, participants and listing columns cannot change'
        using errcode = '22023';
    end if;

    -- -----------------------------------------------------------------------
    -- Closed exchanges are frozen
    -- -----------------------------------------------------------------------
    if old.status in ('declined', 'cancelled', 'completed') then
      if new.status is distinct from old.status
         or new.proposer_confirmed_at is distinct from old.proposer_confirmed_at
         or new.recipient_confirmed_at is distinct from old.recipient_confirmed_at then
        raise exception 'this exchange is % and cannot change', old.status
          using errcode = '22023';
      end if;

      return new;
    end if;
  end if;

  -- -------------------------------------------------------------------------
  -- INSERT: the quartet must be real, active and correctly owned
  -- -------------------------------------------------------------------------
  if tg_op = 'INSERT' then
    if v_actor is not null and new.proposer_id <> v_actor then
      raise exception 'you can only propose an exchange as yourself'
        using errcode = '42501';
    end if;

    if v_actor is not null and new.status <> 'proposed' then
      raise exception 'a new exchange must start as proposed'
        using errcode = '22023';
    end if;

    if v_actor is not null
       and (new.proposer_confirmed_at is not null or new.recipient_confirmed_at is not null) then
      raise exception 'a new exchange cannot carry completion confirmations'
        using errcode = '22023';
    end if;

    for v_row in
      select * from (values
        (new.proposer_offer_listing_id,    new.proposer_id,  'offer'),
        (new.proposer_request_listing_id,  new.proposer_id,  'request'),
        (new.recipient_offer_listing_id,   new.recipient_id, 'offer'),
        (new.recipient_request_listing_id, new.recipient_id, 'request')
      ) as q(listing_id, expected_owner, expected_kind)
    loop
      select l.owner_id, l.kind, l.status
        into v_owner, v_kind, v_status
        from public.listings l
       where l.id = v_row.listing_id;

      if not found then
        raise exception 'listing % does not exist', v_row.listing_id
          using errcode = 'P0002';
      end if;

      if v_owner <> v_row.expected_owner then
        raise exception 'each listing must belong to its side of the exchange'
          using errcode = '22023';
      end if;

      if v_kind <> v_row.expected_kind then
        raise exception 'each side must contribute one offer and one request'
          using errcode = '22023';
      end if;

      if v_status <> 'active' then
        raise exception 'all four listings must be active'
          using errcode = '22023';
      end if;
    end loop;

    return new;
  end if;

  -- -------------------------------------------------------------------------
  -- UPDATE: completion confirmations
  --   Each participant may only set their own timestamp, only from null to a
  --   value, only while the exchange is accepted. The trigger writes the value
  --   itself, so a client cannot back-date or forge it.
  -- -------------------------------------------------------------------------
  if new.proposer_confirmed_at is distinct from old.proposer_confirmed_at then
    if old.proposer_confirmed_at is not null or new.proposer_confirmed_at is null then
      raise exception 'a completion confirmation cannot be changed or withdrawn'
        using errcode = '22023';
    end if;

    if old.status <> 'accepted' then
      raise exception 'completion can only be confirmed for an accepted exchange'
        using errcode = '22023';
    end if;

    if v_actor is not null and v_actor <> old.proposer_id then
      raise exception 'only the proposer can confirm their side of this exchange'
        using errcode = '42501';
    end if;

    new.proposer_confirmed_at := now();
  end if;

  if new.recipient_confirmed_at is distinct from old.recipient_confirmed_at then
    if old.recipient_confirmed_at is not null or new.recipient_confirmed_at is null then
      raise exception 'a completion confirmation cannot be changed or withdrawn'
        using errcode = '22023';
    end if;

    if old.status <> 'accepted' then
      raise exception 'completion can only be confirmed for an accepted exchange'
        using errcode = '22023';
    end if;

    if v_actor is not null and v_actor <> old.recipient_id then
      raise exception 'only the recipient can confirm their side of this exchange'
        using errcode = '42501';
    end if;

    new.recipient_confirmed_at := now();
  end if;

  -- -------------------------------------------------------------------------
  -- UPDATE: status transition table
  -- -------------------------------------------------------------------------
  if new.status is distinct from old.status then
    if old.status = 'proposed' then
      if new.status not in ('accepted', 'declined', 'cancelled') then
        raise exception 'an open proposal can only be accepted, declined or withdrawn'
          using errcode = '22023';
      end if;
    elsif old.status = 'accepted' then
      if new.status not in ('cancelled', 'completed') then
        raise exception 'an accepted exchange can only be completed or cancelled'
          using errcode = '22023';
      end if;
    end if;

    if v_actor is not null then
      if new.status in ('accepted', 'declined') and v_actor <> old.recipient_id then
        raise exception 'only the recipient can accept or decline this exchange'
          using errcode = '42501';
      end if;

      if old.status = 'proposed' and new.status = 'cancelled' and v_actor <> old.proposer_id then
        raise exception 'only the proposer can withdraw an open proposal'
          using errcode = '42501';
      end if;

      if old.status = 'accepted' and new.status = 'cancelled'
         and v_actor not in (old.proposer_id, old.recipient_id) then
        raise exception 'only the two participants can cancel this exchange'
          using errcode = '42501';
      end if;

      if new.status = 'completed' and v_actor not in (old.proposer_id, old.recipient_id) then
        raise exception 'only the two participants can complete this exchange'
          using errcode = '42501';
      end if;
    end if;

    if new.status = 'completed'
       and (new.proposer_confirmed_at is null or new.recipient_confirmed_at is null) then
      raise exception 'both participants must confirm completion first'
        using errcode = '22023';
    end if;
  end if;

  -- -------------------------------------------------------------------------
  -- Automatic completion once both sides confirmed
  -- -------------------------------------------------------------------------
  if new.status = 'accepted'
     and new.proposer_confirmed_at is not null
     and new.recipient_confirmed_at is not null then
    new.status := 'completed';
  end if;

  return new;
end;
$fn$;

revoke all on function public.exchanges_before_write() from public, anon;

drop trigger if exists exchanges_before_write on public.exchanges;
create trigger exchanges_before_write
  before insert or update on public.exchanges
  for each row execute function public.exchanges_before_write();

-- ---------------------------------------------------------------------------
-- 6. Messages: only participants, only in an accepted exchange, as yourself.
-- ---------------------------------------------------------------------------

create or replace function public.messages_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor     uuid := auth.uid();
  v_status    text;
  v_proposer  uuid;
  v_recipient uuid;
begin
  select e.status, e.proposer_id, e.recipient_id
    into v_status, v_proposer, v_recipient
    from public.exchanges e
   where e.id = new.exchange_id;

  if not found then
    raise exception 'exchange not found' using errcode = 'P0002';
  end if;

  if v_status <> 'accepted' then
    raise exception 'messages are only allowed in an accepted exchange'
      using errcode = '22023';
  end if;

  if new.sender_id not in (v_proposer, v_recipient) then
    raise exception 'the sender must be a participant of this exchange'
      using errcode = '42501';
  end if;

  if v_actor is not null and new.sender_id <> v_actor then
    raise exception 'you can only send messages as yourself'
      using errcode = '42501';
  end if;

  new.body := btrim(new.body);

  if char_length(new.body) < 1 then
    raise exception 'a message cannot be empty' using errcode = '22023';
  end if;

  if char_length(new.body) > 2000 then
    raise exception 'a message is limited to 2000 characters' using errcode = '22023';
  end if;

  return new;
end;
$fn$;

revoke all on function public.messages_before_insert() from public, anon;

drop trigger if exists messages_before_insert on public.messages;
create trigger messages_before_insert
  before insert on public.messages
  for each row execute function public.messages_before_insert();

-- ---------------------------------------------------------------------------
-- 7. Grants and discovery view
--    Grants decide which verbs exist; RLS (0002_rls.sql) decides which rows.
-- ---------------------------------------------------------------------------

revoke all on table public.profiles, public.listings, public.exchanges, public.messages
  from anon, authenticated;

grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.listings to authenticated;
grant select, insert, update on table public.exchanges to authenticated;
grant select, insert on table public.messages to authenticated;

-- No delete on profiles, exchanges or messages: rows are kept for history.
-- No update on messages: a sent message is immutable.

create or replace view public.discovery_listings
with (security_invoker = true)
as
select
  l.id                      as id,
  l.owner_id                as owner_id,
  p.display_name            as owner_display_name,
  p.bio                     as owner_bio,
  p.campus_label            as owner_campus_label,
  p.remote_preference       as owner_remote_preference,
  l.kind                    as kind,
  l.title                   as title,
  l.category                as category,
  l.tags                    as tags,
  l.availability_slots      as availability_slots,
  l.session_minutes         as session_minutes,
  l.delivery_mode           as delivery_mode,
  l.created_at              as created_at
from public.listings l
join public.profiles p on p.id = l.owner_id
where l.status = 'active';

comment on view public.discovery_listings is
  'Active listings plus public profile fields. security_invoker: the caller''s RLS applies.';

grant select on table public.discovery_listings to authenticated;
