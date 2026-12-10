-- Human Exchange — Row Level Security privacy checks (contract v2)
--
-- Run through scripts/verify-rls.sh, or directly:
--   psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f tests/rls_check.sql
--
-- Needs the demo accounts from supabase/seed.sql (Aisha, Maya, Sam). The file
-- builds its own listings and exchanges inside ONE transaction that is always
-- rolled back, so it does not depend on the seed's listing ids and never
-- changes the database.
--
-- Connect as the project's `postgres` user: the script switches identity with
-- SET LOCAL ROLE and request.jwt.claims. Never run it as service_role: that
-- role bypasses RLS and every check would be meaningless.
--
-- Each check raises 'FAIL [n]: ...' on the first broken rule, so psql stops with
-- a nonzero exit status. Passing checks print 'PASS [n]: ...'.
--
-- Assertions:
--   [1]  a third account cannot read another pair's exchange
--   [2]  a third account cannot read its messages
--   [3]  both participants read the exchange and all four of its messages
--   [3b] a participant reads all four listings of the exchange, including a
--        paused one; a third account cannot read that paused listing
--   [4]  a third account cannot message; a participant can while accepted
--   [5]  nobody can update another user's profile, listing or exchange
--   [6]  anon reads nothing (profiles, listings, exchanges, messages, view)
--   [7]  discovery hides paused listings and returns active ones
--   [8]  a third account cannot accept or cancel another pair's exchange
--   [9]  invalid quartets and self-exchanges are rejected
--   [10] completion: only your own confirmation, never before both exist;
--        both confirmations move the exchange to completed
--   [11] a duplicate live quartet is rejected with 23505
--   [12] a new auth user gets a profile row automatically

\set ON_ERROR_STOP on
\pset pager off
\echo 'Human Exchange — RLS privacy checks v2 (single transaction, rolled back)'

begin;

-- ---------------------------------------------------------------------------
-- Setup 1/3: resolve the demo identities (session user, before any role switch).
-- ---------------------------------------------------------------------------
do $setup$
declare
  v_aisha uuid;
  v_maya  uuid;
  v_sam   uuid;
begin
  select id into v_aisha from public.profiles where display_name = 'Aisha' order by created_at limit 1;
  select id into v_maya  from public.profiles where display_name = 'Maya'  order by created_at limit 1;
  select id into v_sam   from public.profiles where display_name = 'Sam'   order by created_at limit 1;

  -- Fallback to the fixed UUIDs written by supabase/seed.sql.
  v_aisha := coalesce(v_aisha, '11111111-1111-4111-8111-111111111111');
  v_maya  := coalesce(v_maya,  '22222222-2222-4222-8222-222222222222');
  v_sam   := coalesce(v_sam,   '33333333-3333-4333-8333-333333333333');

  if not exists (select 1 from public.profiles where id = v_aisha)
     or not exists (select 1 from public.profiles where id = v_maya)
     or not exists (select 1 from public.profiles where id = v_sam) then
    raise exception 'Setup: demo profiles are missing. Load supabase/seed.sql first: scripts/verify-rls.sh --seed';
  end if;

  if v_aisha = v_maya or v_aisha = v_sam or v_maya = v_sam then
    raise exception 'Setup: Aisha, Maya and Sam must be three different accounts';
  end if;

  perform set_config('he.aisha', v_aisha::text, true);
  perform set_config('he.maya',  v_maya::text,  true);
  perform set_config('he.sam',   v_sam::text,   true);
  raise notice 'Setup: Aisha=%, Maya=%, Sam=%', v_aisha, v_maya, v_sam;
end;
$setup$;

-- ---------------------------------------------------------------------------
-- Setup 2/3: build the fixtures as the session user. No JWT, so the exchange
-- trigger takes its trusted server-side path and allows the accepted status.
-- Fixed UUIDs keep the checks readable.
-- ---------------------------------------------------------------------------
do $fixtures$
declare
  v_aisha uuid := current_setting('he.aisha')::uuid;
  v_maya  uuid := current_setting('he.maya')::uuid;
  v_sam   uuid := current_setting('he.sam')::uuid;
begin
  -- Start clean if an earlier run left fixtures behind.
  delete from public.messages where exchange_id in (
    'f000000a-0000-4000-8000-00000000000a',
    'f000000b-0000-4000-8000-00000000000b');
  delete from public.exchanges where id in (
    'f000000a-0000-4000-8000-00000000000a',
    'f000000b-0000-4000-8000-00000000000b');
  delete from public.listings where id in (
    'f0000001-0000-4000-8000-000000000001',
    'f0000002-0000-4000-8000-000000000002',
    'f0000003-0000-4000-8000-000000000003',
    'f0000004-0000-4000-8000-000000000004',
    'f0000005-0000-4000-8000-000000000005',
    'f0000006-0000-4000-8000-000000000006');

  -- Four active listings for Aisha <-> Maya, plus two for the Sam proposal.
  insert into public.listings
    (id, owner_id, kind, title, category, tags, availability_slots,
     session_minutes, delivery_mode, status)
  values
    ('f0000001-0000-4000-8000-000000000001', v_aisha, 'offer', 'Python', 'Programming',
     array['python'], array['weekday-evening'], 60, 'either', 'active'),
    ('f0000002-0000-4000-8000-000000000002', v_aisha, 'request', 'CV feedback', 'Careers',
     array['cv'], array['weekday-evening'], 45, 'remote', 'active'),
    ('f0000003-0000-4000-8000-000000000003', v_maya, 'offer', 'CV feedback', 'Careers',
     array['cv'], array['weekday-evening'], 45, 'either', 'active'),
    ('f0000004-0000-4000-8000-000000000004', v_maya, 'request', 'Python help', 'Programming',
     array['python'], array['weekday-evening'], 60, 'remote', 'active'),
    ('f0000005-0000-4000-8000-000000000005', v_sam, 'offer', 'Statistics', 'Maths',
     array['statistics'], array['weekend'], 30, 'either', 'active'),
    ('f0000006-0000-4000-8000-000000000006', v_sam, 'request', 'Proofreading', 'Writing',
     array['proofreading'], array['weekend'], 30, 'remote', 'active');

  -- The accepted exchange used by the privacy checks.
  insert into public.exchanges
    (id, proposer_id, recipient_id,
     proposer_offer_listing_id, proposer_request_listing_id,
     recipient_offer_listing_id, recipient_request_listing_id,
     status)
  values
    ('f000000a-0000-4000-8000-00000000000a', v_aisha, v_maya,
     'f0000001-0000-4000-8000-000000000001',
     'f0000002-0000-4000-8000-000000000002',
     'f0000003-0000-4000-8000-000000000003',
     'f0000004-0000-4000-8000-000000000004',
     'accepted');

  -- Four messages: two from each side.
  insert into public.messages (id, exchange_id, sender_id, body, created_at)
  values
    ('f0000011-0000-4000-8000-000000000011', 'f000000a-0000-4000-8000-00000000000a', v_maya,
     'Fixture message 1', now() - interval '4 minutes'),
    ('f0000012-0000-4000-8000-000000000012', 'f000000a-0000-4000-8000-00000000000a', v_aisha,
     'Fixture message 2', now() - interval '3 minutes'),
    ('f0000013-0000-4000-8000-000000000013', 'f000000a-0000-4000-8000-00000000000a', v_maya,
     'Fixture message 3', now() - interval '2 minutes'),
    ('f0000014-0000-4000-8000-000000000014', 'f000000a-0000-4000-8000-00000000000a', v_aisha,
     'Fixture message 4', now() - interval '1 minute');

  -- Sam's own proposal to Aisha: proves the third account is not locked out.
  insert into public.exchanges
    (id, proposer_id, recipient_id,
     proposer_offer_listing_id, proposer_request_listing_id,
     recipient_offer_listing_id, recipient_request_listing_id,
     status)
  values
    ('f000000b-0000-4000-8000-00000000000b', v_sam, v_aisha,
     'f0000005-0000-4000-8000-000000000005',
     'f0000006-0000-4000-8000-000000000006',
     'f0000001-0000-4000-8000-000000000001',
     'f0000002-0000-4000-8000-000000000002',
     'proposed');

  -- Pause one listing that the accepted exchange references. Both participants
  -- must still read it; a third account must not.
  update public.listings
     set status = 'paused'
   where id = 'f0000004-0000-4000-8000-000000000004';

  perform set_config('he.exchange', 'f000000a-0000-4000-8000-00000000000a', true);
  perform set_config('he.paused_listing', 'f0000004-0000-4000-8000-000000000004', true);
  raise notice 'Setup: fixtures ready (accepted exchange, 4 messages, 1 paused listing).';
end;
$fixtures$;

-- ---------------------------------------------------------------------------
-- Check [12]: a new auth user gets a profile row automatically.
-- Runs before the role switches, as the session user.
-- ---------------------------------------------------------------------------
savepoint as_new_user;
do $test$
declare
  v_id      uuid := gen_random_uuid();
  v_profile uuid;
begin
  insert into auth.users
    (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
     created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
     confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
     'rls-check-' || v_id || '@demo.example', crypt('DemoPass123!', gen_salt('bf')),
     now(), now(), now(), '{"provider":"email","providers":["email"]}'::jsonb,
     '{}'::jsonb, '', '', '', '');

  select id into v_profile from public.profiles where id = v_id;
  if v_profile is null then
    raise exception 'FAIL [12]: a new auth user did not get a profile row';
  end if;
  raise notice 'PASS [12]: a new auth user gets a profile row automatically';
end;
$test$;
rollback to savepoint as_new_user;

-- ---------------------------------------------------------------------------
-- Check [1] [2]: the third account cannot read the exchange or its messages.
-- ---------------------------------------------------------------------------
savepoint as_sam;
do $claims$ begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('he.sam'), 'role', 'authenticated')::text, true);
end $claims$;
set local role authenticated;

do $test$
declare
  v_exchange uuid := current_setting('he.exchange')::uuid;
  v_count    bigint;
begin
  raise notice '--- identity: third account (Sam)';

  select count(*) into v_count from public.exchanges where id = v_exchange;
  if v_count <> 0 then
    raise exception 'FAIL [1]: a third account can read another pair''s exchange (% rows)', v_count;
  end if;
  raise notice 'PASS [1]: a third account cannot read another pair''s exchange';

  select count(*) into v_count from public.messages where exchange_id = v_exchange;
  if v_count <> 0 then
    raise exception 'FAIL [2]: a third account can read the exchange messages (% rows)', v_count;
  end if;
  raise notice 'PASS [2]: a third account cannot read the exchange messages';
end;
$test$;

rollback to savepoint as_sam;

-- ---------------------------------------------------------------------------
-- Check [8]: the third account cannot accept or cancel that exchange.
-- The rows are invisible to him, so the update affects zero rows.
-- ---------------------------------------------------------------------------
savepoint as_sam_rpc;
do $claims$ begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('he.sam'), 'role', 'authenticated')::text, true);
end $claims$;
set local role authenticated;

do $test$
declare
  v_exchange uuid := current_setting('he.exchange')::uuid;
  v_rows     bigint;
begin
  update public.exchanges set status = 'accepted' where id = v_exchange;
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL [8a]: a third account accepted another pair''s exchange';
  end if;

  update public.exchanges set status = 'cancelled' where id = v_exchange;
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL [8b]: a third account cancelled another pair''s exchange';
  end if;
  raise notice 'PASS [8]: a third account cannot accept or cancel another pair''s exchange';
end;
$test$;

rollback to savepoint as_sam_rpc;

-- ---------------------------------------------------------------------------
-- Check [3] [3b] [4] [5] [10]: the proposer acts as a participant.
-- ---------------------------------------------------------------------------
savepoint as_aisha;
do $claims$ begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('he.aisha'), 'role', 'authenticated')::text, true);
end $claims$;
set local role authenticated;

do $test$
declare
  v_exchange   uuid   := current_setting('he.exchange')::uuid;
  v_paused     uuid   := current_setting('he.paused_listing')::uuid;
  v_maya       uuid   := current_setting('he.maya')::uuid;
  v_aisha      uuid   := current_setting('he.aisha')::uuid;
  v_count      bigint;
  v_rows       bigint;
  v_status     text;
  v_blocked    boolean;
begin
  raise notice '--- identity: proposer (Aisha)';

  -- [3] reads the exchange and its four messages
  select count(*) into v_count from public.exchanges where id = v_exchange;
  if v_count <> 1 then
    raise exception 'FAIL [3a]: the proposer cannot read the exchange (% rows)', v_count;
  end if;

  select count(*) into v_count from public.messages where exchange_id = v_exchange;
  if v_count <> 4 then
    raise exception 'FAIL [3b]: the proposer reads % messages, expected 4', v_count;
  end if;
  raise notice 'PASS [3]: the proposer reads the exchange and all four messages';

  -- [3b] reads all four listings of the exchange, including the paused one
  select count(*) into v_count
  from public.listings
  where id in (
    'f0000001-0000-4000-8000-000000000001',
    'f0000002-0000-4000-8000-000000000002',
    'f0000003-0000-4000-8000-000000000003',
    v_paused);
  if v_count <> 4 then
    raise exception 'FAIL [3c]: the proposer reads % of the 4 exchange listings, expected 4', v_count;
  end if;
  raise notice 'PASS [3b]: the proposer reads all four exchange listings, including the paused one';

  -- [4] can send a message while accepted
  v_blocked := false;
  begin
    insert into public.messages (exchange_id, sender_id, body)
    values (v_exchange, v_aisha, 'RLS check participant message');
  exception when others then
    v_blocked := true;
  end;
  if v_blocked then
    raise exception 'FAIL [4b]: a participant cannot message an accepted exchange';
  end if;
  raise notice 'PASS [4]: a participant can message the accepted exchange';

  -- [5] cannot update another profile or listing, and cannot touch the
  -- other participant's confirmation column, or complete before both exist.
  update public.profiles set bio = 'forged' where id = v_maya;
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL [5a]: a user can update another profile';
  end if;

  update public.listings set title = 'forged' where id = 'f0000003-0000-4000-8000-000000000003';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FAIL [5b]: a user can update another user''s listing';
  end if;

  v_blocked := false;
  begin
    update public.exchanges
       set recipient_confirmed_at = now()
     where id = v_exchange;
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [10a]: the proposer set the recipient confirmation timestamp';
  end if;

  v_blocked := false;
  begin
    update public.exchanges set status = 'completed' where id = v_exchange;
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [10b]: the exchange completed before both confirmations existed';
  end if;

  -- own confirmation is allowed
  update public.exchanges set proposer_confirmed_at = now() where id = v_exchange;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'FAIL [10c]: the proposer cannot record their own confirmation (% rows)', v_rows;
  end if;
  raise notice 'PASS [10]: only your own confirmation is allowed, and only while accepted';

  raise notice 'PASS [5]: a user cannot update another profile or listing';
end;
$test$;

rollback to savepoint as_aisha;

-- ---------------------------------------------------------------------------
-- Check [3] (recipient) [10]: Maya reads, and both confirmations complete it.
-- ---------------------------------------------------------------------------
savepoint as_maya;
do $claims$ begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('he.maya'), 'role', 'authenticated')::text, true);
end $claims$;
set local role authenticated;

do $test$
declare
  v_exchange uuid   := current_setting('he.exchange')::uuid;
  v_count    bigint;
  v_rows     bigint;
  v_status   text;
begin
  raise notice '--- identity: recipient (Maya)';

  select count(*) into v_count from public.exchanges where id = v_exchange;
  if v_count <> 1 then
    raise exception 'FAIL [3d]: the recipient cannot read the exchange (% rows)', v_count;
  end if;

  select count(*) into v_count from public.messages where exchange_id = v_exchange;
  if v_count <> 4 then
    raise exception 'FAIL [3e]: the recipient reads % messages, expected 4', v_count;
  end if;

  select count(*) into v_count
  from public.listings
  where id = current_setting('he.paused_listing')::uuid;
  if v_count <> 1 then
    raise exception 'FAIL [3f]: the recipient cannot read the paused listing in their exchange';
  end if;
  raise notice 'PASS [3]: the recipient reads the exchange, its messages and all four listings';

  -- first confirmation: still accepted
  update public.exchanges set recipient_confirmed_at = now() where id = v_exchange;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'FAIL [10d]: the recipient cannot record their own confirmation (% rows)', v_rows;
  end if;
  select status into v_status from public.exchanges where id = v_exchange;
  if v_status <> 'accepted' then
    raise exception 'FAIL [10e]: the status became % after one confirmation', v_status;
  end if;

  -- now the proposer confirms, in the same block, and the trigger must complete.
  -- (The role stays authenticated; only the JWT subject changes.)
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('he.aisha'), 'role', 'authenticated')::text, true);
  update public.exchanges set proposer_confirmed_at = now() where id = v_exchange;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'FAIL [10f]: the proposer cannot record their own confirmation (% rows)', v_rows;
  end if;

  select status into v_status from public.exchanges where id = v_exchange;
  if v_status <> 'completed' then
    raise exception 'FAIL [10g]: both confirmations left the status as %, expected completed', v_status;
  end if;
  raise notice 'PASS [10]: both confirmations move the exchange to completed';

  raise notice 'PASS [3]: recipient checks done';
end;
$test$;

rollback to savepoint as_maya;

-- ---------------------------------------------------------------------------
-- Check [3b] (negative) and [7]: a third account cannot read the paused
-- listing, and discovery hides paused listings but returns active ones.
-- ---------------------------------------------------------------------------
savepoint as_sam_discovery;
do $claims$ begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('he.sam'), 'role', 'authenticated')::text, true);
end $claims$;
set local role authenticated;

do $test$
declare
  v_paused  uuid    := current_setting('he.paused_listing')::uuid;
  v_count   bigint;
  v_blocked boolean := false;
begin
  select count(*) into v_count from public.listings where id = v_paused;
  if v_count <> 0 then
    raise exception 'FAIL [3g]: a third account can read a paused listing from another exchange';
  end if;

  select count(*) into v_count from public.discovery_listings where id = v_paused;
  if v_count <> 0 then
    raise exception 'FAIL [7a]: discovery shows a paused listing';
  end if;

  select count(*) into v_count
  from public.discovery_listings
  where id = 'f0000001-0000-4000-8000-000000000001';
  if v_count <> 1 then
    raise exception 'FAIL [7b]: discovery does not show an active listing';
  end if;
  raise notice 'PASS [7]: discovery hides paused listings and returns active ones';
  raise notice 'PASS [3b]: a third account cannot read the paused listing';

  -- [4a] cannot message someone else's exchange
  v_blocked := false;
  begin
    insert into public.messages (exchange_id, sender_id, body)
    values (current_setting('he.exchange')::uuid, current_setting('he.sam')::uuid, 'intrusion');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [4a]: a third account sent a message into the exchange';
  end if;
  raise notice 'PASS [4]: a third account cannot message another pair''s exchange';
end;
$test$;

rollback to savepoint as_sam_discovery;

-- ---------------------------------------------------------------------------
-- Check [9]: invalid quartets and self-exchanges are rejected for a client.
-- ---------------------------------------------------------------------------
savepoint as_sam_invalid;
do $claims$ begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('he.sam'), 'role', 'authenticated')::text, true);
end $claims$;
set local role authenticated;

do $test$
declare
  v_aisha uuid := current_setting('he.aisha')::uuid;
  v_sam   uuid := current_setting('he.sam')::uuid;
  v_ok    boolean;
begin
  -- wrong owner: Sam names Aisha's offer as his own
  v_ok := false;
  begin
    insert into public.exchanges
      (proposer_id, recipient_id,
       proposer_offer_listing_id, proposer_request_listing_id,
       recipient_offer_listing_id, recipient_request_listing_id)
    values (v_sam, v_aisha,
            'f0000001-0000-4000-8000-000000000001',
            'f0000006-0000-4000-8000-000000000006',
            'f0000003-0000-4000-8000-000000000003',
            'f0000002-0000-4000-8000-000000000002');
  exception when others then
    v_ok := true;
  end;
  if not v_ok then
    raise exception 'FAIL [9a]: a client proposed an exchange with a listing it does not own';
  end if;

  -- wrong kind: Sam puts his offer in the request slot
  v_ok := false;
  begin
    insert into public.exchanges
      (proposer_id, recipient_id,
       proposer_offer_listing_id, proposer_request_listing_id,
       recipient_offer_listing_id, recipient_request_listing_id)
    values (v_sam, v_aisha,
            'f0000005-0000-4000-8000-000000000005',
            'f0000005-0000-4000-8000-000000000005',
            'f0000003-0000-4000-8000-000000000003',
            'f0000002-0000-4000-8000-000000000002');
  exception when others then
    v_ok := true;
  end;
  if not v_ok then
    raise exception 'FAIL [9b]: a client proposed an exchange with a wrong-kind listing';
  end if;

  -- self exchange
  v_ok := false;
  begin
    insert into public.exchanges
      (proposer_id, recipient_id,
       proposer_offer_listing_id, proposer_request_listing_id,
       recipient_offer_listing_id, recipient_request_listing_id)
    values (v_sam, v_sam,
            'f0000005-0000-4000-8000-000000000005',
            'f0000006-0000-4000-8000-000000000006',
            'f0000005-0000-4000-8000-000000000005',
            'f0000006-0000-4000-8000-000000000006');
  exception when others then
    v_ok := true;
  end;
  if not v_ok then
    raise exception 'FAIL [9c]: a client proposed an exchange with themselves';
  end if;

  raise notice 'PASS [9]: invalid quartets and self-exchanges are rejected';
end;
$test$;

rollback to savepoint as_sam_invalid;

-- ---------------------------------------------------------------------------
-- Check [11]: a duplicate live quartet is rejected with 23505.
-- ---------------------------------------------------------------------------
savepoint as_duplicate;
do $claims$ begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('he.sam'), 'role', 'authenticated')::text, true);
end $claims$;
set local role authenticated;

do $test$
declare
  v_ok    boolean := false;
  v_state text;
begin
  -- Sam repeats his own live proposal over the same four active listings.
  begin
    insert into public.exchanges
      (proposer_id, recipient_id,
       proposer_offer_listing_id, proposer_request_listing_id,
       recipient_offer_listing_id, recipient_request_listing_id)
    values (current_setting('he.sam')::uuid, current_setting('he.aisha')::uuid,
            'f0000005-0000-4000-8000-000000000005',
            'f0000006-0000-4000-8000-000000000006',
            'f0000001-0000-4000-8000-000000000001',
            'f0000002-0000-4000-8000-000000000002');
  exception when unique_violation then
    v_ok := true;
    get stacked diagnostics v_state = returned_sqlstate;
  end;

  if not v_ok then
    raise exception 'FAIL [11]: a second live exchange for the same quartet was accepted';
  end if;
  if v_state <> '23505' then
    raise exception 'FAIL [11]: duplicate quartet raised % instead of 23505', v_state;
  end if;
  raise notice 'PASS [11]: a duplicate live quartet is rejected with 23505';
end;
$test$;

rollback to savepoint as_duplicate;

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
  v_objects text[] := array['profiles', 'listings', 'exchanges', 'messages', 'discovery_listings'];
  v_object  text;
  v_count   bigint;
  v_blocked boolean;
begin
  raise notice '--- identity: signed-out visitor (anon)';

  foreach v_object in array v_objects loop
    v_blocked := false;
    begin
      execute format('select count(*) from public.%I', v_object) into v_count;
      v_blocked := (v_count = 0);
    exception when others then
      v_blocked := true;   -- a permission error is also a correct denial
    end;

    if not v_blocked then
      raise exception 'FAIL [6]: anon can read public.% (% rows)', v_object, v_count;
    end if;
  end loop;
  raise notice 'PASS [6]: anon cannot read profiles, listings, exchanges, messages or discovery';
end;
$test$;

rollback to savepoint as_anon;

rollback;

\echo 'All RLS assertions passed.'
