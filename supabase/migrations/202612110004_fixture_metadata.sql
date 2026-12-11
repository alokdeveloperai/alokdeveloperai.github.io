alter table public.matches
  add column session_label text check (btrim(session_label) <> ''),
  add column stage_label text check (btrim(stage_label) <> ''),
  add column fixture_note text check (btrim(fixture_note) <> '');

create or replace view public.mpl_result_points with (security_invoker = true) as
select r.season_id, r.sport_id, r.match_id, m.pool_id, e.id as entry_id, e.team_id,
  case when r.winner_side is null then 'draw' when r.winner_side = sides.side then 'win' else 'loss' end as outcome,
  sides.score_for, sides.score_against,
  case when r.winner_side is null then coalesce(stage.pool_draw, base.pool_draw, case when sp.code = 'chess' then 0.5 end)
       when r.winner_side = sides.side then coalesce(stage.pool_win, base.pool_win, case when sp.code = 'chess' then 1 end)
       else coalesce(stage.pool_loss, base.pool_loss, case when sp.code = 'chess' then 0 end) end as pool_points,
  case when r.winner_side is null then
         case when sp.code = 'chess' and m.stage in ('league','pool') then
           coalesce(stage.team_draw, case when m.stage = 'league' then 0.5 else 0 end)
         else 0 end
       when r.winner_side = sides.side then coalesce(stage.team_win, base.team_win, 1)
       else coalesce(stage.team_loss, base.team_loss, 0) end as team_points
from public.match_results r
join public.matches m on m.id = r.match_id and m.status = 'completed'
join public.sports sp on sp.id = r.sport_id
cross join lateral (values (1,r.entry_a,r.score_a,r.score_b), (2,r.entry_b,r.score_b,r.score_a))
  sides(side,entry_id,score_for,score_against)
join public.entries e on e.id = sides.entry_id
left join public.scoring_rules base on base.sport_id = r.sport_id and base.stage = 'all'
left join public.scoring_rules stage on stage.sport_id = r.sport_id and stage.stage = m.stage;

create or replace function mpl_private.validate_options(p_code text, p_stage text, p_options jsonb)
returns void language plpgsql immutable set search_path = ''
as $$
declare
  k text;
  allowed text[];
begin
  if jsonb_typeof(p_options) is distinct from 'object' then raise exception 'Scoring options must be an object'; end if;
  allowed := case p_code when 'carrom' then array['allow_draw','max_minutes']
    when 'tt' then array['best_of','win_by','point_cap']
    when 'cricket' then array['allow_draw','max_overs','max_wickets']
    else array[]::text[] end;
  for k in select jsonb_object_keys(p_options) loop
    if not k = any(allowed) then raise exception 'Unsupported scoring option % for this sport', k; end if;
    if k = 'allow_draw' then
      if jsonb_typeof(p_options->k) <> 'boolean' then raise exception '% must be true or false',k; end if;
    elsif k = 'point_cap' then
      if p_options->k <> 'null'::jsonb then perform mpl_private.integer_score(p_options->k,k,21,1000); end if;
    elsif k = 'best_of' then
      if mod(mpl_private.integer_score(p_options->k,k,1,99),2) = 0 then raise exception 'Best of must be odd'; end if;
      if p_stage = 'final' and (p_options->>k)::int <> 3 then raise exception 'The TT final is best of three'; end if;
    elsif k = 'max_minutes' then
      perform mpl_private.integer_score(p_options->k,k,1,60);
    elsif k = 'win_by' then
      perform mpl_private.integer_score(p_options->k,k,1,21);
    else
      perform mpl_private.integer_score(p_options->k,k,1,10000);
    end if;
  end loop;
end $$;

create or replace function mpl_private.evaluate(p_match public.matches, p_details jsonb, p_advancement smallint)
returns jsonb language plpgsql stable set search_path = ''
as $$
declare
  v_code text;
  v_options jsonb := mpl_private.options(p_match);
  v_a int := 0;
  v_b int := 0;
  v_winner smallint;
  v_side text;
  v_game jsonb;
  v_left int;
  v_right int;
  v_high int;
  v_low int;
  v_needed int;
  v_margin int;
  v_cap int;
  v_overs int;
  v_balls int;
  v_clean jsonb;
begin
  if jsonb_typeof(p_details) is distinct from 'object' then raise exception 'Enter score details'; end if;
  select code into strict v_code from public.sports where id = p_match.sport_id;
  case v_code
    when 'chess' then
      case p_details->>'outcome'
        when 'side_a' then v_a := 2;
        when 'side_b' then v_b := 2;
        when 'draw' then
          if p_match.stage not in ('pool','league') then raise exception 'Chess draws are allowed only in pool and league matches'; end if;
          v_a := 1; v_b := 1;
        else raise exception 'Select a chess outcome';
      end case;
      v_clean := jsonb_build_object('outcome',p_details->'outcome');
    when 'carrom' then
      v_a := mpl_private.integer_score(p_details->'a','Side A coins',0);
      v_b := mpl_private.integer_score(p_details->'b','Side B coins',0);
      perform mpl_private.integer_score(p_details->'minutes','Carrom duration in minutes',1,coalesce((v_options->>'max_minutes')::int,15));
      if v_a = v_b and not coalesce((v_options->>'allow_draw')::boolean,false) then
        raise exception 'Equal coin scores require a configured draw rule';
      end if;
      v_clean := jsonb_build_object('a',v_a,'b',v_b,'minutes',p_details->'minutes');
    when 'tt' then
      v_margin := (v_options->>'win_by')::int;
      v_cap := (v_options->>'point_cap')::int;
      v_needed := case when p_match.stage = 'final' then 2 else ((v_options->>'best_of')::int + 1) / 2 end;
      if v_margin is null or v_needed is null or not v_options ? 'point_cap' then
        raise exception 'Configure TT best-of (except final), win-by and point cap (or no cap) first';
      end if;
      if jsonb_typeof(p_details->'games') is distinct from 'array' then raise exception 'Enter the TT game scores'; end if;
      for v_game in select value from jsonb_array_elements(p_details->'games') loop
        if greatest(v_a,v_b) = v_needed then raise exception 'Extra game after the match was won'; end if;
        v_left := mpl_private.integer_score(v_game->'a','Side A game points',0,100000);
        v_right := mpl_private.integer_score(v_game->'b','Side B game points',0,100000);
        v_high := greatest(v_left,v_right);
        v_low := least(v_left,v_right);
        if v_left = v_right or v_high <> least(v_cap,greatest(21,v_low + v_margin)) then
          raise exception 'Invalid TT game score %–%',v_left,v_right;
        end if;
        if v_left > v_right then v_a := v_a + 1; else v_b := v_b + 1; end if;
      end loop;
      if greatest(v_a,v_b) <> v_needed then raise exception 'The TT match is incomplete'; end if;
      select jsonb_build_object('games',jsonb_agg(jsonb_build_object('a',g->'a','b',g->'b') order by ord))
        into v_clean from jsonb_array_elements(p_details->'games') with ordinality x(g,ord);
    when 'cricket' then
      if not (v_options ? 'max_overs' and v_options ? 'max_wickets') then
        raise exception 'Configure cricket overs and wickets limits first';
      end if;
      v_clean := '{}';
      foreach v_side in array array['a','b'] loop
        v_left := mpl_private.integer_score(p_details->v_side->'runs',v_side || ' runs',0);
        v_right := mpl_private.integer_score(p_details->v_side->'wickets',v_side || ' wickets',0,(v_options->>'max_wickets')::int);
        v_overs := mpl_private.integer_score(p_details->v_side->'overs',v_side || ' overs',0,(v_options->>'max_overs')::int);
        v_balls := mpl_private.integer_score(p_details->v_side->'balls',v_side || ' balls',0,5);
        if v_overs = (v_options->>'max_overs')::int and v_balls <> 0 then raise exception 'Overs limit exceeded'; end if;
        if v_side = 'a' then v_a := v_left; else v_b := v_left; end if;
        v_clean := v_clean || jsonb_build_object(v_side,jsonb_build_object('runs',v_left,'wickets',v_right,'overs',v_overs,'balls',v_balls));
      end loop;
      if p_details ? 'method' and p_details->>'method' = 'official' then
        case p_details->>'outcome'
          when 'side_a' then v_winner := 1;
          when 'side_b' then v_winner := 2;
          when 'draw' then null;
          else raise exception 'Select the official cricket outcome';
        end case;
        perform mpl_private.require_reason(p_details->>'note');
        v_clean := v_clean || jsonb_build_object('method','official','outcome',p_details->'outcome','note',p_details->'note');
      end if;
  end case;
  if v_code <> 'cricket' or not (v_clean ? 'method') then
    v_winner := case when v_a > v_b then 1 when v_b > v_a then 2 end;
  end if;
  if v_code = 'cricket' and v_winner is null and not coalesce((v_options->>'allow_draw')::boolean,false) then
    raise exception 'A tied cricket result requires a configured draw rule or an official winner';
  end if;
  if p_advancement is not null and (p_advancement not in (1,2) or v_winner is not null) then
    raise exception 'An explicit advancement side is only valid for a draw';
  end if;
  return jsonb_build_object('winner_side',v_winner,'advancement_side',coalesce(v_winner,p_advancement),
    'score_a',case when v_code = 'chess' then v_a / 2.0 else v_a end,
    'score_b',case when v_code = 'chess' then v_b / 2.0 else v_b end,'details',v_clean);
end $$;

create or replace function public.mpl_save(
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
    when 'matches' then array['sport_id','code','stage','pool_id','match_date','starts_at','session_id','session_label','stage_label','fixture_note','status']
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
      if v_new->>'team_draw' is not null then
        if v_sport = 'chess' and v_new->>'stage' = 'pool' then
          if (v_new->>'team_draw')::numeric not in (0,0.5) then
            raise exception 'Chess pool draws award either zero or half an overall point';
          end if;
        elsif (v_new->>'team_draw')::numeric <> (case
          when v_sport = 'chess' and v_new->>'stage' = 'league' then 0.5 else 0 end) then
          raise exception 'Team draw points are 0.5 for Chess league matches and 0 for all others';
        end if;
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
