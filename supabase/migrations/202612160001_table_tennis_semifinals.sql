-- Use the actual game points to break ties in Table Tennis pools.
create or replace view public.mpl_result_points with (security_invoker = true) as
select r.season_id, r.sport_id, r.match_id, m.pool_id, e.id as entry_id, e.team_id,
  case when r.winner_side is null then 'draw' when r.winner_side = sides.side then 'win' else 'loss' end as outcome,
  case when sp.code = 'carrom' and r.details->>'coin_basis' = 'remaining' then 9 - sides.score_for
       when sp.code = 'tt' then coalesce(case sides.side when 1 then tt.a else tt.b end, sides.score_for)
       else sides.score_for end as score_for,
  case when sp.code = 'carrom' and r.details->>'coin_basis' = 'remaining' then 9 - sides.score_against
       when sp.code = 'tt' then coalesce(case sides.side when 1 then tt.b else tt.a end, sides.score_against)
       else sides.score_against end as score_against,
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
left join lateral (
  select sum((game->>'a')::numeric) as a, sum((game->>'b')::numeric) as b
  from jsonb_array_elements(case when sp.code = 'tt' then r.details->'games' end) game
) tt on true
join public.entries e on e.id = sides.entry_id
left join public.scoring_rules base on base.sport_id = r.sport_id and base.stage = 'all'
left join public.scoring_rules stage on stage.sport_id = r.sport_id and stage.stage = m.stage;

-- Update any installed Season 3 bracket. Fresh imports use the bundled fixture data.
do $$
declare
  v_season uuid;
  v_sport uuid;
  v_pool_a uuid;
  v_pool_b uuid;
  v_semi_a uuid;
  v_semi_b uuid;
  v_final uuid;
begin
  select id into v_season from public.seasons where slug = 'season-3' for update;
  if v_season is null then return; end if;
  select id into v_sport from public.sports where season_id = v_season and code = 'tt';
  if not exists (select 1 from public.matches where season_id = v_season and sport_id = v_sport) then return; end if;

  select id into strict v_pool_a from public.pools where season_id = v_season and sport_id = v_sport and name = 'Pool A';
  select id into strict v_pool_b from public.pools where season_id = v_season and sport_id = v_sport and name = 'Pool B';
  select id into strict v_final from public.matches where season_id = v_season and sport_id = v_sport and code = 'TT09' and stage = 'final';
  if exists (select 1 from public.matches where id = v_final and status in ('in_progress','completed')) then
    raise exception 'The Table Tennis final has started. Its bracket cannot be changed.';
  end if;

  update public.pools set qualify_count = 2 where id in (v_pool_a,v_pool_b);
  insert into public.matches(season_id,sport_id,code,stage,stage_label,match_date,session_label)
  values(v_season,v_sport,'TT-SF1','semi-final','Semi-final 1',date '2026-12-18','Lunch') returning id into v_semi_a;
  insert into public.matches(season_id,sport_id,code,stage,stage_label,match_date,session_label)
  values(v_season,v_sport,'TT-SF2','semi-final','Semi-final 2',date '2026-12-18','Lunch') returning id into v_semi_b;
  insert into public.match_slots(season_id,sport_id,match_id,side,source,source_pool_id,pool_rank) values
    (v_season,v_sport,v_semi_a,1,'pool',v_pool_a,1), (v_season,v_sport,v_semi_a,2,'pool',v_pool_b,2),
    (v_season,v_sport,v_semi_b,1,'pool',v_pool_b,1), (v_season,v_sport,v_semi_b,2,'pool',v_pool_a,2);

  update public.match_slots
    set source = 'winner', entry_id = null, source_pool_id = null, pool_rank = null,
        source_match_id = case side when 1 then v_semi_a else v_semi_b end
    where match_id = v_final;
  if (select count(*) from public.match_slots where match_id = v_final) <> 2 then
    raise exception 'The Table Tennis final must have two slots.';
  end if;
  update public.matches set match_date = date '2026-12-18', session_label = 'Tea', session_id = null, starts_at = null
    where id = v_final;

  perform mpl_private.refresh_progression(v_season);
  update public.seasons set revision = revision + 1 where id = v_season;
end $$;
