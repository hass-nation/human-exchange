-- 0003_realtime.sql — Human Exchange realtime delivery
--
-- What this migration does
--   1. Adds public.messages and public.exchanges to the supabase_realtime
--      publication, so Postgres Changes can stream INSERT/UPDATE events.
--   2. Sets REPLICA IDENTITY FULL on public.exchanges so UPDATE events carry the
--      whole row (the chat screen needs the new status) and so Realtime can
--      evaluate the old row as well as the new one. public.messages keeps the
--      default primary-key identity: messages are insert-only.
--   3. Documents the access model in the database itself.
--
-- Access model (important)
--   Delivery uses Realtime Postgres Changes, not broadcast channels. For every
--   subscriber, Supabase Realtime evaluates the SELECT policy of the table
--   under the subscriber's JWT before it sends a row. A third account that
--   subscribes to messages filtered by another exchange's id therefore receives
--   nothing: the RLS policy on public.messages hides those rows from it.
--   The policies live in 0002_rls.sql; this migration never widens access.
--
--   v1 does NOT use private broadcast channels, so no policy is needed on
--   realtime.messages. If a future version moves chat to a broadcast channel,
--   that channel must be private and must add a realtime.messages policy that
--   applies the same participant check. Do not do that without a contract
--   change in docs/CONTRACT.md.
--
-- The statements below are re-runnable: a second `supabase db reset` or a
-- repeated apply does not raise "table is already member of publication".

-- ---------------------------------------------------------------------------
-- 1. Replica identity for row-level UPDATE payloads
-- ---------------------------------------------------------------------------

-- exchanges: UPDATE events (status change, completion flags) must include the
-- full new row. Participant columns are immutable, so visibility of a row never
-- changes mid-exchange; FULL identity only makes the payload richer and lets
-- Realtime compare old and new rows.
alter table public.exchanges replica identity full;

-- messages: insert-only. The default primary-key identity is correct and
-- cheapest; do not change it.
alter table public.messages replica identity default;

-- ---------------------------------------------------------------------------
-- 2. Publication membership
-- ---------------------------------------------------------------------------

do $$
declare
  v_table text;
begin
  -- The publication exists on every Supabase project, but create it when a
  -- bare Postgres instance is used for tests.
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    create publication supabase_realtime;
  end if;

  foreach v_table in array array['messages', 'exchanges']::text[]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
      raise notice 'realtime: added public.% to supabase_realtime', v_table;
    else
      raise notice 'realtime: public.% already published', v_table;
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- 3. Notes for reviewers
-- ---------------------------------------------------------------------------
-- * profiles and listings are intentionally NOT published. Discovery lists are
--   read on load; a match suggestion does not need a live push in v1.
-- * exchanges is published so the recipient sees "accepted" and the other
--   participant sees the exchange move to "completed" without a refresh.
-- * Realtime respects RLS on every change event. There is no server-side path
--   that sends a row to a subscriber who cannot select it.
