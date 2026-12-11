-- Untagged historical results keep their original coin totals and confirmed winners.
create or replace view public.mpl_result_points with (security_invoker = true) as
select r.season_id, r.sport_id, r.match_id, m.pool_id, e.id as entry_id, e.team_id,
  case when r.winner_side is null then 'draw' when r.winner_side = sides.side then 'win' else 'loss' end as outcome,
  case when sp.code = 'carrom' and r.details->>'coin_basis' = 'remaining'
       then 9 - sides.score_for else sides.score_for end as score_for,
  case when sp.code = 'carrom' and r.details->>'coin_basis' = 'remaining'
       then 9 - sides.score_against else sides.score_against end as score_against,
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

create or replace function mpl_private.evaluate(p_match public.matches, p_details jsonb, p_advancement smallint)
returns jsonb language plpgsql stable set search_path = ''
as $$
declare
  v_code text;
  v_options jsonb := mpl_private.options(p_match);
  v_a int := 0;
  v_b int := 0;
  v_winner smallint;
  v_coin_tiebreak text;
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
      v_a := mpl_private.integer_score(p_details->'a','Side A remaining coins',0,9);
      v_b := mpl_private.integer_score(p_details->'b','Side B remaining coins',0,9);
      perform mpl_private.integer_score(p_details->'minutes','Carrom duration in minutes',1,coalesce((v_options->>'max_minutes')::int,15));
      v_coin_tiebreak := p_details->>'tie_break_winner';
      v_winner := case when v_a < v_b then 1 when v_b < v_a then 2 end;
      v_clean := jsonb_build_object('a',v_a,'b',v_b,'minutes',p_details->'minutes','coin_basis','remaining');
      if v_coin_tiebreak is not null then
        if v_a <> v_b or v_coin_tiebreak not in ('a','b') then
          raise exception 'Select a Carrom tie-break winner only when the remaining coin counts are equal';
        end if;
        v_winner := case when v_coin_tiebreak = 'a' then 1 else 2 end;
        v_clean := v_clean || jsonb_build_object('tie_break_winner',v_coin_tiebreak);
      elsif v_a = v_b and not coalesce((v_options->>'allow_draw')::boolean,false) then
        raise exception 'Equal remaining coins require a Carrom tie-break winner';
      end if;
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
  if v_code <> 'carrom' and (v_code <> 'cricket' or not (v_clean ? 'method')) then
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
