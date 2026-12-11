-- Simplify organizer result entry while preserving historical scores and audit records.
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
      v_coin_tiebreak := p_details->>'tie_break_winner';
      v_winner := case when v_a < v_b then 1 when v_b < v_a then 2 end;
      v_clean := jsonb_build_object('a',v_a,'b',v_b,'coin_basis','remaining');
      if p_details ? 'minutes' and p_details->'minutes' <> 'null'::jsonb then
        v_clean := v_clean || jsonb_build_object('minutes',p_details->'minutes');
      end if;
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
      v_margin := coalesce((v_options->>'win_by')::int,2);
      v_cap := (v_options->>'point_cap')::int;
      v_needed := case when p_match.stage = 'final' then 2 else (coalesce((v_options->>'best_of')::int,1) + 1) / 2 end;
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
        v_clean := v_clean || jsonb_build_object('method','official','outcome',p_details->'outcome');
        if nullif(btrim(p_details->>'note'),'') is not null then
          v_clean := v_clean || jsonb_build_object('note',p_details->'note');
        end if;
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

create or replace function public.mpl_confirm_result(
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
  if v_score->'details'->>'coin_basis' = 'remaining' and not (v_score->'details' ? 'minutes')
    and v_old.details ? 'minutes' then
    v_score := jsonb_set(v_score,'{details,minutes}',v_old.details->'minutes');
  end if;
  if p_advancement is null and v_old.winner_side is null and v_old.advancement_side is not null
    and v_score->>'winner_side' is null then
    v_score := jsonb_set(v_score,'{advancement_side}',to_jsonb(v_old.advancement_side));
  end if;
  if v_old.id is not null and v_score = jsonb_build_object(
    'winner_side',v_old.winner_side,'advancement_side',v_old.advancement_side,
    'score_a',v_old.score_a,'score_b',v_old.score_b,'details',v_old.details
  ) then return to_jsonb(v_old); end if;
  if v_revision is distinct from p_revision then
    raise exception 'Tournament changed. Refresh and try again.' using errcode = '40001';
  end if;
  if p_advancement is not null then perform mpl_private.require_reason(p_reason); end if;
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
    p_match,coalesce(nullif(btrim(p_reason),''),v_result.details->>'note',
      case when v_old.id is not null then 'Result corrected'
        when v_result.details->>'method' = 'official' then 'Official cricket outcome recorded' end),
    case when v_old.id is not null then to_jsonb(v_old) end,to_jsonb(v_result));
  return to_jsonb(v_result);
end $$;

create or replace function public.mpl_reopen_match(p_season uuid, p_revision bigint, p_match uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
  v_result jsonb;
begin
  perform mpl_private.lock_season(p_season,coalesce(p_revision,-1));
  select status into strict v_status from public.matches where season_id = p_season and id = p_match;
  if v_status not in ('in_progress','completed') then raise exception 'Only a started or completed match can be reopened'; end if;
  delete from public.match_results r where match_id = p_match returning to_jsonb(r) into v_result;
  update public.matches set status = 'scheduled' where id = p_match;
  perform mpl_private.refresh_progression(p_season);
  perform mpl_private.audit(p_season,'match.reopen',p_match,coalesce(nullif(btrim(p_reason),''),'Match reopened'),
    jsonb_build_object('status',v_status,'result',v_result),jsonb_build_object('status','scheduled'));
end $$;
