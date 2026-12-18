-- Carrom pairs can play a semi-final and final on the same day.
create or replace function mpl_private.refresh_progression(p_season uuid) returns void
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
      and m.stage in ('pool','league')
      and m.status not in ('cancelled','postponed') and s.resolved_entry_id is not null
    group by m.match_date,s.resolved_entry_id having count(*) > 1
  ) then raise exception 'A Carrom pair cannot play twice in pool or league matches on the same day'; end if;
end $$;
