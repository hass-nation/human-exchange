-- Human Exchange — synthetic demo seed (v1)
--
-- Seeds three synthetic accounts and their listings so the demo loop works
-- without any manual setup:
--
--   Aisha  aisha@demo.humanexchange.test  DemoPass123!  proposer
--   Maya   maya@demo.humanexchange.test   DemoPass123!  recipient
--   Sam    sam@demo.humanexchange.test    DemoPass123!  third account (privacy check)
--
-- Contents: 3 profiles, 9 listings (one paused so discovery can prove it is
-- filtered), 2 exchanges (one accepted with chat history, one proposed) and
-- 4 messages on the accepted exchange.
--
-- Idempotent by design: every demo row is deleted by its fixed UUID first, in
-- dependency order, then re-inserted. Re-running the file gives the same state.
-- Deleting the auth users cascades to profiles, listings, exchanges and
-- messages, but exchanges reference listings with ON DELETE RESTRICT, so the
-- dependent rows are removed explicitly before the users.
--
-- All accounts, names and messages are synthetic. Nothing here is real
-- adoption, real student verification, or a real exchange.

begin;

-- 1. Remove the previous demo state, dependency order: messages -> exchanges
--    -> listings -> profiles -> identities -> auth users.
delete from public.messages
where sender_id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
);

delete from public.exchanges
where proposer_id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
)
or recipient_id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
);

delete from public.listings
where owner_id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
);

delete from public.profiles
where id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
);

delete from auth.identities
where user_id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
);

delete from auth.users
where id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
);

-- 2. Auth users. `crypt(..., gen_salt('bf'))` writes a bcrypt hash that GoTrue
--    (Supabase Auth) accepts for email + password sign-in.
insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  created_at,
  updated_at,
  raw_app_meta_data,
  raw_user_meta_data,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-4111-8111-111111111111',
    'authenticated',
    'authenticated',
    'aisha@demo.humanexchange.test',
    crypt('DemoPass123!', gen_salt('bf')),
    now() - interval '9 days',
    now() - interval '9 days',
    now() - interval '9 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('display_name', 'Aisha'),
    '',
    '',
    '',
    ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '22222222-2222-4222-8222-222222222222',
    'authenticated',
    'authenticated',
    'maya@demo.humanexchange.test',
    crypt('DemoPass123!', gen_salt('bf')),
    now() - interval '8 days',
    now() - interval '8 days',
    now() - interval '8 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('display_name', 'Maya'),
    '',
    '',
    '',
    ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '33333333-3333-4333-8333-333333333333',
    'authenticated',
    'authenticated',
    'sam@demo.humanexchange.test',
    crypt('DemoPass123!', gen_salt('bf')),
    now() - interval '4 days',
    now() - interval '4 days',
    now() - interval '4 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('display_name', 'Sam'),
    '',
    '',
    '',
    ''
  );

-- 3. Email identities, needed for GoTrue email/password sign-in.
--    `on conflict do nothing` keeps this safe across GoTrue schema versions
--    (older versions key identities on `id`, newer on `(provider_id, provider)`).
insert into auth.identities (
  id,
  user_id,
  provider_id,
  provider,
  identity_data,
  last_sign_in_at,
  created_at,
  updated_at
)
values
  (
    gen_random_uuid(),
    '11111111-1111-4111-8111-111111111111',
    '11111111-1111-4111-8111-111111111111',
    'email',
    jsonb_build_object(
      'sub', '11111111-1111-4111-8111-111111111111',
      'email', 'aisha@demo.humanexchange.test',
      'email_verified', true
    ),
    now() - interval '9 days',
    now() - interval '9 days',
    now() - interval '9 days'
  ),
  (
    gen_random_uuid(),
    '22222222-2222-4222-8222-222222222222',
    '22222222-2222-4222-8222-222222222222',
    'email',
    jsonb_build_object(
      'sub', '22222222-2222-4222-8222-222222222222',
      'email', 'maya@demo.humanexchange.test',
      'email_verified', true
    ),
    now() - interval '8 days',
    now() - interval '8 days',
    now() - interval '8 days'
  ),
  (
    gen_random_uuid(),
    '33333333-3333-4333-8333-333333333333',
    '33333333-3333-4333-8333-333333333333',
    'email',
    jsonb_build_object(
      'sub', '33333333-3333-4333-8333-333333333333',
      'email', 'sam@demo.humanexchange.test',
      'email_verified', true
    ),
    now() - interval '4 days',
    now() - interval '4 days',
    now() - interval '4 days'
  )
on conflict do nothing;

-- 4. Profiles. The schema creates a profile row when an auth user is inserted;
--    these upserts set the demo display name, bio and preferences on top.
insert into public.profiles (id, display_name, bio, campus_label, remote_preference)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'Aisha',
    'Second-year computer science student. I like getting people past the first scary week of Python.',
    'North Campus',
    'either'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Maya',
    'Final-year design student. I review CVs for friends and want to learn enough Python for data work.',
    'North Campus',
    'either'
  ),
  (
    '33333333-3333-4333-8333-333333333333',
    'Sam',
    'First-year economics student. Happy to explain statistics basics and tidy up data in a spreadsheet.',
    'Riverside Campus',
    'remote'
  )
on conflict (id) do update
set display_name = excluded.display_name,
    bio = excluded.bio,
    campus_label = excluded.campus_label,
    remote_preference = excluded.remote_preference;

-- 5. Listings. Aisha offers Python and wants CV feedback; Maya offers CV
--    feedback and wants Python. That pair is the reciprocal match.
--    L04 is paused on purpose: discovery must not show it.
insert into public.listings (
  id,
  owner_id,
  kind,
  title,
  category,
  tags,
  availability,
  session_minutes,
  delivery_mode,
  status,
  created_at
)
values
  -- Aisha
  (
    'aaaaaaa1-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    'offer',
    'Python',
    'coding',
    array['python', 'debugging', 'beginners'],
    'weekday_evening',
    60,
    'either',
    'active',
    now() - interval '7 days'
  ),
  (
    'aaaaaaa1-0000-4000-8000-000000000002',
    '11111111-1111-4111-8111-111111111111',
    'request',
    'CV feedback',
    'career',
    array['cv', 'internships'],
    'weekend',
    45,
    'remote',
    'active',
    now() - interval '7 days'
  ),
  (
    'aaaaaaa1-0000-4000-8000-000000000003',
    '11111111-1111-4111-8111-111111111111',
    'offer',
    'Study plans that survive exam week',
    'study_skills',
    array['planning', 'exams'],
    'weekday_day',
    30,
    'remote',
    'active',
    now() - interval '6 days'
  ),
  -- Maya
  (
    'bbbbbbb2-0000-4000-8000-000000000001',
    '22222222-2222-4222-8222-222222222222',
    'offer',
    'CV feedback',
    'career',
    array['cv', 'portfolio', 'design'],
    'weekend',
    45,
    'remote',
    'active',
    now() - interval '6 days'
  ),
  (
    'bbbbbbb2-0000-4000-8000-000000000002',
    '22222222-2222-4222-8222-222222222222',
    'request',
    'Python help',
    'coding',
    array['python', 'pandas'],
    'weekday_evening',
    60,
    'remote',
    'active',
    now() - interval '6 days'
  ),
  (
    'bbbbbbb2-0000-4000-8000-000000000003',
    '22222222-2222-4222-8222-222222222222',
    'offer',
    'Figma layout review before you submit',
    'design',
    array['figma', 'layout'],
    'flexible',
    30,
    'remote',
    'active',
    now() - interval '5 days'
  ),
  -- Paused: proves the discovery view filters by status.
  (
    'bbbbbbb2-0000-4000-8000-000000000004',
    '22222222-2222-4222-8222-222222222222',
    'request',
    'Conversational Spanish practice',
    'languages',
    array['spanish', 'conversation'],
    'flexible',
    30,
    'either',
    'paused',
    now() - interval '5 days'
  ),
  -- Sam
  (
    'ccccccc3-0000-4000-8000-000000000001',
    '33333333-3333-4333-8333-333333333333',
    'offer',
    'Statistics and spreadsheet basics',
    'science',
    array['statistics', 'spreadsheets'],
    'weekday_day',
    45,
    'either',
    'active',
    now() - interval '4 days'
  ),
  (
    'ccccccc3-0000-4000-8000-000000000002',
    '33333333-3333-4333-8333-333333333333',
    'request',
    'Proofreading for essays',
    'writing',
    array['proofreading', 'essays'],
    'weekend',
    30,
    'remote',
    'active',
    now() - interval '4 days'
  );

-- 6. Exchanges.
--    E1: Aisha -> Maya, accepted, with chat history (the demo loop).
--    E2: Sam -> Aisha, still proposed. Maya is not a participant, so Maya's
--        inbox must not show it.
insert into public.exchanges (
  id,
  offer_listing_id,
  request_listing_id,
  proposer_id,
  recipient_id,
  status,
  proposer_completed,
  recipient_completed,
  created_at,
  responded_at
)
values
  (
    'ddddddd1-0000-4000-8000-000000000001',
    'aaaaaaa1-0000-4000-8000-000000000001', -- Aisha: Python offer
    'bbbbbbb2-0000-4000-8000-000000000002', -- Maya: Python request
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    'accepted',
    false,
    false,
    now() - interval '2 days',
    now() - interval '2 days' + interval '25 minutes'
  ),
  (
    'ddddddd1-0000-4000-8000-000000000002',
    'ccccccc3-0000-4000-8000-000000000001', -- Sam: statistics offer
    'aaaaaaa1-0000-4000-8000-000000000002', -- Aisha: CV feedback request
    '33333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111',
    'proposed',
    false,
    false,
    now() - interval '1 day',
    null
  );

-- 7. Chat history for the accepted exchange (E1 only; a proposed exchange has
--    no chat yet).
insert into public.messages (id, exchange_id, sender_id, body, created_at)
values
  (
    'eeeeeee1-0000-4000-8000-000000000001',
    'ddddddd1-0000-4000-8000-000000000001',
    '22222222-2222-4222-8222-222222222222',
    'Hi Aisha, thanks for accepting. I have a dataset of survey answers I need to clean up.',
    now() - interval '2 days' + interval '26 minutes'
  ),
  (
    'eeeeeee1-0000-4000-8000-000000000002',
    'ddddddd1-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    'Happy to help. Do you have Python installed, or do you want to use the browser version?',
    now() - interval '2 days' + interval '31 minutes'
  ),
  (
    'eeeeeee1-0000-4000-8000-000000000003',
    'ddddddd1-0000-4000-8000-000000000001',
    '22222222-2222-4222-8222-222222222222',
    'Browser version for now. I can do Thursday 7pm if that works for you.',
    now() - interval '2 days' + interval '54 minutes'
  ),
  (
    'eeeeeee1-0000-4000-8000-000000000004',
    'ddddddd1-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    'Thursday 7pm works. Send me the CV before then and I will write notes on it.',
    now() - interval '2 days' + interval '63 minutes'
  );

commit;
