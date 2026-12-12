create function mpl_private.schedule_season3_cricket(p_season uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_sport uuid;
begin
  select id into strict v_sport from public.sports where season_id = p_season and code = 'cricket';

  insert into public.matches (season_id,sport_id,code,stage,match_date,stage_label,fixture_note)
  values
    (p_season,v_sport,'CR-SF1','semi-final',date '2026-12-19','Semi-final 1','Teams to be decided by random draw.'),
    (p_season,v_sport,'CR-SF2','semi-final',date '2026-12-19','Semi-final 2','Teams to be decided by random draw.'),
    (p_season,v_sport,'CR-F','final',date '2026-12-19','Final',null)
  on conflict (season_id,code) do nothing;

  if (select count(*) from public.matches
      where season_id = p_season and sport_id = v_sport and
        ((code in ('CR-SF1','CR-SF2') and stage = 'semi-final') or (code = 'CR-F' and stage = 'final'))) <> 3 then
    raise exception 'The Season 3 cricket fixture codes are already assigned to other matches';
  end if;

  insert into public.match_slots (season_id,sport_id,match_id,side,source)
  select p_season,v_sport,m.id,s.side,'manual'
  from public.matches m cross join (values (1),(2)) s(side)
  where m.season_id = p_season and m.code in ('CR-SF1','CR-SF2')
  on conflict (match_id,side) do nothing;

  insert into public.match_slots (season_id,sport_id,match_id,side,source,source_match_id)
  select p_season,v_sport,f.id,case sf.code when 'CR-SF1' then 1 else 2 end,'winner',sf.id
  from public.matches f join public.matches sf on sf.season_id = f.season_id and sf.code in ('CR-SF1','CR-SF2')
  where f.season_id = p_season and f.code = 'CR-F'
  on conflict (match_id,side) do nothing;

  insert into public.scoring_rules (season_id,sport_id,stage,options)
  values (p_season,v_sport,'all','{"max_overs":10,"max_wickets":9}'::jsonb)
  on conflict (season_id,sport_id,stage) do nothing;

  perform mpl_private.refresh_progression(p_season);
end $$;

revoke execute on function mpl_private.schedule_season3_cricket(uuid) from public,anon,authenticated;

-- Upgrade an installed season. A fresh installation schedules the playoffs after importing the rest of Season 3.
do $$
declare v_season uuid;
begin
  select s.id into v_season from public.seasons s
  join public.sports sp on sp.season_id = s.id and sp.code = 'cricket'
  where s.slug = 'season-3'
    and exists (select 1 from public.matches m where m.season_id = s.id);
  if v_season is not null then
    perform mpl_private.schedule_season3_cricket(v_season);
    update public.seasons set revision = revision + 1 where id = v_season;
  end if;
end $$;

create function public.mpl_draw_cricket_semifinals(p_season uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_sport uuid;
  v_entries uuid[];
  v_slots uuid[];
  v_existing integer;
  v_index integer;
begin
  perform mpl_private.lock_season(p_season,null);
  select sp.id into strict v_sport
  from public.sports sp join public.seasons s on s.id = sp.season_id
  where s.id = p_season and s.slug = 'season-3' and s.published and sp.code = 'cricket';

  select array_agg(ms.id order by m.code,ms.side),count(ms.entry_id)
  into v_slots,v_existing
  from public.match_slots ms join public.matches m on m.id = ms.match_id
  where ms.season_id = p_season and ms.sport_id = v_sport and
    m.code in ('CR-SF1','CR-SF2') and m.status = 'scheduled' and ms.source = 'manual';
  if coalesce(cardinality(v_slots),0) <> 4 then raise exception 'Both cricket semi-finals must be available for the draw'; end if;
  if v_existing = 4 then return; end if;
  if v_existing <> 0 then raise exception 'A semi-final already has a team assigned. Review the slots in Fixtures.'; end if;

  select array_agg(e.id order by random()) into v_entries
  from public.entries e
  where e.season_id = p_season and e.sport_id = v_sport
    and (select count(*) from public.entry_members em where em.entry_id = e.id) >= 10;
  if coalesce(cardinality(v_entries),0) <> 4 then
    raise exception 'The draw requires four cricket teams with at least 10 players each';
  end if;

  for v_index in 1..4 loop
    update public.match_slots set entry_id = v_entries[v_index] where id = v_slots[v_index];
  end loop;
  perform mpl_private.refresh_progression(p_season);
  perform mpl_private.audit(p_season,'cricket.semifinal_draw',v_sport,'Random semi-final draw',null,
    jsonb_build_object('CR-SF1',v_entries[1:2],'CR-SF2',v_entries[3:4]));
end $$;

revoke execute on function public.mpl_draw_cricket_semifinals(uuid) from public,anon,authenticated;
grant execute on function public.mpl_draw_cricket_semifinals(uuid) to authenticated;
