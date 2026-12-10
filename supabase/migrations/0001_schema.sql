-- ============================================================================
-- Human Exchange — 0001 schema
-- Owner: Freebuff (database foundation). Contract: docs/CONTRACT.md
--
-- Creates: profiles, listings, exchanges, messages, updated_at + auth triggers,
-- exchange legality triggers, message guard trigger, the four exchange RPCs,
-- table grants, and the discovery view.
--
-- Row Level Security is enabled in 0002_rls.sql (separate file, separate owner).
--
-- Notes:
--   * gen_random_uuid() is built into Postgres 13+, so no extension is needed.
--   * Trigger functions that read other rows are SECURITY DEFINER with a pinned
--     search_path, so they behave the same for a signed-in caller and for a
--     service-role or seed script (where auth.uid() is null).
--   * When auth.uid() is not null (a signed-in client) the actor checks below
--     apply. When it is null (seed / service role / psql) the systemic checks
--     still apply but the "who may do it" checks are skipped, so demo data can
--     be inserted directly. RLS still blocks anonymous clients.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Schema assumptions
-- ---------------------------------------------------------------------------
-- Supabase provides the public, auth and extensions schemas. Nothing to create.

-- ---------------------------------------------------------------------------
-- 1. profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  display_name      text not null,
  bio               text not null default '',
  campus_label      text,
  remote_preference text not null default 'either',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint profiles_display_name_length check (char_length(btrim(display_name)) between 1 and 60),
  constraint profiles_bio_length check (char_length(bio) <= 500),
  constraint profiles_campus_label_length check (campus_label is null or char_length(btrim(campus_label)) <= 80),
  constraint profiles_remote_preference_values check (remote_preference in ('remote', 'in_person', 'either'))
);

comment on table public.profiles is 'Discoverable student profile. Public fields only: no email, phone or address.';

-- ---------------------------------------------------------------------------
-- 2. listings
-- ---------------------------------------------------------------------------

-- A CHECK constraint cannot contain a subquery, so tag validation lives in an
-- immutable helper function and the constraint calls it.
create or replace function public.tags_are_valid(tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select tags is null
      or (
        cardinality(tags) <= 8
        and not exists (
          select 1
          from unnest(tags) as t(tag)
          where t.tag is null
             or char_length(btrim(t.tag)) not between 1 and 32
             or t.tag <> lower(t.tag)
        )
      );
$fn$;

revoke all on function public.tags_are_valid(text[]) from public;

create table if not exists public.listings (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles (id) on delete cascade,
  kind            text not null,
  title           text not null,
  category        text not null,
  tags            text[] not null default '{}',
  availability    text not null default 'flexible',
  session_minutes integer not null default 60,
  delivery_mode   text not null default 'either',
  status          text not null default 'active',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint listings_kind_values check (kind in ('offer', 'request')),
  constraint listings_title_length check (char_length(btrim(title)) between 3 and 120),
  constraint listings_category_values check (category in (
    'coding', 'maths', 'languages', 'writing', 'design',
    'music', 'science', 'career', 'study_skills', 'other'
  )),
  constraint listings_tags_valid check (public.tags_are_valid(tags)),
  constraint listings_availability_values check (availability in ('weekday_day', 'weekday_evening', 'weekend', 'flexible')),
  constraint listings_session_minutes_values check (session_minutes in (30, 45, 60, 90)),
  constraint listings_delivery_mode_values check (delivery_mode in ('remote', 'in_person', 'either')),
  constraint listings_status_values check (status in ('active', 'paused', 'archived'))
);

comment on table public.listings is 'Skills a student offers or wants. One or more per profile.';

create index if not exists listings_owner_kind_idx on public.listings (owner_id, kind);
create index if not exists listings_status_category_idx on public.listings (status, category);
create index if not exists listings_tags_gin_idx on public.listings using gin (tags);

-- ---------------------------------------------------------------------------
-- 3. exchanges
-- ---------------------------------------------------------------------------
create table if not exists public.exchanges (
  id                 uuid primary key default gen_random_uuid(),
  offer_listing_id   uuid not null references public.listings (id) on delete restrict,
  request_listing_id uuid not null references public.listings (id) on delete restrict,
  proposer_id        uuid not null references public.profiles (id),
  recipient_id       uuid not null references public.profiles (id),
  status             text not null default 'proposed',
  proposer_completed boolean not null default false,
  recipient_completed boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  responded_at       timestamptz,
  completed_at       timestamptz,
  constraint exchanges_distinct_participants check (proposer_id <> recipient_id),
  constraint exchanges_status_values check (status in ('proposed', 'accepted', 'declined', 'cancelled', 'completed')),
  constraint exchanges_offer_is_not_request check (offer_listing_id <> request_listing_id)
);

comment on table public.exchanges is 'A proposal pairing one offer with one request. Two participants only.';

-- At most one live exchange per (offer, request) pair. Closed exchanges are
-- kept for history and do not block a new proposal.
create unique index if not exists exchanges_live_pair_uidx
  on public.exchanges (offer_listing_id, request_listing_id)
  where status in ('proposed', 'accepted');

create index if not exists exchanges_proposer_idx on public.exchanges (proposer_id);
create index if not exists exchanges_recipient_idx on public.exchanges (recipient_id);
create index if not exists exchanges_status_idx on public.exchanges (status);

-- ---------------------------------------------------------------------------
-- 4. messages
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  sender_id   uuid not null references public.profiles (id),
  body        text not null,
  created_at  timestamptz not null default now(),
  constraint messages_body_length check (char_length(btrim(body)) between 1 and 2000)
);

comment on table public.messages is 'Private messages inside an accepted exchange. Immutable after insert.';

create index if not exists messages_exchange_created_idx on public.messages (exchange_id, created_at);

-- ---------------------------------------------------------------------------
-- 5. updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  new.updated_at := now();
  return new;
end;
$fn$;

revoke all on function public.touch_updated_at() from public;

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
-- 6. Profile row for every new auth user
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_display_name text;
begin
  v_display_name := nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), '');
  if v_display_name is null or char_length(v_display_name) > 60 then
    v_display_name := 'Student';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  return new;
end;
$fn$;

revoke all on function public.handle_new_user() from public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 7. Exchange legality trigger
--    Enforces the padded contract rules that a CHECK cannot express:
--    listing kinds, ownership, distinct owners, immutability of participants,
--    the status transition table, who may transition, completion flags,
--    timestamp stamping, and automatic completion when both sides confirm.
-- ---------------------------------------------------------------------------
create or replace function public.exchanges_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor          uuid := auth.uid();
  v_offer_owner    uuid;
  v_offer_kind     text;
  v_request_owner  uuid;
  v_request_kind   text;
begin
  -- Resolve both listings. SECURITY DEFINER, so this read ignores RLS.
  select l.owner_id, l.kind
    into v_offer_owner, v_offer_kind
    from public.listings l
   where l.id = new.offer_listing_id;

  if not found then
    raise exception 'offer listing does not exist' using errcode = 'P0002';
  end if;

  select l.owner_id, l.kind
    into v_request_owner, v_request_kind
    from public.listings l
   where l.id = new.request_listing_id;

  if not found then
    raise exception 'request listing does not exist' using errcode = 'P0002';
  end if;

  -- -------------------------------------------------------------------------
  -- INSERT: shape of the pair — one offer, one request, two students
  -- -------------------------------------------------------------------------
  if tg_op = 'INSERT' then
    if v_offer_kind <> 'offer' then
      raise exception 'the offer listing must be an offer, not a request' using errcode = '22023';
    end if;

    if v_request_kind <> 'request' then
      raise exception 'the request listing must be a request, not an offer' using errcode = '22023';
    end if;

    if v_offer_owner <> new.proposer_id then
      raise exception 'the offer listing must belong to the proposer' using errcode = '22023';
    end if;

    if v_request_owner <> new.recipient_id then
      raise exception 'the request listing must belong to the recipient' using errcode = '22023';
    end if;

    if v_offer_owner = v_request_owner then
      raise exception 'an exchange needs two different students' using errcode = '22023';
    end if;

    if v_actor is not null then
      if new.proposer_id <> v_actor then
        raise exception 'you can only propose an exchange as yourself' using errcode = '42501';
      end if;

      if new.status <> 'proposed' then
        raise exception 'a new exchange must start as proposed' using errcode = '22023';
      end if;

      if new.proposer_completed or new.recipient_completed then
        raise exception 'a new exchange cannot start with completion confirmations' using errcode = '22023';
      end if;

      if new.responded_at is not null or new.completed_at is not null then
        raise exception 'a new exchange cannot set responded_at or completed_at' using errcode = '22023';
      end if;
    end if;

    return new;
  end if;

  -- -------------------------------------------------------------------------
  -- UPDATE: participants and listings are immutable
  -- -------------------------------------------------------------------------
  if new.id <> old.id
     or new.offer_listing_id <> old.offer_listing_id
     or new.request_listing_id <> old.request_listing_id
     or new.proposer_id <> old.proposer_id
     or new.recipient_id <> old.recipient_id
     or new.created_at <> old.created_at then
    raise exception 'exchange id, listings, participants and created_at cannot change' using errcode = '22023';
  end if;

  -- -------------------------------------------------------------------------
  -- UPDATE: closed exchanges cannot change
  -- -------------------------------------------------------------------------
  if old.status in ('declined', 'cancelled', 'completed') then
    if new.status is distinct from old.status
       or new.proposer_completed is distinct from old.proposer_completed
       or new.recipient_completed is distinct from old.recipient_completed
       or new.responded_at is distinct from old.responded_at
       or new.completed_at is distinct from old.completed_at then
      raise exception 'this exchange is % and cannot change', old.status using errcode = '22023';
    end if;

    return new;
  end if;

  -- -------------------------------------------------------------------------
  -- UPDATE: timestamps belong to the trigger, never to the caller
  --   A participant may not move responded_at or completed_at directly. The
  --   transition and completion blocks below set them after this check, so a
  --   legitimate change always passes here with both values unchanged.
  -- -------------------------------------------------------------------------
  if new.responded_at is distinct from old.responded_at then
    raise exception 'responded_at is set by the database' using errcode = '22023';
  end if;

  if new.completed_at is distinct from old.completed_at then
    raise exception 'completed_at is set by the database' using errcode = '22023';
  end if;

  -- -------------------------------------------------------------------------
  -- UPDATE: status transition table
  -- -------------------------------------------------------------------------
  if new.status is distinct from old.status then
    if old.status = 'proposed' then
      if new.status not in ('accepted', 'declined', 'cancelled') then
        raise exception 'an open proposal can only be accepted, declined or cancelled' using errcode = '22023';
      end if;
    elsif old.status = 'accepted' then
      if new.status not in ('cancelled', 'completed') then
        raise exception 'an accepted exchange can only be completed or cancelled' using errcode = '22023';
      end if;
    end if;

    if v_actor is not null then
      if new.status in ('accepted', 'declined') and v_actor <> old.recipient_id then
        raise exception 'only the recipient can accept or decline this exchange' using errcode = '42501';
      end if;

      if new.status = 'cancelled' and v_actor not in (old.proposer_id, old.recipient_id) then
        raise exception 'only the two participants can cancel this exchange' using errcode = '42501';
      end if;

      if new.status = 'completed' and v_actor not in (old.proposer_id, old.recipient_id) then
        raise exception 'only the two participants can complete this exchange' using errcode = '42501';
      end if;
    end if;

    -- A status of completed set by hand still needs both confirmations.
    if new.status = 'completed' and not (new.proposer_completed and new.recipient_completed) then
      raise exception 'both participants must confirm completion first' using errcode = '22023';
    end if;

    if new.status in ('accepted', 'declined') then
      new.responded_at := now();
    end if;

    if new.status = 'completed' then
      new.completed_at := now();
    end if;
  end if;

  -- -------------------------------------------------------------------------
  -- UPDATE: completion flags
  -- -------------------------------------------------------------------------
  if new.proposer_completed is distinct from old.proposer_completed then
    if new.proposer_completed is false then
      raise exception 'completion confirmations cannot be withdrawn' using errcode = '22023';
    end if;

    if old.status <> 'accepted' then
      raise exception 'completion can only be confirmed for an accepted exchange' using errcode = '22023';
    end if;

    if v_actor is not null and v_actor <> old.proposer_id then
      raise exception 'only the proposer can confirm the proposer side of this exchange' using errcode = '42501';
    end if;
  end if;

  if new.recipient_completed is distinct from old.recipient_completed then
    if new.recipient_completed is false then
      raise exception 'completion confirmations cannot be withdrawn' using errcode = '22023';
    end if;

    if old.status <> 'accepted' then
      raise exception 'completion can only be confirmed for an accepted exchange' using errcode = '22023';
    end if;

    if v_actor is not null and v_actor <> old.recipient_id then
      raise exception 'only the recipient can confirm the recipient side of this exchange' using errcode = '42501';
    end if;
  end if;

  -- -------------------------------------------------------------------------
  -- UPDATE: automatic completion when both sides confirmed
  -- -------------------------------------------------------------------------
  if new.status = 'accepted' and new.proposer_completed and new.recipient_completed then
    new.status := 'completed';
    new.completed_at := coalesce(new.completed_at, now());
  end if;

  return new;
end;
$fn$;

revoke all on function public.exchanges_before_write() from public;

drop trigger if exists exchanges_before_write on public.exchanges;
create trigger exchanges_before_write
  before insert or update on public.exchanges
  for each row execute function public.exchanges_before_write();

-- ---------------------------------------------------------------------------
-- 8. Message guard trigger
--    Defence in depth behind RLS: the sender must be a participant, a signed-in
--    sender must be the authenticated user, and chat is only open while the
--    exchange is accepted.
-- ---------------------------------------------------------------------------
create or replace function public.messages_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor    uuid := auth.uid();
  v_exchange public.exchanges%rowtype;
begin
  select * into v_exchange
    from public.exchanges e
   where e.id = new.exchange_id;

  if not found then
    raise exception 'exchange does not exist' using errcode = 'P0002';
  end if;

  if new.sender_id not in (v_exchange.proposer_id, v_exchange.recipient_id) then
    raise exception 'only the two participants can message in this exchange' using errcode = '42501';
  end if;

  if v_actor is not null and new.sender_id <> v_actor then
    raise exception 'you can only send messages as yourself' using errcode = '42501';
  end if;

  if v_exchange.status <> 'accepted' then
    raise exception 'messages are only allowed in an accepted exchange' using errcode = '22023';
  end if;

  new.body := btrim(new.body);
  new.created_at := coalesce(new.created_at, now());
  return new;
end;
$fn$;

revoke all on function public.messages_before_insert() from public;

drop trigger if exists messages_before_insert on public.messages;
create trigger messages_before_insert
  before insert on public.messages
  for each row execute function public.messages_before_insert();

-- ---------------------------------------------------------------------------
-- 9. RPCs — the supported write path for exchanges
-- ---------------------------------------------------------------------------
create or replace function public.propose_exchange(
  p_offer_listing_id uuid,
  p_request_listing_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor   uuid := auth.uid();
  v_offer   public.listings%rowtype;
  v_request public.listings%rowtype;
  v_id      uuid;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select * into v_offer from public.listings l where l.id = p_offer_listing_id;
  if not found then
    raise exception 'offer listing not found' using errcode = 'P0002';
  end if;

  select * into v_request from public.listings l where l.id = p_request_listing_id;
  if not found then
    raise exception 'request listing not found' using errcode = 'P0002';
  end if;

  if v_offer.kind <> 'offer' then
    raise exception 'the first listing must be an offer' using errcode = '22023';
  end if;

  if v_request.kind <> 'request' then
    raise exception 'the second listing must be a request' using errcode = '22023';
  end if;

  if v_offer.owner_id <> v_actor then
    raise exception 'the offer must be one of your own offers' using errcode = '42501';
  end if;

  if v_request.owner_id = v_actor then
    raise exception 'the request must belong to another student' using errcode = '42501';
  end if;

  if v_offer.status <> 'active' or v_request.status <> 'active' then
    raise exception 'both listings must be active' using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.exchanges e
     where e.offer_listing_id = p_offer_listing_id
       and e.request_listing_id = p_request_listing_id
       and e.status in ('proposed', 'accepted')
  ) then
    raise exception 'an exchange for these two listings already exists' using errcode = '23505';
  end if;

  insert into public.exchanges (offer_listing_id, request_listing_id, proposer_id, recipient_id, status)
  values (p_offer_listing_id, p_request_listing_id, v_actor, v_request.owner_id, 'proposed')
  returning id into v_id;

  return v_id;
exception
  when unique_violation then
    raise exception 'an exchange for these two listings already exists' using errcode = '23505';
end;
$fn$;

create or replace function public.respond_to_exchange(
  p_exchange_id uuid,
  p_accept boolean
)
returns public.exchanges
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_row   public.exchanges;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select * into v_row from public.exchanges e where e.id = p_exchange_id;
  if not found then
    raise exception 'exchange not found' using errcode = 'P0002';
  end if;

  if v_row.recipient_id <> v_actor then
    raise exception 'only the recipient can respond to this exchange' using errcode = '42501';
  end if;

  if v_row.status <> 'proposed' then
    raise exception 'this exchange is no longer open for a response' using errcode = '22023';
  end if;

  -- The trigger stamps responded_at; the caller never supplies a timestamp.
  update public.exchanges
     set status = case when p_accept then 'accepted' else 'declined' end
   where id = p_exchange_id
  returning * into v_row;

  return v_row;
end;
$fn$;

create or replace function public.cancel_exchange(p_exchange_id uuid)
returns public.exchanges
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_row   public.exchanges;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select * into v_row from public.exchanges e where e.id = p_exchange_id;
  if not found then
    raise exception 'exchange not found' using errcode = 'P0002';
  end if;

  if v_actor not in (v_row.proposer_id, v_row.recipient_id) then
    raise exception 'only the two participants can cancel this exchange' using errcode = '42501';
  end if;

  if v_row.status not in ('proposed', 'accepted') then
    raise exception 'only an open or accepted exchange can be cancelled' using errcode = '22023';
  end if;

  update public.exchanges
     set status = 'cancelled'
   where id = p_exchange_id
  returning * into v_row;

  return v_row;
end;
$fn$;

create or replace function public.confirm_exchange_completion(p_exchange_id uuid)
returns public.exchanges
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_row   public.exchanges;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select * into v_row from public.exchanges e where e.id = p_exchange_id;
  if not found then
    raise exception 'exchange not found' using errcode = 'P0002';
  end if;

  if v_actor not in (v_row.proposer_id, v_row.recipient_id) then
    raise exception 'only the two participants can complete this exchange' using errcode = '42501';
  end if;

  if v_row.status = 'completed' then
    return v_row;
  end if;

  if v_row.status <> 'accepted' then
    raise exception 'only an accepted exchange can be completed' using errcode = '22023';
  end if;

  update public.exchanges
     set proposer_completed  = case when proposer_id = v_actor then true else proposer_completed end,
         recipient_completed = case when recipient_id = v_actor then true else recipient_completed end
   where id = p_exchange_id
  returning * into v_row;

  return v_row;
end;
$fn$;

-- Function privileges: only signed-in users may call the RPCs. Anonymous
-- callers cannot execute them at all.
revoke all on function public.propose_exchange(uuid, uuid) from public, anon, authenticated;
revoke all on function public.respond_to_exchange(uuid, boolean) from public, anon, authenticated;
revoke all on function public.cancel_exchange(uuid) from public, anon, authenticated;
revoke all on function public.confirm_exchange_completion(uuid) from public, anon, authenticated;

grant execute on function public.propose_exchange(uuid, uuid) to authenticated;
grant execute on function public.respond_to_exchange(uuid, boolean) to authenticated;
grant execute on function public.cancel_exchange(uuid) to authenticated;
grant execute on function public.confirm_exchange_completion(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Table grants
--     Row visibility and row ownership are RLS rules (0002_rls.sql). These
--     grants only decide which verbs exist; every write is still filtered by
--     RLS and by the triggers above.
-- ---------------------------------------------------------------------------
revoke all on table public.profiles, public.listings, public.exchanges, public.messages from anon, authenticated;

grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.listings to authenticated;
grant select, insert, update on table public.exchanges to authenticated;
grant select, insert on table public.messages to authenticated;

-- No delete on profiles, exchanges or messages: rows are kept for history.
-- No update on messages: a sent message is immutable.

-- ---------------------------------------------------------------------------
-- 11. Discovery read model
--     security_invoker = true, so the caller's RLS policies apply to the
--     underlying tables. Only active listings and public profile fields.
-- ---------------------------------------------------------------------------
create or replace view public.discovery_listings
with (security_invoker = true)
as
select
  l.id                        as id,
  l.owner_id                  as owner_id,
  p.display_name              as owner_display_name,
  p.bio                       as owner_bio,
  p.campus_label              as owner_campus_label,
  p.remote_preference         as owner_remote_preference,
  l.kind                      as kind,
  l.title                     as title,
  l.category                  as category,
  l.tags                      as tags,
  l.availability              as availability,
  l.session_minutes           as session_minutes,
  l.delivery_mode             as delivery_mode,
  l.created_at                as created_at
from public.listings l
join public.profiles p on p.id = l.owner_id
where l.status = 'active';

revoke all on table public.discovery_listings from anon, authenticated;
grant select on table public.discovery_listings to authenticated;
