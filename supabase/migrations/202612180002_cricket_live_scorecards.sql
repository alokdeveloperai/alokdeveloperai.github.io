create table public.cricket_live_scorecards (
  match_id uuid primary key,
  season_id uuid not null,
  sport_id uuid not null,
  entry_ids uuid[] not null,
  scorecard jsonb not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default clock_timestamp(),
  foreign key (season_id, sport_id, match_id)
    references public.matches (season_id, sport_id, id) on delete cascade
);

alter table public.cricket_live_scorecards enable row level security;
revoke all on public.cricket_live_scorecards from public, anon, authenticated;
grant select on public.cricket_live_scorecards to anon, authenticated;
create policy published_scorecards on public.cricket_live_scorecards for select to anon, authenticated using (
  exists (select 1 from public.seasons s where s.id = season_id and s.published)
  and exists (select 1 from public.matches m where m.id = match_id and m.status not in ('cancelled', 'postponed'))
  and entry_ids = array(select ms.resolved_entry_id from public.match_slots ms
    where ms.match_id = cricket_live_scorecards.match_id order by ms.resolved_entry_id)
);

create function public.mpl_publish_cricket_scorecard(p_match uuid, p_scorecard jsonb, p_revision bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_fixture public.matches;
  v_entries uuid[];
  v_current public.cricket_live_scorecards;
  v_revision bigint;
begin
  if not mpl_private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if p_scorecard is null or p_revision is null or p_revision < 0 or pg_column_size(p_scorecard) > 1048576
    or jsonb_typeof(p_scorecard) is distinct from 'object'
    or jsonb_typeof(p_scorecard->'teams') is distinct from 'array'
    or jsonb_typeof(p_scorecard->'innings') is distinct from 'array'
    or (p_scorecard #>> '{fixture,id}') is distinct from p_match::text then
    raise exception 'Invalid cricket scorecard';
  end if;
  if jsonb_array_length(p_scorecard->'teams') <> 2 or jsonb_array_length(p_scorecard->'innings') > 2 then
    raise exception 'Invalid cricket scorecard';
  end if;

  select m.* into v_fixture from public.matches m
    join public.sports sp on sp.id = m.sport_id
    join public.seasons s on s.id = m.season_id
    where m.id = p_match and s.slug = 'season-3' and s.published and sp.code = 'cricket'
      and m.code in ('CR-SF1', 'CR-SF2', 'CR-F') and m.status not in ('cancelled', 'postponed')
    for update of s;
  if not found or (p_scorecard #>> '{fixture,code}') is distinct from v_fixture.code then
    raise exception 'This cricket fixture is unavailable';
  end if;

  select array_agg(ms.resolved_entry_id order by ms.resolved_entry_id) into v_entries
    from public.match_slots ms where ms.match_id = p_match;
  if cardinality(v_entries) is distinct from 2 or array_position(v_entries, null) is not null
    or v_entries[1] = v_entries[2]
    or v_entries is distinct from array(select (team->>'entry')::uuid from jsonb_array_elements(p_scorecard->'teams') team order by 1) then
    raise exception 'The fixture teams changed. Refresh the fixture before scoring.' using errcode = 'PT409';
  end if;

  select * into v_current from public.cricket_live_scorecards where match_id = p_match;
  if v_current.entry_ids = v_entries and v_current.scorecard = p_scorecard then return v_current.revision; end if;
  if (case when v_current.entry_ids = v_entries then v_current.revision else 0 end) <> p_revision then
    raise exception 'The public scorecard changed on another device' using errcode = 'PT409';
  end if;

  insert into public.cricket_live_scorecards (match_id, season_id, sport_id, entry_ids, scorecard)
    values (p_match, v_fixture.season_id, v_fixture.sport_id, v_entries, p_scorecard)
    on conflict (match_id) do update set entry_ids = excluded.entry_ids, scorecard = excluded.scorecard,
      revision = cricket_live_scorecards.revision + 1, updated_at = clock_timestamp()
    returning revision into v_revision;
  return v_revision;
end $$;

revoke execute on function public.mpl_publish_cricket_scorecard(uuid, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.mpl_publish_cricket_scorecard(uuid, jsonb, bigint) to authenticated;
alter publication supabase_realtime add table public.cricket_live_scorecards;
