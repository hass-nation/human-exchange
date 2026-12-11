-- Human Exchange — synthetic demo seed (v2 contract)
--
-- Three fictional accounts, their listings, one accepted swap with chat history
-- and one pending proposal:
--
--   Aisha  aisha@demo.example  DemoPass123!  proposer of the accepted swap
--   Maya   maya@demo.example   DemoPass123!  recipient of the accepted swap
--   Sam    sam@demo.example    DemoPass123!  third account (privacy check)
--
-- Aisha offers Python and wants CV feedback. Maya offers CV feedback and wants
-- Python help. The seeded exchange links all four of those listings, so the
-- reciprocal match and the accepted swap are both visible on first sign-in.
--
-- The accepted exchange is inserted directly by this seed (no JWT, so
-- auth.uid() is null and the "a client must start proposed" rule does not
-- apply). Both confirmation timestamps stay null, so the status remains
-- `accepted` and the two-party completion step can be demonstrated live.
--
-- All accounts, names and messages are synthetic. Nothing here is real
-- adoption, real student verification, or a real exchange.
--
-- Re-runnable: every demo row is deleted by its fixed UUID in dependency order,
-- then inserted again. The result is identical on every run.

begin;

-- 1. Remove the previous demo state, dependency order:
--    messages -> exchanges -> listings -> profiles -> identities -> auth users.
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

-- 2. Auth users. `crypt(..., gen_salt('bf'))` writes the bcrypt hash GoTrue
--    (Supabase Auth) accepts for email + password sign-in. The demo emails use
--    the reserved .example domain; there is no real mailbox behind them.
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
    'aisha@demo.example',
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
    'maya@demo.example',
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
    'sam@demo.example',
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
      'email', 'aisha@demo.example',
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
      'email', 'maya@demo.example',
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
      'email', 'sam@demo.example',
      'email_verified', true
    ),
    now() - interval '4 days',
    now() - interval '4 days',
    now() - interval '4 days'
  )
on conflict do nothing;

-- 4. Profiles. The schema creates a profile row when an auth user is inserted;
--    these upserts set the demo display name, bio, interests and preferences.
insert into public.profiles (
  id,
  display_name,
  bio,
  campus_label,
  remote_preference,
  interests
)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'Aisha',
    'Second-year computer science student. I like getting people past the first scary week of Python.',
    'North Campus',
    'either',
    array['python', 'study habits', 'open source']
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Maya',
    'Final-year design student. I review CVs for friends and want to learn enough Python for data work.',
    'North Campus',
    'either',
    array['design', 'careers', 'data']
  ),
  (
    '33333333-3333-4333-8333-333333333333',
    'Sam',
    'First-year economics student. Happy to explain statistics basics and tidy up data in a spreadsheet.',
    'Riverside Campus',
    'remote',
    array['statistics', 'writing', 'economics']
  )
on conflict (id) do update
set display_name = excluded.display_name,
    bio = excluded.bio,
    campus_label = excluded.campus_label,
    remote_preference = excluded.remote_preference,
    interests = excluded.interests;

-- 5. Listings.
--    The first four form the reciprocal match and the seeded accepted swap:
--      Aisha offer   aaaaaaa1-...0001  Python
--      Aisha request aaaaaaa1-...0002  CV feedback
--      Maya  offer   bbbbbbb2-...0001  CV feedback
--      Maya  request bbbbbbb2-...0002  Python help
--    The rest give discovery and ranking something to work with. One listing is
--    paused on purpose: discovery must hide it, but its owner and any exchange
--    participant must still be able to read it.
insert into public.listings (
  id,
  owner_id,
  kind,
  title,
  category,
  tags,
  availability_slots,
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
    'Programming',
    array['python', 'debugging'],
    array['weekday-evening'],
    60,
    'either',
    'active',
    now() - interval '9 days'
  ),
  (
    'aaaaaaa1-0000-4000-8000-000000000002',
    '11111111-1111-4111-8111-111111111111',
    'request',
    'CV feedback',
    'Careers',
    array['cv', 'careers'],
    array['weekday-evening', 'weekend'],
    45,
    'remote',
    'active',
    now() - interval '9 days'
  ),
  (
    'aaaaaaa1-0000-4000-8000-000000000003',
    '11111111-1111-4111-8111-111111111111',
    'offer',
    'Study plans',
    'Study skills',
    array['study', 'planning'],
    array['weekday-morning'],
    30,
    'remote',
    'active',
    now() - interval '8 days'
  ),
  (
    'aaaaaaa1-0000-4000-8000-000000000004',
    '11111111-1111-4111-8111-111111111111',
    'request',
    'Essay structure',
    'Writing',
    array['essays', 'writing'],
    array['weekend'],
    30,
    'remote',
    'active',
    now() - interval '8 days'
  ),
  -- Maya
  (
    'bbbbbbb2-0000-4000-8000-000000000001',
    '22222222-2222-4222-8222-222222222222',
    'offer',
    'CV feedback',
    'Careers',
    array['cv', 'portfolio'],
    array['weekday-evening', 'weekend'],
    45,
    'remote',
    'active',
    now() - interval '8 days'
  ),
  (
    'bbbbbbb2-0000-4000-8000-000000000002',
    '22222222-2222-4222-8222-222222222222',
    'request',
    'Python help',
    'Programming',
    array['python', 'data'],
    array['weekday-evening'],
    60,
    'either',
    'active',
    now() - interval '8 days'
  ),
  (
    'bbbbbbb2-0000-4000-8000-000000000003',
    '22222222-2222-4222-8222-222222222222',
    'offer',
    'Figma review',
    'Design',
    array['figma', 'layout'],
    array['weekend'],
    30,
    'remote',
    'active',
    now() - interval '7 days'
  ),
  (
    'bbbbbbb2-0000-4000-8000-000000000004',
    '22222222-2222-4222-8222-222222222222',
    'request',
    'Spanish practice',
    'Languages',
    array['spanish'],
    array['weekday-afternoon'],
    30,
    'either',
    'paused',
    now() - interval '7 days'
  ),
  -- Sam
  (
    'ccccccc3-0000-4000-8000-000000000001',
    '33333333-3333-4333-8333-333333333333',
    'offer',
    'Statistics',
    'Maths',
    array['statistics', 'spreadsheets'],
    array['weekday-afternoon'],
    45,
    'either',
    'active',
    now() - interval '4 days'
  ),
  (
    'ccccccc3-0000-4000-8000-000000000002',
    '33333333-3333-4333-8333-333333333333',
    'request',
    'Proofreading',
    'Writing',
    array['proofreading', 'essays'],
    array['weekend'],
    30,
    'remote',
    'active',
    now() - interval '4 days'
  );

-- 6. Exchanges.
--    E1: Aisha -> Maya, accepted, with chat history (the demo loop). Both
--        confirmation timestamps stay null so status is still `accepted`.
--    E2: Sam -> Aisha, proposed. Sam is not a participant in E1 and Maya is not
--        a participant in E2, so each is invisible to the other.
insert into public.exchanges (
  id,
  proposer_id,
  recipient_id,
  proposer_offer_listing_id,
  proposer_request_listing_id,
  recipient_offer_listing_id,
  recipient_request_listing_id,
  status,
  proposer_confirmed_at,
  recipient_confirmed_at,
  created_at,
  updated_at
)
values
  (
    'ddddddd1-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    'aaaaaaa1-0000-4000-8000-000000000001', -- Aisha: Python offer
    'aaaaaaa1-0000-4000-8000-000000000002', -- Aisha: CV feedback request
    'bbbbbbb2-0000-4000-8000-000000000001', -- Maya: CV feedback offer
    'bbbbbbb2-0000-4000-8000-000000000002', -- Maya: Python help request
    'accepted',
    null,
    null,
    now() - interval '2 days',
    now() - interval '2 days' + interval '25 minutes'
  ),
  (
    'ddddddd1-0000-4000-8000-000000000002',
    '33333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111',
    'ccccccc3-0000-4000-8000-000000000001', -- Sam: Statistics offer
    'ccccccc3-0000-4000-8000-000000000002', -- Sam: Proofreading request
    'aaaaaaa1-0000-4000-8000-000000000003', -- Aisha: Study plans offer
    'aaaaaaa1-0000-4000-8000-000000000004', -- Aisha: Essay structure request
    'proposed',
    null,
    null,
    now() - interval '1 day',
    now() - interval '1 day'
  );

-- 7. Chat history for the accepted exchange. A proposed exchange has no chat.
insert into public.messages (id, exchange_id, sender_id, body, created_at)
values
  (
    'eeeeeee1-0000-4000-8000-000000000001',
    'ddddddd1-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    'Hi Maya, thanks for accepting. Wednesdays after 6 work for me. What do you want to cover first?',
    now() - interval '2 days' + interval '26 minutes'
  ),
  (
    'eeeeeee1-0000-4000-8000-000000000002',
    'ddddddd1-0000-4000-8000-000000000001',
    '22222222-2222-4222-8222-222222222222',
    'Wednesdays are good. I have a survey dataset I need to clean up, so pandas basics would help.',
    now() - interval '2 days' + interval '31 minutes'
  ),
  (
    'eeeeeee1-0000-4000-8000-000000000003',
    'ddddddd1-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    'Easy. Send me the file before we meet and I will look at the columns. Can you review my CV in return?',
    now() - interval '2 days' + interval '40 minutes'
  ),
  (
    'eeeeeee1-0000-4000-8000-000000000004',
    'ddddddd1-0000-4000-8000-000000000001',
    '22222222-2222-4222-8222-222222222222',
    'Yes, send the CV over too. I will mark it up before Wednesday.',
    now() - interval '2 days' + interval '44 minutes'
  );

commit;
