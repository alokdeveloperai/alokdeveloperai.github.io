create function mpl_private.assign_cricket_semifinals(p_season uuid, p_pairings uuid[], p_revision bigint) returns void
language plpgsql set search_path = ''
as $$
declare
  v_sport uuid;
  v_eligible uuid[];
  v_entries uuid[];
  v_slots uuid[];
  v_current uuid[];
  v_teams integer;
  v_index integer;
begin
  perform mpl_private.lock_season(p_season,p_revision);
  select sp.id into v_sport
  from public.sports sp join public.seasons s on s.id = sp.season_id
  where s.id = p_season and s.slug = 'season-3' and s.published and sp.code = 'cricket';
  if v_sport is null then raise exception 'Publish Season 3 before assigning its cricket semi-finals'; end if;

  select array_agg(ms.id order by m.code,ms.side),array_agg(ms.entry_id order by m.code,ms.side)
  into v_slots,v_current
  from public.match_slots ms join public.matches m on m.id = ms.match_id
  where ms.season_id = p_season and ms.sport_id = v_sport and
    m.code in ('CR-SF1','CR-SF2') and m.status = 'scheduled' and ms.source = 'manual';
  if coalesce(cardinality(v_slots),0) <> 4 then raise exception 'Both cricket semi-finals must be scheduled to set their teams'; end if;
  if array_position(v_current,null) is null and (p_pairings is null or p_pairings = v_current) then return; end if;
  if p_pairings is null and exists (select 1 from unnest(v_current) as current_entry where current_entry is not null) then
    raise exception 'A team is already assigned. Finish setting the semi-final pairings manually.';
  end if;

  select array_agg(e.id order by random()),count(distinct e.team_id) into v_eligible,v_teams
  from public.entries e
  where e.season_id = p_season and e.sport_id = v_sport
    and (select count(*) from public.entry_members em where em.entry_id = e.id) >= 10;
  if v_teams <> 4 or cardinality(v_eligible) <> 4 then
    raise exception 'The semi-finals require four cricket teams with at least 10 players each';
  end if;
  if p_pairings is not null and
    (array_ndims(p_pairings) is distinct from 1 or array_lower(p_pairings,1) <> 1 or cardinality(p_pairings) <> 4 or not p_pairings @> v_eligible) then
    raise exception 'Select each of the four cricket teams exactly once';
  end if;

  v_entries := coalesce(p_pairings,v_eligible);
  for v_index in 1..4 loop
    update public.match_slots set entry_id = v_entries[v_index]
    where id = v_slots[v_index] and entry_id is distinct from v_entries[v_index];
  end loop;

  perform mpl_private.refresh_progression(p_season);
  perform mpl_private.audit(p_season,
    case when p_pairings is null then 'cricket.semifinal_draw' else 'cricket.semifinal_setup' end,
    v_sport,case when p_pairings is null then 'Random semi-final draw' else 'Semi-final teams assigned by organizer' end,
    to_jsonb(v_current),jsonb_build_object('CR-SF1',v_entries[1:2],'CR-SF2',v_entries[3:4]));
end $$;

revoke execute on function mpl_private.assign_cricket_semifinals(uuid,uuid[],bigint) from public,anon,authenticated;

create or replace function public.mpl_draw_cricket_semifinals(p_season uuid) returns void
language sql security definer set search_path = ''
as $$ select mpl_private.assign_cricket_semifinals(p_season,null,null) $$;

create function public.mpl_set_cricket_semifinals(p_season uuid,p_entries uuid[],p_revision bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_entries is null then raise exception 'Select each of the four cricket teams exactly once'; end if;
  if p_revision is null then raise exception 'Refresh the fixtures before publishing the pairings'; end if;
  perform mpl_private.assign_cricket_semifinals(p_season,p_entries,p_revision);
end $$;

revoke execute on function public.mpl_set_cricket_semifinals(uuid,uuid[],bigint) from public,anon,authenticated;
grant execute on function public.mpl_set_cricket_semifinals(uuid,uuid[],bigint) to authenticated;
