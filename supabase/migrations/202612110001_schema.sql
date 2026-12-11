create schema mpl_private;
revoke all on schema mpl_private from public;
grant usage on schema mpl_private to anon, authenticated;

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (btrim(name) <> ''),
  starts_on date not null,
  ends_on date not null,
  time_zone text not null default 'Asia/Kolkata',
  published boolean not null default false,
  revision bigint not null default 0,
  check (ends_on >= starts_on)
);

create table public.sports (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  code text not null check (code in ('carrom','tt','chess','cricket')),
  name text not null check (btrim(name) <> ''),
  format_label text not null check (btrim(format_label) <> ''),
  rules text not null default '',
  unique (season_id, code),
  unique (season_id, id)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (btrim(name) <> ''),
  color_label text not null check (btrim(color_label) <> ''),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  display_order integer not null default 0,
  unique (season_id, slug),
  unique (season_id, id)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  name text not null check (btrim(name) <> ''),
  unique (season_id, id)
);
create unique index players_season_name on public.players (season_id, lower(btrim(name)));

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  player_id uuid not null,
  team_id uuid not null,
  foreign key (season_id, player_id) references public.players (season_id, id),
  foreign key (season_id, team_id) references public.teams (season_id, id),
  unique (season_id, player_id),
  unique (season_id, team_id, player_id)
);
create index team_members_by_team on public.team_members (season_id, team_id);

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  sport_id uuid not null,
  team_id uuid not null,
  label text check (btrim(label) <> ''),
  foreign key (season_id, sport_id) references public.sports (season_id, id),
  foreign key (season_id, team_id) references public.teams (season_id, id),
  unique (season_id, sport_id, id),
  unique (season_id, sport_id, team_id, id)
);
create index entries_by_team on public.entries (season_id, team_id);

create table public.entry_members (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  sport_id uuid not null,
  team_id uuid not null,
  entry_id uuid not null,
  player_id uuid not null,
  position integer not null check (position > 0),
  tier text check (tier in ('A','I','B')),
  foreign key (season_id, sport_id, team_id, entry_id)
    references public.entries (season_id, sport_id, team_id, id) on delete cascade,
  foreign key (season_id, team_id, player_id)
    references public.team_members (season_id, team_id, player_id),
  unique (season_id, sport_id, player_id),
  unique (season_id, sport_id, team_id, entry_id, position)
);

create table public.pools (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  sport_id uuid not null,
  name text not null check (btrim(name) <> ''),
  qualify_count integer not null default 0 check (qualify_count >= 0),
  qualification_ready boolean not null default false,
  tiebreakers text[] not null default '{}' check (
    array_position(tiebreakers, null) is null and
    tiebreakers <@ array['won','net_score','score_for']
  ),
  foreign key (season_id, sport_id) references public.sports (season_id, id),
  unique (season_id, sport_id, name),
  unique (season_id, sport_id, id)
);

create table public.pool_entries (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  sport_id uuid not null,
  pool_id uuid not null,
  entry_id uuid not null,
  manual_rank integer check (manual_rank > 0),
  foreign key (season_id, sport_id, pool_id) references public.pools (season_id, sport_id, id),
  foreign key (season_id, sport_id, entry_id) references public.entries (season_id, sport_id, id),
  unique (season_id, sport_id, entry_id),
  unique (season_id, sport_id, pool_id, manual_rank)
);
create index pool_entries_by_pool on public.pool_entries (season_id, sport_id, pool_id);

create table public.schedule_sessions (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  name text not null check (btrim(name) <> ''),
  session_date date not null,
  starts_at time not null,
  ends_at time not null check (ends_at > starts_at),
  unique (season_id, session_date, name),
  unique (season_id, session_date, id)
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  sport_id uuid not null,
  code text not null check (code ~ '^[A-Z][A-Z0-9-]+$'),
  stage text not null check (stage in ('pool','league','winners','losers','quarter-final','semi-final','third-place','final')),
  pool_id uuid,
  match_date date,
  starts_at time,
  session_id uuid,
  status text not null default 'scheduled' check (status in ('scheduled','in_progress','completed','postponed','cancelled')),
  foreign key (season_id, sport_id) references public.sports (season_id, id),
  foreign key (season_id, sport_id, pool_id) references public.pools (season_id, sport_id, id),
  foreign key (season_id, match_date, session_id) references public.schedule_sessions (season_id, session_date, id),
  unique (season_id, code),
  unique (season_id, sport_id, id),
  check ((stage = 'pool') = (pool_id is not null)),
  check (match_date is not null or (starts_at is null and session_id is null))
);
create index matches_schedule on public.matches (season_id, match_date, starts_at);
create index matches_pool on public.matches (season_id, sport_id, pool_id);

create table public.match_slots (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  sport_id uuid not null,
  match_id uuid not null,
  side smallint not null check (side in (1,2)),
  source text not null check (source in ('direct','winner','loser','pool','manual')),
  entry_id uuid,
  source_match_id uuid,
  source_pool_id uuid,
  pool_rank integer check (pool_rank > 0),
  resolved_entry_id uuid,
  foreign key (season_id, sport_id, match_id) references public.matches (season_id, sport_id, id) on delete cascade,
  foreign key (season_id, sport_id, entry_id) references public.entries (season_id, sport_id, id),
  foreign key (season_id, sport_id, resolved_entry_id) references public.entries (season_id, sport_id, id),
  foreign key (season_id, sport_id, source_match_id) references public.matches (season_id, sport_id, id),
  foreign key (season_id, sport_id, source_pool_id) references public.pools (season_id, sport_id, id),
  unique (match_id, side),
  check (source_match_id is distinct from match_id),
  check ((source in ('direct','manual')) or entry_id is null),
  check ((source in ('winner','loser')) = (source_match_id is not null)),
  check ((source = 'pool') = (source_pool_id is not null) and (source = 'pool') = (pool_rank is not null))
);
create index slots_by_season on public.match_slots (season_id);
create index slots_source_match on public.match_slots (source_match_id);
create index slots_source_pool on public.match_slots (source_pool_id);
create index slots_resolved_entry on public.match_slots (resolved_entry_id);

create table public.match_results (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  sport_id uuid not null,
  match_id uuid not null unique,
  entry_a uuid not null,
  entry_b uuid not null,
  winner_side smallint check (winner_side in (1,2)),
  advancement_side smallint check (advancement_side in (1,2)),
  score_a numeric not null,
  score_b numeric not null,
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  foreign key (season_id, sport_id, match_id) references public.matches (season_id, sport_id, id),
  foreign key (season_id, sport_id, entry_a) references public.entries (season_id, sport_id, id),
  foreign key (season_id, sport_id, entry_b) references public.entries (season_id, sport_id, id),
  check (entry_a <> entry_b),
  check (winner_side is null or advancement_side is not distinct from winner_side)
);
create index results_by_season on public.match_results (season_id);

create table public.scoring_rules (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  sport_id uuid not null,
  stage text not null check (stage in ('all','pool','league','winners','losers','quarter-final','semi-final','third-place','final')),
  pool_win numeric,
  pool_draw numeric,
  pool_loss numeric,
  team_win numeric,
  team_draw numeric,
  team_loss numeric,
  options jsonb not null default '{}' check (jsonb_typeof(options) = 'object'),
  foreign key (season_id, sport_id) references public.sports (season_id, id),
  unique (season_id, sport_id, stage),
  check (num_nonnulls(pool_win,pool_draw,pool_loss) in (0,3)),
  check (num_nonnulls(team_win,team_draw,team_loss) in (0,3))
);

create table public.point_adjustments (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  team_id uuid not null,
  sport_id uuid,
  points numeric not null check (points <> 0 and points not in ('NaN','Infinity','-Infinity')),
  reason text not null check (btrim(reason) <> ''),
  foreign key (season_id, team_id) references public.teams (season_id, id),
  foreign key (season_id, sport_id) references public.sports (season_id, id)
);
create index adjustments_by_season on public.point_adjustments (season_id);

create table public.admin_users (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  enabled boolean not null default true
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons,
  actor_id uuid not null,
  action text not null,
  entity_id uuid,
  reason text,
  previous jsonb,
  current jsonb
);
create index audit_by_season on public.audit_logs (season_id);

create function mpl_private.touch() returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := clock_timestamp(); return new; end $$;

create function mpl_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admin_users where user_id = auth.uid() and enabled) $$;

create function public.mpl_is_admin() returns boolean
language sql stable set search_path = ''
as $$ select mpl_private.is_admin() $$;

do $$
declare
  relation text;
begin
  foreach relation in array array[
    'seasons','sports','teams','players','team_members','entries','entry_members','pools','pool_entries',
    'schedule_sessions','matches','match_slots','match_results','scoring_rules','point_adjustments','admin_users','audit_logs'
  ] loop
    execute format('alter table public.%I add column created_at timestamptz not null default now(), add column updated_at timestamptz not null default now()', relation);
    execute format('create trigger touch before update on public.%I for each row execute function mpl_private.touch()', relation);
    execute format('revoke all on table public.%I from public, anon, authenticated', relation);
    execute format('alter table public.%I enable row level security', relation);
    if relation not in ('admin_users','audit_logs') then
      execute format('grant select on public.%I to anon, authenticated', relation);
      if relation = 'seasons' then
        execute 'create policy season_read on public.seasons for select to anon, authenticated using (published or (select mpl_private.is_admin()))';
      else
        execute format('create policy season_read on public.%I for select to anon, authenticated using (exists (select 1 from public.seasons where id = season_id))', relation);
      end if;
    end if;
  end loop;
end $$;

grant select on public.audit_logs to authenticated;
create policy admin_audit on public.audit_logs for select to authenticated using ((select mpl_private.is_admin()));
revoke execute on all functions in schema mpl_private from public, anon, authenticated;
grant execute on function mpl_private.is_admin() to anon, authenticated;
revoke execute on function public.mpl_is_admin() from public, anon;
grant execute on function public.mpl_is_admin() to authenticated;
alter publication supabase_realtime add table public.seasons;
