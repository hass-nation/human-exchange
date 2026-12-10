-- Human Exchange — Row Level Security privacy checks
--
-- Run this file through scripts/verify-rls.sh, or directly with:
--   psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f tests/rls_check.sql
--
-- The whole file runs inside ONE transaction that is always rolled back, so the
-- fixtures it creates never reach the database. Connect as the project's
-- `postgres` user: the script switches identity itself with SET LOCAL ROLE and
-- request.jwt.claims. Never run it as service_role: that role bypasses RLS and
-- every check would be meaningless.
--
-- Each check raises an exception with a FAIL code on the first broken rule, so
-- psql stops with a nonzero exit status. Passing checks print RAISE NOTICE
-- 'PASS [n]: ...'.
--
-- Assertions:
--   [1]  a third account cannot read another pair's exchange (accepted or proposed)
--   [2]  a third account cannot read its messages
--   [3]  both participants read the accepted exchange and all of its messages
--   [4]  a third account cannot insert a message; a participant can
--   [5]  a third account cannot update another user's profile, listing or exchange
--   [6]  anon cannot read profiles, listings, exchanges, messages or discovery
--   [7]  the discovery view hides non-active listings but still returns active ones
--   [8]  a third account cannot accept or cancel an exchange that is not theirs
--   [9]  both participants see the accepted exchange with its counterpart
--   [10] participants cannot forge the trigger-managed timestamps

\set ON_ERROR_STOP on
\pset pager off
\echo 'Human Exchange — RLS privacy checks (single transaction, rolled back)'

begin;

-- ---------------------------------------------------------------------------
-- Setup 1/2: resolve the demo identities. Runs as the session user, before any
-- role switch.
-- ---------------------------------------------------------------------------
do $setup$
declare
  v_aisha     uuid;
  v_maya      uuid;
  v_sam       uuid;
  v_p1        uuid;
  v_p2        uuid;
  v_outsider  uuid;
  v_exchange  uuid;
  v_count     bigint;
begin
  select id into v_aisha from public.profiles where display_name = 'Aisha' order by created_at limit 1;
  select id into v_maya  from public.profiles where display_name = 'Maya'  order by created_at limit 1;
  select id into v_sam   from public.profiles where display_name = 'Sam'   order by created_at limit 1;

  -- Fallback to the fixed UUIDs written by supabase/seed.sql when the display
  -- names were changed on a hosted demo.
  v_aisha := coalesce(v_aisha, '11111111-1111-4111-8111-111111111111');
  v_maya  := coalesce(v_maya,  '22222222-2222-4222-8222-222222222222');
  v_sam   := coalesce(v_sam,   '33333333-3333-4333-8333-333333333333');

  -- Prefer the accepted Aisha <-> Maya exchange from the demo script.
  if v_aisha is not null and v_maya is not null then
    select e.id into v_exchange
    from public.exchanges e
    where e.status = 'accepted'
      and ((e.proposer_id = v_aisha and e.recipient_id = v_maya)
        or (e.proposer_id = v_maya and e.recipient_id = v_aisha))
    order by e.created_at desc
    limit 1;
  end if;

  -- Fallback: any accepted exchange between two different users.
  if v_exchange is null then
    select e.id into v_exchange
    from public.exchanges e
    where e.status = 'accepted' and e.proposer_id <> e.recipient_id
    order by e.created_at desc
    limit 1;
  end if;

  if v_exchange is null then
    raise exception 'Setup: no accepted exchange found. Load the demo data first: scripts/verify-rls.sh --seed';
  end if;

  select e.proposer_id, e.recipient_id into v_p1, v_p2
  from public.exchanges e
  where e.id = v_exchange;

  -- The outsider must not be a participant of the exchange.
  if v_sam is not null and v_sam <> v_p1 and v_sam <> v_p2 then
    v_outsider := v_sam;
  else
    select p.id into v_outsider
    from public.profiles p
    where p.id <> v_p1 and p.id <> v_p2
    order by p.created_at
    limit 1;
  end if;

  if v_outsider is null then
    raise exception 'Setup: need a third account that is not in the exchange. Load the demo data first: scripts/verify-rls.sh --seed';
  end if;

  select count(*) into v_count from public.messages where exchange_id = v_exchange;

  perform set_config('he.p1', v_p1::text, true);
  perform set_config('he.p2', v_p2::text, true);
  perform set_config('he.outsider', v_outsider::text, true);
  perform set_config('he.exchange', v_exchange::text, true);
  perform set_config('he.msg_count', v_count::text, true);

  raise notice 'Setup: participants %, %, outsider %, accepted exchange %, % message(s).',
    v_p1, v_p2, v_outsider, v_exchange, v_count;
end;
$setup$;

-- Build the fixtures as the proposer, so an insert trigger that reads auth.uid()
-- (if one exists) is satisfied. The session user is still the role that owns the
-- tables, so RLS itself does not get in the way here.
do $claims$ begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('he.p1'), 'role', 'authenticated')::text,
    true
  );
end $claims$;

-- ---------------------------------------------------------------------------
-- Setup 2/2: make sure every check has data to look at.
-- ---------------------------------------------------------------------------
do $setup$
declare
  v_p1        uuid := current_setting('he.p1')::uuid;
  v_p2        uuid := current_setting('he.p2')::uuid;
  v_outsider  uuid := current_setting('he.outsider')::uuid;
  v_exchange  uuid := current_setting('he.exchange')::uuid;
  v_proposed  uuid;
  v_paused    uuid;
  v_offer     uuid;
  v_request   uuid;
  v_count     bigint := current_setting('he.msg_count')::bigint;
begin
  -- At least one message in the accepted exchange.
  if v_count = 0 then
    insert into public.messages (exchange_id, sender_id, body)
    values (v_exchange, v_p1, 'RLS check fixture message');
    v_count := 1;
  end if;

  -- A proposed exchange the outsider is NOT part of, for the RPC checks [8].
  select e.id into v_proposed
  from public.exchanges e
  where e.status = 'proposed'
    and e.proposer_id <> v_outsider
    and e.recipient_id <> v_outsider
  order by e.created_at desc
  limit 1;

  if v_proposed is null then
    insert into public.listings
      (owner_id, kind, title, category, tags, availability, session_minutes, delivery_mode, status)
    values
      (v_p1, 'offer', 'RLS check offer', 'coding', array['sql'], 'flexible', 60, 'remote', 'active')
    returning id into v_offer;

    insert into public.listings
      (owner_id, kind, title, category, tags, availability, session_minutes, delivery_mode, status)
    values
      (v_p2, 'request', 'RLS check request', 'coding', array['sql'], 'flexible', 60, 'remote', 'active')
    returning id into v_request;

    insert into public.exchanges (offer_listing_id, request_listing_id, proposer_id, recipient_id)
    values (v_offer, v_request, v_p1, v_p2)
    returning id into v_proposed;
  end if;

  -- A non-active listing owned by a participant, for the discovery check [7].
  select l.id into v_paused
  from public.listings l
  where l.owner_id = v_p1 and l.status <> 'active'
  order by l.created_at desc
  limit 1;

  if v_paused is null then
    insert into public.listings
      (owner_id, kind, title, category, tags, availability, session_minutes, delivery_mode, status)
    values
      (v_p1, 'request', 'RLS check paused listing', 'writing', array['cv'], 'flexible', 30, 'either', 'paused')
    returning id into v_paused;
  end if;

  perform set_config('he.proposed', v_proposed::text, true);
  perform set_config('he.paused_listing', v_paused::text, true);
  perform set_config('he.msg_count', v_count::text, true);
end;
$setup$;

-- ---------------------------------------------------------------------------
-- Checks [1] [2] [4a] [5a] [5b] [5c] [7] [8a] [8b]:
-- a signed-in account that is not a participant.
-- ---------------------------------------------------------------------------
savepoint as_outsider;
do $claims$ begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('he.outsider'), 'role', 'authenticated')::text,
    true
  );
end $claims$;
set local role authenticated;

do $test$
declare
  v_exchange  uuid    := current_setting('he.exchange')::uuid;
  v_proposed  uuid    := current_setting('he.proposed')::uuid;
  v_paused    uuid    := current_setting('he.paused_listing')::uuid;
  v_outsider  uuid    := current_setting('he.outsider')::uuid;
  v_p1        uuid    := current_setting('he.p1')::uuid;
  v_count     bigint;
  v_rows      bigint;
  v_blocked   boolean;
begin
  raise notice '--- identity: third account (authenticated, not a participant)';

  -- [1] cannot read the accepted exchange
  select count(*) into v_count from public.exchanges where id = v_exchange;
  if v_count <> 0 then
    raise exception 'FAIL [1]: a third account can read the accepted exchange (% rows)', v_count;
  end if;

  select count(*) into v_count from public.exchanges where id = v_proposed;
  if v_count <> 0 then
    raise exception 'FAIL [1]: a third account can read a proposed exchange it is not part of (% rows)', v_count;
  end if;
  raise notice 'PASS [1]: third account cannot read another pair''s exchange (accepted or proposed)';

  -- [2] cannot read its messages
  select count(*) into v_count from public.messages where exchange_id = v_exchange;
  if v_count <> 0 then
    raise exception 'FAIL [2]: a third account can read exchange messages (% rows)', v_count;
  end if;
  raise notice 'PASS [2]: third account cannot read the exchange messages';

  -- [4a] cannot insert a message into it
  v_blocked := false;
  begin
    insert into public.messages (exchange_id, sender_id, body)
    values (v_exchange, v_outsider, 'intruder message');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [4a]: a third account inserted a message into another pair''s exchange';
  end if;
  raise notice 'PASS [4a]: third account cannot send a message into the exchange';

  -- [5a] [5b] [5c] cannot change another user's profile, listing or exchange
  update public.profiles set bio = 'tampered by rls check' where id = v_p1;
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL [5a]: a third account updated another user profile (% rows)', v_rows;
  end if;
  raise notice 'PASS [5a]: third account cannot update another user profile';

  update public.listings set title = 'tampered title' where owner_id = v_p1;
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL [5b]: a third account updated another user listing (% rows)', v_rows;
  end if;
  raise notice 'PASS [5b]: third account cannot update another user listing';

  update public.exchanges set status = 'cancelled' where id = v_exchange;
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL [5c]: a third account updated another pair''s exchange (% rows)', v_rows;
  end if;
  raise notice 'PASS [5c]: third account cannot change another pair''s exchange';

  -- [7] discovery view hides non-active listings but still works
  select count(*) into v_count from public.discovery_listings where id = v_paused;
  if v_count <> 0 then
    raise exception 'FAIL [7]: discovery view exposed a paused listing (% rows)', v_count;
  end if;

  select count(*) into v_count from public.discovery_listings;
  if v_count = 0 then
    raise exception 'FAIL [7]: discovery view returned no active listings for a signed-in account';
  end if;
  raise notice 'PASS [7]: discovery view hides the paused listing and returns % active listing(s)', v_count;

  -- [8a] cannot accept a proposed exchange that is not his
  v_blocked := false;
  begin
    perform public.respond_to_exchange(v_proposed, true);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [8a]: a third account accepted a proposed exchange that is not his';
  end if;
  raise notice 'PASS [8a]: third account cannot accept a proposed exchange that is not his';

  -- [8b] cannot cancel an exchange that is not his (status allows cancel here)
  v_blocked := false;
  begin
    perform public.cancel_exchange(v_exchange);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [8b]: a third account cancelled another pair''s accepted exchange';
  end if;
  raise notice 'PASS [8b]: third account cannot cancel an exchange that is not his';
end;
$test$;

rollback to savepoint as_outsider;

-- ---------------------------------------------------------------------------
-- Checks [3a] [3b] [4b] [9a]: the proposer reads and writes as a participant.
-- ---------------------------------------------------------------------------
savepoint as_p1;
do $claims$ begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('he.p1'), 'role', 'authenticated')::text,
    true
  );
end $claims$;
set local role authenticated;

do $test$
declare
  v_exchange  uuid    := current_setting('he.exchange')::uuid;
  v_p1        uuid    := current_setting('he.p1')::uuid;
  v_p2        uuid    := current_setting('he.p2')::uuid;
  v_expected  bigint  := current_setting('he.msg_count')::bigint;
  v_count     bigint;
  v_rows      bigint;
  v_recipient uuid;
  v_status    text;
  v_blocked   boolean;
begin
  raise notice '--- identity: proposer (participant)';

  -- [3a] reads the exchange
  select count(*) into v_count from public.exchanges where id = v_exchange;
  if v_count <> 1 then
    raise exception 'FAIL [3a]: the proposer cannot read their own exchange (% rows)', v_count;
  end if;
  raise notice 'PASS [3a]: the proposer reads the exchange';

  -- [3b] reads all of its messages
  select count(*) into v_count from public.messages where exchange_id = v_exchange;
  if v_count <> v_expected then
    raise exception 'FAIL [3b]: the proposer sees % messages, expected %', v_count, v_expected;
  end if;
  raise notice 'PASS [3b]: the proposer reads all % of the exchange messages', v_expected;

  -- [4b] control check: a participant can send a message while accepted
  v_blocked := false;
  begin
    insert into public.messages (exchange_id, sender_id, body)
    values (v_exchange, v_p1, 'RLS check participant message');
  exception when others then
    v_blocked := true;
  end;
  if v_blocked then
    raise exception 'FAIL [4b]: a participant cannot send a message in their accepted exchange';
  end if;
  raise notice 'PASS [4b]: a participant can send a message in the accepted exchange';

  -- control check: updating your own profile works
  update public.profiles set bio = bio where id = v_p1;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'FAIL [5d]: a user cannot update their own profile (% rows)', v_rows;
  end if;
  raise notice 'PASS [5d]: a user can update their own profile';

  -- [9a] sees the accepted status and the counterpart
  select e.status, e.recipient_id into v_status, v_recipient
  from public.exchanges e where e.id = v_exchange;
  if v_status is distinct from 'accepted' or v_recipient is distinct from v_p2 then
    raise exception 'FAIL [9a]: proposer sees status=% recipient=% (expected accepted / %)',
      v_status, v_recipient, v_p2;
  end if;
  raise notice 'PASS [9a]: proposer sees the accepted exchange and the counterpart';

  -- [10a] cannot forge completed_at on a live exchange
  v_blocked := false;
  begin
    update public.exchanges set completed_at = now() where id = v_exchange;
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [10a]: a participant forged completed_at on a live exchange';
  end if;
  raise notice 'PASS [10a]: completed_at cannot be forged by a participant';

  -- [10b] cannot forge responded_at either
  v_blocked := false;
  begin
    update public.exchanges set responded_at = now() where id = v_exchange;
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [10b]: a participant forged responded_at on an accepted exchange';
  end if;
  raise notice 'PASS [10b]: responded_at cannot be forged by a participant';
end;
$test$;

rollback to savepoint as_p1;

-- ---------------------------------------------------------------------------
-- Checks [3c] [3d] [9b]: the recipient reads as a participant.
-- ---------------------------------------------------------------------------
savepoint as_p2;
do $claims$ begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('he.p2'), 'role', 'authenticated')::text,
    true
  );
end $claims$;
set local role authenticated;

do $test$
declare
  v_exchange  uuid    := current_setting('he.exchange')::uuid;
  v_p1        uuid    := current_setting('he.p1')::uuid;
  v_expected  bigint  := current_setting('he.msg_count')::bigint;
  v_count     bigint;
  v_proposer  uuid;
  v_status    text;
begin
  raise notice '--- identity: recipient (participant)';

  -- [3c] reads the exchange
  select count(*) into v_count from public.exchanges where id = v_exchange;
  if v_count <> 1 then
    raise exception 'FAIL [3c]: the recipient cannot read their own exchange (% rows)', v_count;
  end if;
  raise notice 'PASS [3c]: the recipient reads the exchange';

  -- [3d] reads all of its messages
  select count(*) into v_count from public.messages where exchange_id = v_exchange;
  if v_count <> v_expected then
    raise exception 'FAIL [3d]: the recipient sees % messages, expected %', v_count, v_expected;
  end if;
  raise notice 'PASS [3d]: the recipient reads all % of the exchange messages', v_expected;

  -- [9b] sees the accepted status and the counterpart
  select e.status, e.proposer_id into v_status, v_proposer
  from public.exchanges e where e.id = v_exchange;
  if v_status is distinct from 'accepted' or v_proposer is distinct from v_p1 then
    raise exception 'FAIL [9b]: recipient sees status=% proposer=% (expected accepted / %)',
      v_status, v_proposer, v_p1;
  end if;
  raise notice 'PASS [9b]: recipient sees the accepted exchange and the counterpart';
end;
$test$;

rollback to savepoint as_p2;

-- ---------------------------------------------------------------------------
-- Check [6]: a signed-out visitor (anon) reads nothing.
-- ---------------------------------------------------------------------------
savepoint as_anon;
do $claims$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $claims$;
set local role anon;

do $test$
declare
  v_tables  text[] := array['profiles', 'listings', 'exchanges', 'messages', 'discovery_listings'];
  v_table   text;
  v_count   bigint;
  v_blocked boolean;
begin
  raise notice '--- identity: signed-out visitor (anon)';

  foreach v_table in array v_tables loop
    v_blocked := false;
    begin
      execute format('select count(*) from public.%I', v_table) into v_count;
      v_blocked := (v_count = 0);
    exception when others then
      -- A permission error is also a correct denial.
      v_blocked := true;
      v_count := 0;
    end;

    if not v_blocked then
      raise exception 'FAIL [6]: anon can read public.% (% rows)', v_table, v_count;
    end if;
    raise notice 'PASS [6]: anon cannot read public.%', v_table;
  end loop;
end;
$test$;

rollback to savepoint as_anon;

rollback;

\echo 'All RLS assertions passed.'
