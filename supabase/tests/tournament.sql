\set ON_ERROR_STOP on
begin;

create function pg_temp.require(p_ok boolean,p_message text) returns void language plpgsql
as $$ begin if p_ok is distinct from true then raise exception 'Assertion failed: %',p_message; end if; end $$;

create function pg_temp.expect_error(p_sql text,p_message text) returns void language plpgsql
as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) > 0 then return; end if;
    raise;
  end;
  raise exception 'Expected error containing: %',p_message;
end $$;

insert into auth.users(id,email) values
  ('a3000000-0000-4000-a000-000000000001','mpl-test-admin@example.invalid'),
  ('a3000000-0000-4000-a000-000000000002','mpl-test-user@example.invalid');
insert into public.admin_users(user_id) values ('a3000000-0000-4000-a000-000000000001');
select id as seed_id from public.seasons where slug = 'season-3' \gset

select pg_temp.require((select count(*) = 45 from public.players where season_id = :'seed_id'), 'Seed players');
select pg_temp.require((select count(*) = 40 from public.entries where season_id = :'seed_id'), 'Seed entries');
select pg_temp.require((select count(*) = 96 from public.entry_members where season_id = :'seed_id'), 'Seed entry members');
select pg_temp.require((select count(*) = 4 from public.sports where season_id = :'seed_id'), 'Seed sports');

set local role anon;
select pg_temp.require((select count(*) = 0 from public.seasons where id = :'seed_id'), 'Draft season hidden');
select pg_temp.require(public.mpl_snapshot(:'seed_id') is null, 'Draft snapshot hidden');
select pg_temp.require((select count(*) = 0 from public.players where season_id = :'seed_id'), 'Draft rosters hidden');
select pg_temp.expect_error(format('update public.seasons set published=true where id=%L', :'seed_id'), 'permission denied');
select pg_temp.expect_error(format('select public.mpl_reopen_match(%L,0,null,null)', :'seed_id'), 'permission denied');

set local role authenticated;
select set_config('request.jwt.claim.sub','a3000000-0000-4000-a000-000000000002',true);
select pg_temp.require(not public.mpl_is_admin(), 'Authenticated spectator lacks admin grant');
select pg_temp.expect_error(format('select public.mpl_save(%L,0,''seasons'',%L,''{"published":true}'')', :'seed_id', :'seed_id'), 'Administrator access required');
select pg_temp.expect_error('select * from public.admin_users','permission denied');
select pg_temp.require((select count(*) = 0 from public.audit_logs), 'Audit rows hidden');

select set_config('request.jwt.claim.sub','a3000000-0000-4000-a000-000000000001',true);
select pg_temp.require(public.mpl_is_admin(), 'Admin grant is active');
select set_config('mpl.test_season', :'seed_id', true);

create function pg_temp.rev() returns bigint language sql
as $$ select revision from public.seasons where id = current_setting('mpl.test_season')::uuid $$;
create function pg_temp.save(p_entity text,p_values jsonb,p_id uuid default null,p_reason text default null)
returns uuid language sql
as $$ select public.mpl_save(current_setting('mpl.test_season')::uuid,pg_temp.rev(),p_entity,p_id,p_values,p_reason) $$;
create function pg_temp.confirm(p_match uuid,p_details jsonb,p_reason text default null,p_advance smallint default null)
returns jsonb language sql
as $$ select public.mpl_confirm_result(current_setting('mpl.test_season')::uuid,pg_temp.rev(),p_match,p_details,p_reason,p_advance) $$;

create function pg_temp.direct(p_a uuid,p_b uuid) returns jsonb language sql
as $$ select jsonb_build_array(jsonb_build_object('source','direct','side',1,'entry_id',p_a),
  jsonb_build_object('source','direct','side',2,'entry_id',p_b)) $$;

do $$
declare
  s uuid := current_setting('mpl.test_season')::uuid;
  chess uuid := (select id from public.sports where season_id = s and code = 'chess');
  tt uuid := (select id from public.sports where season_id = s and code = 'tt');
  carrom uuid := (select id from public.sports where season_id = s and code = 'carrom');
  cricket uuid := (select id from public.sports where season_id = s and code = 'cricket');
  ch uuid[] := array(select id from public.entries where sport_id = chess order by id limit 4);
  t uuid[] := array(select id from public.entries where sport_id = tt order by id limit 2);
  c uuid[] := array(select id from public.entries where sport_id = carrom order by id limit 4);
  cr uuid[] := array(select id from public.entries where sport_id = cricket order by id limit 2);
  pool uuid;
  pool_a uuid;
  f1 uuid;
  f2 uuid;
  final uuid;
  loser_match uuid;
  qualifier uuid;
  fixture uuid;
  league_match uuid;
  carrom_semi_a uuid;
  carrom_semi_b uuid;
  carrom_final uuid;
  rev_before bigint;
  other_season uuid;
  win_a jsonb := '{"outcome":"side_a"}';
  win_b jsonb := '{"outcome":"side_b"}';
  draw_match jsonb := '{"outcome":"draw"}';
  tt_score jsonb := '{"games":[{"a":21,"b":16},{"a":18,"b":21},{"a":23,"b":21}]}';
  cricket_score jsonb := '{"a":{"runs":80,"wickets":4,"overs":10,"balls":0},"b":{"runs":75,"wickets":6,"overs":9,"balls":4}}';
begin
  other_season := public.mpl_create_season('test-other','Test season','2027-01-01','2027-01-02','Asia/Kolkata');
  perform pg_temp.expect_error(format(
    'select public.mpl_save(%L,1,''matches'',null,%L)',other_season,
    jsonb_build_object('sport_id',chess,'code','XX01','stage','final','slots',pg_temp.direct(ch[1],ch[2]))), 'foreign key');
  perform pg_temp.save('seasons','{"published":true}',s);
  pool := pg_temp.save('pools',jsonb_build_object('sport_id',chess,'name','Pool A','qualify_count',1));
  pool_a := pg_temp.save('pool_entries',jsonb_build_object('sport_id',chess,'pool_id',pool,'entry_id',ch[1]));
  perform pg_temp.save('pool_entries',jsonb_build_object('sport_id',chess,'pool_id',pool,'entry_id',ch[2]));
  f1 := pg_temp.save('matches',jsonb_build_object('sport_id',chess,'code','CH01','stage','pool','pool_id',pool,'slots',pg_temp.direct(ch[1],ch[2])));
  f2 := pg_temp.save('matches',jsonb_build_object('sport_id',chess,'code','CH02','stage','winners','slots',pg_temp.direct(ch[3],ch[4])));
  final := pg_temp.save('matches',jsonb_build_object('sport_id',chess,'code','CH09','stage','final','slots',jsonb_build_array(
    jsonb_build_object('side',1,'source','winner','source_match_id',f1),
    jsonb_build_object('side',2,'source','winner','source_match_id',f2))));
  loser_match := pg_temp.save('matches',jsonb_build_object('sport_id',chess,'code','CH10','stage','losers','slots',jsonb_build_array(
    jsonb_build_object('side',1,'source','loser','source_match_id',f1),
    jsonb_build_object('side',2,'source','loser','source_match_id',f2))));
  qualifier := pg_temp.save('matches',jsonb_build_object('sport_id',chess,'code','CH17','stage','semi-final','slots',jsonb_build_array(
    jsonb_build_object('side',1,'source','pool','source_pool_id',pool,'pool_rank',1),
    jsonb_build_object('side',2,'source','direct','entry_id',ch[3]))));
  perform pg_temp.require((select resolved_entry_id is null from public.match_slots where match_id = final and side = 1), 'Unresolved bracket placeholders');
  perform pg_temp.expect_error(format('select pg_temp.save(''matches'',%L,%L)',jsonb_build_object('slots',jsonb_build_array(
    jsonb_build_object('side',1,'source','winner','source_match_id',qualifier),
    jsonb_build_object('side',2,'source','direct','entry_id',ch[2]))),f1),'Circular match or pool dependency');

  perform pg_temp.expect_error(format('select pg_temp.save(''scoring_rules'',%L)',
    jsonb_build_object('sport_id',chess,'stage','pool','team_win',1,'team_draw',1,'team_loss',0)), 'Chess pool draws award either zero or half');
  rev_before := pg_temp.rev();
  perform pg_temp.confirm(f1,draw_match);
  perform public.mpl_confirm_result(s,rev_before,f1,draw_match);
  perform pg_temp.require(pg_temp.rev() = rev_before + 1, 'Duplicate confirmation changes no revision or points');
  perform pg_temp.save('pools','{"qualification_ready":true}',pool);
  perform pg_temp.require((select bool_and(points = 0.5 and tied and qualified_rank is null) from public.mpl_pool_standings where pool_id = pool), 'Chess pool draw stays tied');
  perform pg_temp.require((select array_agg(team_points) = array[0,0]::numeric[] from public.mpl_result_points where match_id = f1), 'Chess pool draw awards no overall points');
  league_match := pg_temp.save('matches',jsonb_build_object('sport_id',chess,'code','CH03','stage','league','slots',pg_temp.direct(ch[1],ch[3])));
  perform pg_temp.confirm(league_match,draw_match);
  perform pg_temp.require((select array_agg(team_points) = array[0.5,0.5]::numeric[] from public.mpl_result_points where match_id = league_match), 'Chess league draw awards half a point per side');
  perform pg_temp.require((select resolved_entry_id is null from public.match_slots where match_id = qualifier and side = 1), 'Qualification tie stays unresolved');
  perform pg_temp.expect_error(format('select pg_temp.save(''pool_entries'',''{"manual_rank":1}'',%L)',pool_a),'A reason is required');
  perform pg_temp.save('pool_entries','{"manual_rank":1}',pool_a,'Recorded playoff qualification');
  perform pg_temp.require((select resolved_entry_id = ch[1] from public.match_slots where match_id = qualifier and side = 1), 'Confirmed pool qualifier advances');
  perform pg_temp.confirm(f1,draw_match,'Recorded tiebreak',1::smallint);
  rev_before := pg_temp.rev();
  perform pg_temp.confirm(f1,draw_match);
  perform pg_temp.require(pg_temp.rev()=rev_before,'Saving an unchanged draw preserves any prior placement');
  perform pg_temp.confirm(f2,win_a);
  perform pg_temp.require((select resolved_entry_id = ch[2] from public.match_slots where match_id = loser_match and side = 1), 'Loser progresses');
  perform pg_temp.require((select resolved_entry_id = ch[1] from public.match_slots where match_id = final and side = 1), 'Winner progresses');
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L)',final,draw_match),'Chess draws are allowed only in pool and league');
  perform pg_temp.save('matches','{"status":"in_progress"}',final);
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L,''Score sheet correction'')',f1,win_b),'Resolve started or completed downstream match CH09');
  perform pg_temp.require((select winner_side is null from public.match_results where match_id = f1), 'Blocked correction rolls back');
  perform pg_temp.confirm(final,win_a);
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L,''Score sheet correction'')',f1,win_b),'Resolve started or completed downstream match CH09');
  perform public.mpl_reopen_match(s,pg_temp.rev(),final,null);
  perform pg_temp.require((select reason='Match reopened' from public.audit_logs
    where entity_id=final and action='match.reopen'),'Reopen generates an audit reason');
  perform pg_temp.confirm(f1,win_b);
  perform pg_temp.require((select resolved_entry_id = ch[2] from public.match_slots where match_id = final and side = 1), 'Correction reassigns unstarted final');
  perform pg_temp.require((select points = 1 from public.mpl_pool_standings where pool_id = pool and entry_id = ch[2]), 'Pool points recalculate after correction');
  perform pg_temp.save('pool_entries','{"manual_rank":null}',pool_a,'Automatic qualification after score correction');
  perform pg_temp.require((select resolved_entry_id = ch[2] from public.match_slots where match_id = qualifier and side = 1), 'Automatic qualification resolves a ranked pool after correction');
  perform pg_temp.require((select array_agg(team_points order by team_points) = array[0,1]::numeric[]
    from public.mpl_result_points where match_id = f1),'Winner earns one overall point and loser earns zero');
  perform pg_temp.require((select count(*) = 2 from public.audit_logs where entity_id = f1 and action = 'result.correct'
    and previous is not null and current is not null and reason is not null), 'Corrections are audited');

  fixture := pg_temp.save('matches',jsonb_build_object('sport_id',tt,'code','TT02','stage','league','slots',pg_temp.direct(t[1],t[2])));
  perform pg_temp.confirm(fixture,'{"games":[{"a":22,"b":20}]}');
  perform pg_temp.require((select winner_side=1 and score_a=1 from public.match_results where match_id=fixture),
    'TT league accepts a single game and uses the default deuce margin without setup');
  fixture := pg_temp.save('matches',jsonb_build_object('sport_id',tt,'code','TT01','stage','final','slots',pg_temp.direct(t[1],t[2])));
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L)',fixture,'{"games":[{"a":21,"b":20}]}'),'Invalid TT');
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L)',fixture,'{"games":[{"a":21,"b":17}]}'),'incomplete');
  perform pg_temp.confirm(fixture,tt_score);
  perform pg_temp.require((select score_a = 2 and score_b = 1 from public.match_results where match_id = fixture), 'TT final defaults to best of three');

  fixture := pg_temp.save('matches',jsonb_build_object('sport_id',carrom,'code','CA01','stage','league','match_date','2026-12-14','slots',pg_temp.direct(c[1],c[2])));
  perform pg_temp.expect_error(format('select pg_temp.save(''matches'',%L)',jsonb_build_object('sport_id',carrom,'code','CA02','stage','league',
    'match_date','2026-12-14','slots',pg_temp.direct(c[2],c[1]))),'Carrom pair cannot play twice');
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L)',fixture,'{"a":2,"b":10,"minutes":15}'),'Side B remaining coins');
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L)',fixture,'{"a":4,"b":4,"minutes":15}'),'Equal remaining coins');
  perform pg_temp.confirm(fixture,'{"a":2,"b":6}');
  perform pg_temp.require((select winner_side=1 and details->>'coin_basis'='remaining' and not details ? 'minutes'
    from public.match_results where match_id=fixture),'The side with fewer Carrom coins remaining wins without a duration');
  perform pg_temp.require((select score_for-score_against=4 and team_points=1 from public.mpl_result_points
    where match_id=fixture and entry_id=c[1]),'Carrom winner earns a positive coin difference');
  perform pg_temp.require((select score_for-score_against=-4 and team_points=0 from public.mpl_result_points
    where match_id=fixture and entry_id=c[2]),'Carrom loser takes a negative coin difference');

  perform pg_temp.confirm(fixture,'{"a":4,"b":4,"tie_break_winner":"b"}');
  perform pg_temp.require((select winner_side=2 from public.match_results where match_id=fixture),'Carrom tie-break winner is recorded');
  perform pg_temp.require((select bool_and(score_for=score_against) from public.mpl_result_points
    where match_id=fixture),'Carrom tie-break result has zero coin difference');

  carrom_semi_a := pg_temp.save('matches',jsonb_build_object('sport_id',carrom,'code','CA-SF1','stage','semi-final',
    'match_date','2026-12-18','slots',pg_temp.direct(c[1],c[2])));
  carrom_semi_b := pg_temp.save('matches',jsonb_build_object('sport_id',carrom,'code','CA-SF2','stage','semi-final',
    'match_date','2026-12-18','slots',pg_temp.direct(c[3],c[4])));
  carrom_final := pg_temp.save('matches',jsonb_build_object('sport_id',carrom,'code','CA-F','stage','final',
    'match_date','2026-12-18','slots',jsonb_build_array(
      jsonb_build_object('source','winner','side',1,'source_match_id',carrom_semi_a),
      jsonb_build_object('source','winner','side',2,'source_match_id',carrom_semi_b))));
  perform pg_temp.confirm(carrom_semi_a,'{"a":2,"b":5}');
  perform pg_temp.confirm(carrom_semi_b,'{"a":5,"b":2}');
  perform pg_temp.require((select array_agg(resolved_entry_id order by side) = array[c[1],c[4]]
    from public.match_slots where match_id=carrom_final),'Carrom semi-final winners advance to a final on the same day');

  fixture := pg_temp.save('matches',jsonb_build_object('sport_id',cricket,'code','CR01','stage','league','slots',pg_temp.direct(cr[1],cr[2])));
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L)',fixture,cricket_score),'Configure cricket');
  perform pg_temp.save('scoring_rules',jsonb_build_object('sport_id',cricket,'stage','all',
    'options','{"max_overs":10,"max_wickets":9,"allow_draw":true}'::jsonb));
  perform pg_temp.expect_error(format('select pg_temp.confirm(%L,%L)',fixture,jsonb_set(cricket_score,'{a,balls}','1')),'Overs limit exceeded');
  perform pg_temp.confirm(fixture,cricket_score);
  perform pg_temp.require((select score_a = 80 and winner_side = 1 from public.match_results where match_id = fixture),'Cricket result confirmed');
  perform pg_temp.confirm(fixture,cricket_score || '{"method":"official","outcome":"side_b"}'::jsonb);
  perform pg_temp.require((select winner_side=2 from public.match_results where match_id=fixture),
    'An official cricket outcome can be recorded without typing an explanation');
  perform pg_temp.confirm(fixture,jsonb_set(cricket_score,'{b,runs}','80'),'Confirm tied scores');
  perform pg_temp.require((select array_agg(team_points) = array[0,0]::numeric[] from public.mpl_result_points where match_id = fixture), 'Cricket draw awards no overall points');

  perform pg_temp.save('point_adjustments',jsonb_build_object('team_id',(select team_id from public.entries where id = cr[1]),'points',-1,'reason','Penalty test'));
  perform pg_temp.require((select adjustments = -1 from public.mpl_leaderboard where team_id = (select team_id from public.entries where id = cr[1])), 'Manual adjustment calculated');
  perform pg_temp.expect_error(format('select public.mpl_save(%L,%s,''seasons'',%L,''{"published":false}'')',s,rev_before,s),'Tournament changed');
end $$;

set local role anon;
select pg_temp.require((select count(*) = 45 from public.players where season_id = :'seed_id'), 'Published rosters readable');
select pg_temp.require((public.mpl_snapshot(:'seed_id')->'season'->>'published')::boolean,'Public snapshot includes published season');
select pg_temp.require((select count(distinct sport_id) = 4 from public.match_results where season_id = :'seed_id'),'All sports have a readable confirmed result');
select pg_temp.expect_error('select * from public.audit_logs','permission denied');
select pg_temp.expect_error('delete from public.match_results','permission denied');
set local role authenticated;
select set_config('request.jwt.claim.sub','a3000000-0000-4000-a000-000000000002',true);
select pg_temp.expect_error('insert into public.teams default values','permission denied');
select pg_temp.require((select count(*) = 0 from public.audit_logs),'Audit entries remain hidden from spectators');
rollback;
