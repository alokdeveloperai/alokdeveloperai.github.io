create function public.mpl_snapshot(p_season uuid) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_snapshot jsonb;
  v_rows jsonb;
  v_table text;
begin
  select jsonb_build_object('season',to_jsonb(s)) into v_snapshot from public.seasons s where id = p_season;
  if v_snapshot is null then return null; end if;
  foreach v_table in array array['sports','teams','players','team_members','entries','entry_members',
    'pools','pool_entries','schedule_sessions','matches','match_slots','match_results','scoring_rules',
    'point_adjustments','mpl_pool_standings','mpl_leaderboard'] loop
    execute format('select coalesce(jsonb_agg(t),''[]'') from public.%I t where season_id = $1',v_table)
      into v_rows using p_season;
    v_snapshot := v_snapshot || jsonb_build_object(v_table,v_rows);
  end loop;
  return v_snapshot;
end $$;

create function public.mpl_create_season(p_slug text,p_name text,p_start date,p_end date,p_time_zone text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_season public.seasons;
begin
  if not mpl_private.is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'Enter a valid time zone';
  end if;
  insert into public.seasons(slug,name,starts_on,ends_on,time_zone) values (p_slug,p_name,p_start,p_end,p_time_zone)
    returning * into v_season;
  perform mpl_private.audit(v_season.id,'season.create',v_season.id,null,null,to_jsonb(v_season));
  return v_season.id;
end $$;

create function public.mpl_save(
  p_season uuid,p_revision bigint,p_entity text,p_id uuid,p_values jsonb,
  p_reason text default null,p_delete boolean default false
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_fields text[];
  v_keys text[];
  v_columns text;
  v_expressions text;
  v_assignments text;
  v_payload jsonb;
  v_old jsonb;
  v_new jsonb;
  v_id uuid := coalesce(p_id,gen_random_uuid());
  v_row jsonb;
  v_index integer := 0;
  v_sport text;
  v_before_members jsonb;
  v_after_members jsonb;
  v_children boolean := false;
begin
  perform mpl_private.lock_season(p_season,coalesce(p_revision,-1));
  if jsonb_typeof(p_values) is distinct from 'object' then raise exception 'Enter valid form values'; end if;

  v_fields := case p_entity
    when 'seasons' then array['slug','name','starts_on','ends_on','time_zone','published']
    when 'sports' then array['code','name','format_label','rules']
    when 'teams' then array['slug','name','color_label','color','display_order']
    when 'players' then array['name']
    when 'team_members' then array['player_id','team_id']
    when 'entries' then array['sport_id','team_id','label']
    when 'pools' then array['sport_id','name','qualify_count','qualification_ready','tiebreakers']
    when 'pool_entries' then array['sport_id','pool_id','entry_id','manual_rank']
    when 'schedule_sessions' then array['name','session_date','starts_at','ends_at']
    when 'matches' then array['sport_id','code','stage','pool_id','match_date','starts_at','session_id','status']
    when 'scoring_rules' then array['sport_id','stage','pool_win','pool_draw','pool_loss','team_win','team_draw','team_loss','options']
    when 'point_adjustments' then array['team_id','sport_id','points','reason']
  end;
  if v_fields is null then raise exception 'Unsupported tournament entity'; end if;

  if p_entity = 'seasons' then
    if p_id is distinct from p_season or p_delete then raise exception 'Invalid season operation'; end if;
    select to_jsonb(s) into v_old from public.seasons s where id = p_season;
    if p_values ? 'time_zone' and not exists (select 1 from pg_catalog.pg_timezone_names where name = p_values->>'time_zone') then
      raise exception 'Enter a valid time zone';
    end if;
  elsif p_id is not null then
    execute format('select to_jsonb(t) from public.%I t where season_id = $1 and id = $2',p_entity)
      into v_old using p_season,p_id;
    if v_old is null then raise exception 'Record no longer exists'; end if;
  end if;

  if p_entity = 'sports' and v_old is not null and p_values ? 'code' and p_values->'code' <> v_old->'code' then
    raise exception 'A sport code cannot change after creation';
  end if;
  if p_entity = 'players' and v_old is not null and p_values ? 'name' and p_values->'name' <> v_old->'name' and exists (
    select 1 from public.entry_members em join public.match_slots s on s.resolved_entry_id = em.entry_id
    join public.matches m on m.id = s.match_id where em.player_id = p_id and m.status in ('in_progress','completed')
  ) then
    perform mpl_private.require_reason(p_reason);
  end if;
  if p_entity = 'team_members' and v_old is not null and p_values ? 'player_id' and p_values->'player_id' <> v_old->'player_id' then
    raise exception 'Edit the existing player assignment to transfer teams';
  end if;
  if p_entity in ('entries','matches') and v_old is not null and p_values ? 'sport_id' and p_values->'sport_id' <> v_old->'sport_id' then
    raise exception 'Create a new record to change its sport';
  end if;

  if p_entity = 'matches' then
    if v_old->>'status' in ('completed','in_progress') then raise exception 'Reopen the match before editing it'; end if;
    if p_values->>'status' = 'completed' then raise exception 'Confirm a result to complete a match'; end if;
    v_children := p_values ? 'slots';
    if v_children then
      if jsonb_typeof(p_values->'slots') is distinct from 'array' or jsonb_array_length(p_values->'slots') <> 2 then
        raise exception 'A match needs two slots';
      end if;
      for v_row in select value from jsonb_array_elements(p_values->'slots') loop
        if v_row->>'source' = 'manual' and not exists (
          select 1 from public.match_slots where match_id = p_id and side = (v_row->>'side')::int
            and source = 'manual' and entry_id is not distinct from (v_row->>'entry_id')::uuid
        ) then perform mpl_private.require_reason(p_reason); end if;
      end loop;
    end if;
    v_before_members := (select jsonb_agg(s order by side) from public.match_slots s where match_id = p_id);
  elsif p_entity = 'entries' then
    v_children := p_values ? 'members';
    if (p_delete or v_children or (p_values ? 'team_id' and p_values->'team_id' <> v_old->'team_id')) and exists (
      select 1 from public.match_slots s join public.matches m on m.id = s.match_id
      where s.resolved_entry_id = p_id and m.status in ('in_progress','completed')
    ) then raise exception 'This participant is already in a started or completed match'; end if;
    if v_children and jsonb_typeof(p_values->'members') is distinct from 'array' then raise exception 'Select the entry members'; end if;
    v_before_members := (select jsonb_agg(em order by position) from public.entry_members em where entry_id = p_id);
    if v_children and not p_delete then delete from public.entry_members where entry_id = p_id; end if;
  elsif p_entity = 'pool_entries' then
    if (p_values ? 'manual_rank' and (p_values->>'manual_rank') is distinct from (v_old->>'manual_rank'))
       or (v_old->>'manual_rank' is not null and (
         p_delete or exists (select 1 from unnest(array['sport_id','pool_id','entry_id']) k
           where p_values ? k and p_values->>k is distinct from v_old->>k)
       )) then
      perform mpl_private.require_reason(p_reason);
    end if;
  elsif p_entity = 'point_adjustments' and p_delete then
    perform mpl_private.require_reason(p_reason);
  end if;

  if p_delete then
    if p_id is null then raise exception 'Select a record to delete'; end if;
    execute format('delete from public.%I where id = $1',p_entity) using v_id;
  else
    select array_agg(key order by key) into v_keys from jsonb_object_keys(p_values) key where key = any(v_fields);
    v_payload := p_values;
    if p_entity = 'matches' and p_values->>'status' = 'in_progress' then
      v_payload := v_payload || '{"status":"scheduled"}';
    end if;
    if p_id is null then
      v_payload := v_payload || jsonb_build_object('season_id',p_season,'id',v_id);
      v_keys := coalesce(v_keys,'{}') || array['season_id','id'];
    end if;

    if v_keys is not null then
      select string_agg(format('%I',key),','),string_agg(format('src.%I',key),','),
        string_agg(format('%I = src.%I',key,key),',')
      into v_columns,v_expressions,v_assignments from unnest(v_keys) key;
      if p_id is null then
        execute format('insert into public.%1$I (%2$s) select %3$s from jsonb_populate_record(null::public.%1$I,$1) src returning to_jsonb(%1$I)',
          p_entity,v_columns,v_expressions) into v_new using v_payload;
      else
        execute format('update public.%1$I t set %2$s from jsonb_populate_record(null::public.%1$I,$1) src where t.id = $2 returning to_jsonb(t)',
          p_entity,v_assignments) into v_new using v_payload,v_id;
      end if;
    else
      v_new := v_old;
    end if;

    if p_entity = 'entries' then
      select code into strict v_sport from public.sports where id = (v_new->>'sport_id')::uuid;
      if v_children then
        for v_row in select value from jsonb_array_elements(p_values->'members') loop
          v_index := v_index + 1;
          insert into public.entry_members(season_id,sport_id,team_id,entry_id,player_id,position,tier)
          values (p_season,(v_new->>'sport_id')::uuid,(v_new->>'team_id')::uuid,v_id,(v_row->>'player_id')::uuid,v_index,v_row->>'tier');
        end loop;
      end if;
      if (v_sport = 'chess' and (select count(*) from public.entry_members where entry_id = v_id) <> 1)
        or (v_sport in ('tt','carrom') and (select count(*) from public.entry_members where entry_id = v_id) <> 2) then
        raise exception 'Chess entries need one player. TT and Carrom entries need two.';
      end if;
      if v_sport = 'cricket' and exists (
        select 1 from public.entries e where e.id <> v_id and e.sport_id = (v_new->>'sport_id')::uuid and e.team_id = (v_new->>'team_id')::uuid
      ) then raise exception 'A team can have only one Cricket entry'; end if;
      v_after_members := (select jsonb_agg(em order by position) from public.entry_members em where entry_id = v_id);
    elsif p_entity = 'matches' then
      if v_children then
        delete from public.match_slots where match_id = v_id;
        for v_row in select value from jsonb_array_elements(p_values->'slots') loop
          insert into public.match_slots(season_id,sport_id,match_id,side,source,entry_id,source_match_id,source_pool_id,pool_rank)
          values(p_season,(v_new->>'sport_id')::uuid,v_id,(v_row->>'side')::smallint,v_row->>'source',
            (v_row->>'entry_id')::uuid,(v_row->>'source_match_id')::uuid,(v_row->>'source_pool_id')::uuid,(v_row->>'pool_rank')::int);
        end loop;
      end if;
      if (select count(*) from public.match_slots where match_id = v_id) <> 2 then raise exception 'A match needs two slots'; end if;
    elsif p_entity = 'scoring_rules' then
      select code into strict v_sport from public.sports where id = (v_new->>'sport_id')::uuid;
      perform mpl_private.validate_options(v_sport,v_new->>'stage',v_new->'options');
      if exists (select 1 from unnest(array['pool_win','pool_draw','pool_loss','team_win','team_draw','team_loss']) k
                 where v_new->>k in ('NaN','Infinity','-Infinity')) then raise exception 'Points must be finite'; end if;
      if v_new->>'team_draw' is not null
        and (v_new->>'team_draw')::numeric <> (case
          when v_sport = 'chess' and v_new->>'stage' = 'league' then 0.5 else 0 end) then
        raise exception 'Team draw points are 0.5 for Chess league matches and 0 for all others';
      end if;
      if v_sport = 'chess' and v_new->>'pool_win' is not null and
        ((v_new->>'pool_win')::numeric <> 1 or (v_new->>'pool_draw')::numeric <> 0.5 or (v_new->>'pool_loss')::numeric <> 0) then
        raise exception 'Chess pool points are 1 for a win, 0.5 for a draw and 0 for a loss';
      end if;
    end if;
  end if;

  if exists (
    select 1 from public.seasons s
    where s.id = p_season and (
      exists (select 1 from public.matches where season_id = s.id and match_date not between s.starts_on and s.ends_on)
      or exists (select 1 from public.schedule_sessions where season_id = s.id and session_date not between s.starts_on and s.ends_on))
  ) then raise exception 'Fixtures and sessions must fall within the season dates'; end if;

  if exists (
    select 1 from public.matches m join public.schedule_sessions ss on ss.id = m.session_id
    where m.season_id = p_season and m.starts_at is not null and (m.starts_at < ss.starts_at or m.starts_at >= ss.ends_at)
  ) then raise exception 'Match start time must fall within its session'; end if;

  perform mpl_private.refresh_progression(p_season);
  if p_entity = 'matches' and not p_delete then
    if p_values->>'status' = 'in_progress' then
      perform mpl_private.check_match_ready(v_id);
      update public.matches m set status = 'in_progress' where id = v_id returning to_jsonb(m) into v_new;
    end if;
    v_after_members := (select jsonb_agg(s order by side) from public.match_slots s where match_id = v_id);
  end if;
  if v_before_members is not null then v_old := v_old || jsonb_build_object('participants',v_before_members); end if;
  if v_after_members is not null then v_new := v_new || jsonb_build_object('participants',v_after_members); end if;
  perform mpl_private.audit(p_season,p_entity || case when p_delete then '.delete' when p_id is null then '.create' else '.update' end,
    v_id,coalesce(nullif(btrim(p_reason),''),case when p_entity = 'point_adjustments' then v_new->>'reason' end),v_old,v_new);
  return v_id;
end $$;

revoke execute on function public.mpl_snapshot(uuid),public.mpl_create_season(text,text,date,date,text),
  public.mpl_save(uuid,bigint,text,uuid,jsonb,text,boolean) from public,anon,authenticated;
grant execute on function public.mpl_snapshot(uuid) to anon,authenticated;
grant execute on function public.mpl_create_season(text,text,date,date,text),
  public.mpl_save(uuid,bigint,text,uuid,jsonb,text,boolean) to authenticated;
