create view public.mpl_result_points with (security_invoker = true) as
select r.season_id, r.sport_id, r.match_id, m.pool_id, e.id as entry_id, e.team_id,
  case when r.winner_side is null then 'draw' when r.winner_side = sides.side then 'win' else 'loss' end as outcome,
  sides.score_for, sides.score_against,
  case when r.winner_side is null then coalesce(stage.pool_draw, base.pool_draw, case when sp.code = 'chess' then 0.5 end)
       when r.winner_side = sides.side then coalesce(stage.pool_win, base.pool_win, case when sp.code = 'chess' then 1 end)
       else coalesce(stage.pool_loss, base.pool_loss, case when sp.code = 'chess' then 0 end) end as pool_points,
  case when r.winner_side is null then
         case when sp.code = 'chess' and m.stage = 'league' then coalesce(stage.team_draw, 0.5) else 0 end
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

create view public.mpl_pool_standings with (security_invoker = true) as
with totals as (
  select pe.season_id, pe.sport_id, pe.pool_id, pe.entry_id, pe.manual_rank,
    p.qualify_count, p.qualification_ready, p.tiebreakers,
    count(r.match_id) as played, count(*) filter (where r.outcome = 'win') as won,
    count(*) filter (where r.outcome = 'loss') as lost, count(*) filter (where r.outcome = 'draw') as drawn,
    coalesce(sum(r.pool_points), 0) as points, coalesce(sum(r.score_for), 0) as score_for,
    coalesce(sum(r.score_for - r.score_against), 0) as net_score,
    count(*) filter (where r.match_id is not null and r.pool_points is null) as unscored
  from public.pool_entries pe
  join public.pools p on p.id = pe.pool_id
  left join public.mpl_result_points r on r.pool_id = pe.pool_id and r.entry_id = pe.entry_id
  group by pe.id, p.id
), criteria as (
  select t.*, array(select case key when 'won' then t.won::numeric when 'net_score' then t.net_score
    when 'score_for' then t.score_for end from unnest(t.tiebreakers) with ordinality as c(key, ord) order by ord) as tie_values
  from totals t
), ranked as (
  select c.*, rank() over (partition by pool_id order by points desc, tie_values desc) as rank,
    count(*) over (partition by pool_id, points, tie_values) > 1 as tied,
    bool_and(played > 0 and unscored = 0) over (partition by pool_id) as all_scored
  from criteria c
), qualifiers as (
  select r.*, case
    when manual_rank is not null then manual_rank
    when qualification_ready and all_scored and not tied and rank <= qualify_count
      and not exists (select 1 from public.matches m where m.pool_id = r.pool_id and m.status not in ('completed','cancelled'))
      and not exists (select 1 from public.pool_entries pe where pe.pool_id = r.pool_id and pe.manual_rank = r.rank)
    then rank::integer end as qualified_rank
  from ranked r
)
select season_id,sport_id,pool_id,entry_id,played,won,lost,drawn,points,score_for,net_score,tie_values,rank,tied,qualified_rank,
  case when qualified_rank is not null then 'Qualified'
       when qualify_count = 0 then 'Pending criteria'
       when not qualification_ready or not all_scored
         or exists (select 1 from public.matches m where m.pool_id = qualifiers.pool_id and m.status not in ('completed','cancelled'))
         then 'Pending'
       when rank <= qualify_count and tied then 'Tie unresolved'
       when rank <= qualify_count then 'Slot manually assigned'
       else 'Not qualified' end as qualification_status
from qualifiers;

create view public.mpl_leaderboard with (security_invoker = true) as
with scored as (
  select team_id, sport_id, sum(team_points) as points from public.mpl_result_points
  where team_points is not null group by team_id, sport_id
), totals as (
  select t.season_id, t.id as team_id,
    coalesce((select jsonb_object_agg(sport_id,points) from scored where team_id = t.id), '{}') as by_sport,
    coalesce((select sum(points) from scored where team_id = t.id), 0) as match_points,
    coalesce((select sum(points) from public.point_adjustments where team_id = t.id), 0) as adjustments,
    exists (select 1 from scored where team_id = t.id)
      or exists (select 1 from public.point_adjustments where team_id = t.id) as has_points
  from public.teams t
)
select *, match_points + adjustments as total,
  case when bool_or(has_points) over (partition by season_id) then
    dense_rank() over (partition by season_id order by match_points + adjustments desc) end as rank
from totals;

revoke all on public.mpl_result_points, public.mpl_pool_standings, public.mpl_leaderboard from public, anon, authenticated;
grant select on public.mpl_result_points, public.mpl_pool_standings, public.mpl_leaderboard to anon, authenticated;

create function mpl_private.lock_season(p_season uuid, p_revision bigint) returns bigint
language plpgsql set search_path = ''
as $$
declare v_revision bigint;
begin
  if not mpl_private.is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  select revision into strict v_revision from public.seasons where id = p_season for update;
  if p_revision is not null and v_revision <> p_revision then
    raise exception 'Tournament changed. Refresh and try again.' using errcode = '40001';
  end if;
  return v_revision;
end $$;

create function mpl_private.audit(p_season uuid, p_action text, p_entity uuid, p_reason text, p_old jsonb, p_new jsonb)
returns void language plpgsql set search_path = ''
as $$
begin
  insert into public.audit_logs(season_id,actor_id,action,entity_id,reason,previous,current)
    values (p_season,auth.uid(),p_action,p_entity,nullif(btrim(p_reason),''),p_old,p_new);
  update public.seasons set revision = revision + 1 where id = p_season;
end $$;

create function mpl_private.require_reason(p_reason text) returns void
language plpgsql set search_path = ''
as $$ begin
  if nullif(btrim(p_reason),'') is null then raise exception 'A reason is required'; end if;
end $$;

create function mpl_private.options(p_match public.matches) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce((select options from public.scoring_rules where sport_id = p_match.sport_id and stage = 'all'), '{}')
      || coalesce((select options from public.scoring_rules where sport_id = p_match.sport_id and stage = p_match.stage), '{}')
$$;

create function mpl_private.integer_score(p_score jsonb, p_label text, p_min int, p_max int default 2147483647)
returns int language plpgsql immutable set search_path = ''
as $$
declare v numeric;
begin
  if jsonb_typeof(p_score) is distinct from 'number' then raise exception '% must be a number', p_label; end if;
  v := p_score::numeric;
  if trunc(v) <> v or v < p_min or v > p_max then
    raise exception '% must be a whole number between % and %', p_label,p_min,p_max;
  end if;
  return v::int;
end $$;

create function mpl_private.validate_options(p_code text, p_stage text, p_options jsonb)
returns void language plpgsql immutable set search_path = ''
as $$
declare
  k text;
  allowed text[];
begin
  if jsonb_typeof(p_options) is distinct from 'object' then raise exception 'Scoring options must be an object'; end if;
  allowed := case p_code when 'carrom' then array['allow_draw']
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
    elsif k = 'win_by' then
      perform mpl_private.integer_score(p_options->k,k,1,21);
    else
      perform mpl_private.integer_score(p_options->k,k,1,10000);
    end if;
  end loop;
end $$;

create function mpl_private.evaluate(p_match public.matches, p_details jsonb, p_advancement smallint)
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
      perform mpl_private.integer_score(p_details->'minutes','Carrom duration in minutes',1,15);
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

create function mpl_private.refresh_progression(p_season uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_slot record;
begin
  if exists (
    with recursive edges as (
      select s.match_id as dependent, s.source_match_id as required
      from public.match_slots s where s.season_id = p_season and s.source_match_id is not null
      union
      select s.match_id, m.id from public.match_slots s join public.matches m on m.pool_id = s.source_pool_id
      where s.season_id = p_season
    ), paths(dependent,required) as (
      select dependent,required from edges
      union
      select p.dependent,e.required from paths p join edges e on e.dependent = p.required
    ) select 1 from paths where dependent = required
  ) then raise exception 'Circular match or pool dependency'; end if;

  for v_slot in
    select s.id,m.code,m.status,
      case s.source when 'direct' then s.entry_id when 'manual' then s.entry_id
        when 'pool' then q.entry_id
        when 'winner' then case r.advancement_side when 1 then r.entry_a when 2 then r.entry_b end
        when 'loser' then case r.advancement_side when 1 then r.entry_b when 2 then r.entry_a end
      end as next_entry
    from public.match_slots s join public.matches m on m.id = s.match_id
    left join public.match_results r on r.match_id = s.source_match_id
    left join public.mpl_pool_standings q on q.pool_id = s.source_pool_id and q.qualified_rank = s.pool_rank
    where s.season_id = p_season
  loop
    if v_slot.status in ('in_progress','completed') then
      if exists (select 1 from public.match_slots where id = v_slot.id and resolved_entry_id is distinct from v_slot.next_entry) then
        raise exception 'Resolve started or completed downstream match % before changing its participants',v_slot.code;
      end if;
    else
      update public.match_slots set resolved_entry_id = v_slot.next_entry
      where id = v_slot.id and resolved_entry_id is distinct from v_slot.next_entry;
    end if;
  end loop;

  if exists (
    select 1 from public.match_slots s join public.matches m on m.id = s.match_id
    where s.season_id = p_season and m.status <> 'cancelled' and m.pool_id is not null and
      s.resolved_entry_id is not null and not exists (
        select 1 from public.pool_entries pe where pe.pool_id = m.pool_id and pe.entry_id = s.resolved_entry_id)
  ) then raise exception 'A pool match participant must be assigned to its pool'; end if;

  if exists (
    select 1 from public.match_slots s join public.matches m on m.id = s.match_id
    where s.season_id = p_season and m.status <> 'cancelled' and s.resolved_entry_id is not null
    group by s.match_id,s.resolved_entry_id having count(*) > 1
  ) then raise exception 'A participant cannot play both sides of a match'; end if;

  if exists (
    select 1 from public.match_slots s join public.matches m on m.id = s.match_id
    join public.sports sport on sport.id = s.sport_id
    where s.season_id = p_season and sport.code = 'carrom' and m.match_date is not null
      and m.status not in ('cancelled','postponed') and s.resolved_entry_id is not null
    group by m.match_date,s.resolved_entry_id having count(*) > 1
  ) then raise exception 'A Carrom pair cannot play twice on the same day'; end if;
end $$;

create function mpl_private.check_match_ready(p_match uuid) returns void
language plpgsql set search_path = ''
as $$ begin
  if (select count(*) from public.match_slots where match_id = p_match and resolved_entry_id is not null) <> 2 then
    raise exception 'Both participants must be decided';
  end if;
  if exists (
    select 1 from public.match_slots s join public.sports sp on sp.id = s.sport_id
    left join public.entry_members em on em.entry_id = s.resolved_entry_id
    where s.match_id = p_match group by s.id,sp.code
    having count(em.id) < case when sp.code in ('tt','carrom') then 2 else 1 end
        or (sp.code <> 'cricket' and count(em.id) > case when sp.code = 'chess' then 1 else 2 end)
  ) then raise exception 'Both participants need complete rosters'; end if;
end $$;

create function public.mpl_preview_result(p_season uuid, p_match uuid, p_details jsonb, p_advancement smallint default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_match public.matches;
begin
  if not mpl_private.is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  select * into strict v_match from public.matches where season_id = p_season and id = p_match;
  if v_match.status not in ('scheduled','in_progress','completed') then raise exception 'Match cannot accept a result'; end if;
  perform mpl_private.check_match_ready(p_match);
  return mpl_private.evaluate(v_match,p_details,p_advancement);
end $$;

create function public.mpl_confirm_result(
  p_season uuid, p_revision bigint, p_match uuid, p_details jsonb,
  p_reason text default null, p_advancement smallint default null
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_revision bigint;
  v_match public.matches;
  v_old public.match_results;
  v_result public.match_results;
  v_score jsonb;
  v_a uuid;
  v_b uuid;
begin
  v_revision := mpl_private.lock_season(p_season,null);
  select * into strict v_match from public.matches where season_id = p_season and id = p_match;
  if v_match.status not in ('scheduled','in_progress','completed') then raise exception 'Match cannot accept a result'; end if;
  perform mpl_private.check_match_ready(p_match);
  v_score := mpl_private.evaluate(v_match,p_details,p_advancement);
  select * into v_old from public.match_results where match_id = p_match;
  if v_old.id is not null and v_score = jsonb_build_object(
    'winner_side',v_old.winner_side,'advancement_side',v_old.advancement_side,
    'score_a',v_old.score_a,'score_b',v_old.score_b,'details',v_old.details
  ) then return to_jsonb(v_old); end if;
  if v_revision is distinct from p_revision then
    raise exception 'Tournament changed. Refresh and try again.' using errcode = '40001';
  end if;
  if v_old.id is not null or p_advancement is not null then perform mpl_private.require_reason(p_reason); end if;
  select resolved_entry_id into strict v_a from public.match_slots where match_id = p_match and side = 1;
  select resolved_entry_id into strict v_b from public.match_slots where match_id = p_match and side = 2;
  insert into public.match_results (season_id,sport_id,match_id,entry_a,entry_b,winner_side,advancement_side,score_a,score_b,details)
  values (p_season,v_match.sport_id,p_match,v_a,v_b,(v_score->>'winner_side')::smallint,(v_score->>'advancement_side')::smallint,
    (v_score->>'score_a')::numeric,(v_score->>'score_b')::numeric,v_score->'details')
  on conflict (match_id) do update set winner_side = excluded.winner_side, advancement_side = excluded.advancement_side,
    score_a = excluded.score_a, score_b = excluded.score_b, details = excluded.details
  returning * into v_result;
  update public.matches set status = 'completed' where id = p_match and status <> 'completed';
  perform mpl_private.refresh_progression(p_season);
  perform mpl_private.audit(p_season,case when v_old.id is null then 'result.confirm' else 'result.correct' end,
    p_match,coalesce(nullif(btrim(p_reason),''),v_result.details->>'note'),
    case when v_old.id is not null then to_jsonb(v_old) end,to_jsonb(v_result));
  return to_jsonb(v_result);
end $$;

create function public.mpl_reopen_match(p_season uuid, p_revision bigint, p_match uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
  v_result jsonb;
begin
  perform mpl_private.lock_season(p_season,coalesce(p_revision,-1));
  perform mpl_private.require_reason(p_reason);
  select status into strict v_status from public.matches where season_id = p_season and id = p_match;
  if v_status not in ('in_progress','completed') then raise exception 'Only a started or completed match can be reopened'; end if;
  delete from public.match_results r where match_id = p_match returning to_jsonb(r) into v_result;
  update public.matches set status = 'scheduled' where id = p_match;
  perform mpl_private.refresh_progression(p_season);
  perform mpl_private.audit(p_season,'match.reopen',p_match,p_reason,
    jsonb_build_object('status',v_status,'result',v_result),jsonb_build_object('status','scheduled'));
end $$;

revoke execute on all functions in schema mpl_private from public, anon, authenticated;
grant execute on function mpl_private.is_admin() to anon, authenticated;
revoke execute on function public.mpl_preview_result(uuid,uuid,jsonb,smallint),
  public.mpl_confirm_result(uuid,bigint,uuid,jsonb,text,smallint), public.mpl_reopen_match(uuid,bigint,uuid,text)
  from public, anon, authenticated;
grant execute on function public.mpl_preview_result(uuid,uuid,jsonb,smallint),
  public.mpl_confirm_result(uuid,bigint,uuid,jsonb,text,smallint), public.mpl_reopen_match(uuid,bigint,uuid,text)
  to authenticated;
