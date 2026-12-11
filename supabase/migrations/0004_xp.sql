-- Public XP: per-student activity totals for the game layer.
--
-- Students cannot read each other's exchanges (RLS), so a public XP score
-- needs these counts from the server. Both functions return totals only:
-- never who a student swapped with, which listings, or any message.
-- The XP formula itself lives in the frontend (src/lib/game.ts) so it can
-- change without a migration; these functions only count.
--
-- What becomes visible to any signed-in student: how many swaps another
-- student has completed or has in progress, how many listings they have
-- open, and how many different categories they have taught in a completed
-- swap. The team chose a public score; remove the grant below to make it
-- private again.

create or replace function public.xp_stats(p_ids uuid[])
returns table (
  profile_id          uuid,
  completed_swaps     integer,
  active_swaps        integer,
  active_listings     integer,
  taught_categories   integer,
  profile_complete    boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    p.id,
    (select count(*) from public.exchanges e
      where e.status = 'completed' and p.id in (e.proposer_id, e.recipient_id))::integer,
    (select count(*) from public.exchanges e
      where e.status = 'accepted' and p.id in (e.proposer_id, e.recipient_id))::integer,
    (select count(*) from public.listings l
      where l.owner_id = p.id and l.status = 'active')::integer,
    (select count(distinct lower(btrim(l.category)))
       from public.exchanges e
       join public.listings l
         on l.id = case when e.proposer_id = p.id
                        then e.proposer_offer_listing_id
                        else e.recipient_offer_listing_id end
      where e.status = 'completed' and p.id in (e.proposer_id, e.recipient_id))::integer,
    (char_length(btrim(p.bio)) > 0 and cardinality(p.interests) > 0)
  from public.profiles p
  where p.id = any (p_ids[1:200])
$$;

-- Campus-wide totals for community goals. Counts only.
create or replace function public.community_stats()
returns table (
  swaps_completed_total   integer,
  swaps_completed_week    integer,
  swaps_accepted_open     integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    (select count(*) from public.exchanges where status = 'completed')::integer,
    (select count(*) from public.exchanges
      where status = 'completed' and updated_at >= now() - interval '7 days')::integer,
    (select count(*) from public.exchanges where status = 'accepted')::integer
$$;

revoke all on function public.xp_stats(uuid[]) from public, anon;
revoke all on function public.community_stats() from public, anon;
grant execute on function public.xp_stats(uuid[]) to authenticated, service_role;
grant execute on function public.community_stats() to authenticated, service_role;
