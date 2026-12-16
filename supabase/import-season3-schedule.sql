-- Apply the migrations and draft seed first. Pass fixture_data and an MPL admin actor_id to psql.
begin;

create temporary table mpl_import_source (document jsonb not null) on commit drop;
insert into mpl_import_source values (:'fixture_data'::jsonb);
select set_config('request.jwt.claim.sub',(:'actor_id'::uuid)::text,true) is not null as audit_actor_set;

do $$
declare
  v_season uuid;
  v_wanda uuid;
  v_ans uuid;
  v_entry uuid;
  v_match uuid;
  v_sport uuid;
  v_pool uuid;
  v_source_match uuid;
  v_source_pool uuid;
  v_fixture jsonb;
  v_slot jsonb;
  v_side int;
begin
  select id into strict v_season from public.seasons where slug = 'season-3' for update;
  if not mpl_private.is_admin() then
    raise exception 'actor_id must identify an enabled MPL administrator';
  end if;
  if exists (select 1 from public.matches where season_id = v_season)
    or exists (select 1 from public.pools where season_id = v_season) then
    raise exception 'The Season 3 draft already has fixtures or pools. Existing records have been preserved.';
  end if;

  update public.players p set name = names.current_name
  from (values ('Rohit','Rohit Patidar'), ('Adesh K. Vishwakarma','Adesh Kumar Vishwakarma'),
    ('Gurusharan S. Rajput','Gurusharan Singh Rajput'), ('Divya','Divya Singhal')) names(old_name,current_name)
  where p.season_id = v_season and p.name = names.old_name;
  select id into strict v_wanda from public.teams where season_id = v_season and slug = 'wanda';
  insert into public.players(season_id,name) values (v_season,'Anusha Yadav') returning id into v_ans;
  insert into public.team_members(season_id,player_id,team_id) values (v_season,v_ans,v_wanda);
  select em.entry_id into strict v_entry from public.entry_members em
  join public.players p on p.id = em.player_id
  join public.sports sp on sp.id = em.sport_id
  where em.season_id = v_season and sp.code = 'carrom' and p.name = 'Rohit Patidar';
  update public.entry_members em set player_id = v_ans
  from public.players p
  where em.entry_id = v_entry and p.id = em.player_id and p.name = 'Rohit Patidar';
  update public.entries set label = 'Anusha Yadav & Pankaj Patel' where id = v_entry;

  create temporary table mpl_import_entries on commit drop as
  select e.id,s.code as sport,coalesce(e.label,string_agg(p.name,' & ' order by em.position)) as label
  from public.entries e
  join public.sports s on s.id = e.sport_id
  join public.entry_members em on em.entry_id = e.id
  join public.players p on p.id = em.player_id
  where e.season_id = v_season
  group by e.id,s.code;

  for v_fixture in select jsonb_array_elements(document->'pools') from mpl_import_source loop
    select id into strict v_sport from public.sports where season_id = v_season and code = v_fixture->>'sport';
    insert into public.pools(season_id,sport_id,name,qualify_count,qualification_ready,tiebreakers)
    values (v_season,v_sport,v_fixture->>'name',case when v_fixture->>'sport' = 'tt' then 2 else 1 end,true,
      case v_fixture->>'sport' when 'chess' then array['won'] else array['net_score'] end)
    returning id into v_pool;

    for v_slot in select jsonb_array_elements(v_fixture->'entries') loop
      select id into strict v_entry from mpl_import_entries
        where sport = v_fixture->>'sport' and label = v_slot #>> '{}';
      insert into public.pool_entries(season_id,sport_id,pool_id,entry_id)
      values(v_season,v_sport,v_pool,v_entry);
    end loop;
  end loop;

  insert into public.scoring_rules(season_id,sport_id,stage,pool_win,pool_draw,pool_loss,options)
  select v_season,id,'all',1,0,0,
    case code when 'carrom' then '{"max_minutes":20}'::jsonb
      else '{}'::jsonb end
  from public.sports where season_id = v_season and code in ('carrom','tt');

  insert into public.scoring_rules(season_id,sport_id,stage,team_win,team_draw,team_loss)
  select v_season,id,'pool',1,0.5,0
  from public.sports where season_id = v_season and code = 'chess';

  for v_fixture in select jsonb_array_elements(document->'matches') from mpl_import_source loop
    select id into strict v_sport from public.sports where season_id = v_season and code = v_fixture->>'sport';
    select id into v_pool from public.pools where season_id = v_season and sport_id = v_sport and name = v_fixture->>'pool';
    insert into public.matches(season_id,sport_id,code,stage,pool_id,match_date,status,session_label,stage_label,fixture_note)
    values(v_season,v_sport,v_fixture->>'id',v_fixture->>'stage',v_pool,
      (v_fixture->>'match_date')::date,'scheduled',v_fixture->>'session',v_fixture->>'stage_label',v_fixture->>'text');
  end loop;

  for v_fixture in select jsonb_array_elements(document->'matches') from mpl_import_source loop
    select id,sport_id into strict v_match,v_sport from public.matches where season_id = v_season and code = v_fixture->>'id';
    v_side := 0;
    for v_slot in select jsonb_array_elements(v_fixture->'slots') loop
      v_side := v_side + 1;
      select id into v_entry from mpl_import_entries where sport = v_fixture->>'sport' and label = v_slot->>'entry';
      select id into v_source_match from public.matches where season_id = v_season and code = v_slot->>'match';
      select id into v_source_pool from public.pools where season_id = v_season and sport_id = v_sport and name = v_slot->>'pool';
      if v_slot->>'kind' = 'direct' and v_entry is null then
        raise exception 'Unresolved published participant % for fixture %',v_slot->>'entry',v_fixture->>'id';
      end if;
      insert into public.match_slots(season_id,sport_id,match_id,side,source,entry_id,source_match_id,source_pool_id,pool_rank)
      values(v_season,v_sport,v_match,v_side,v_slot->>'kind',v_entry,v_source_match,v_source_pool,
        case when v_source_pool is not null then coalesce((v_slot->>'pool_rank')::int,1) end);
    end loop;
  end loop;

  perform mpl_private.refresh_progression(v_season);
  if (select count(*) from public.matches where season_id = v_season and status = 'scheduled') <> 45 then
    raise exception 'Expected all 45 fixtures outside the cricket playoffs to be Scheduled';
  end if;
  if (select count(*) from public.match_slots where season_id = v_season) <> 90 then
    raise exception 'Expected exactly two slots per match';
  end if;
  perform mpl_private.schedule_season3_cricket(v_season);
  perform mpl_private.audit(v_season,'fixtures.import',v_season,'Imported the Season 3 schedule, including the cricket playoffs',null,
    jsonb_build_object('matches',48,'status','scheduled'));
end $$;

commit;
