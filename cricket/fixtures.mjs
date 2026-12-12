import { read } from '../js/supabase-client.js';
import { describe } from '../js/tournament.js';

const playoffCodes = ['CR-SF1', 'CR-SF2', 'CR-F'];

export async function cricketTournament(client) {
  const season = await read(client.from('seasons').select('id').eq('slug', 'season-3').maybeSingle());
  if (!season) throw new Error('Season 3 is unavailable. Set up the published season in admin first.');
  const data = await read(client.rpc('mpl_snapshot', { p_season: season.id }));
  if (!data?.season.published) throw new Error('Publish Season 3 in the admin dashboard to open the scorecard.');
  const sport = data.sports.find(row => row.code === 'cricket');
  if (!sport) throw new Error('Add Cricket to the published season to open the scorecard.');
  const lookup = describe(data);
  const teams = new Map(data.entries.filter(entry => entry.sport_id === sport.id).map(entry => {
    const team = lookup.teams.get(entry.team_id);
    const players = (lookup.members.get(entry.id) || []).map(member => lookup.players.get(member.player_id)?.name).filter(Boolean);
    return [entry.id, { entry: entry.id, name: team.name, players }];
  }));
  const fixtures = playoffCodes.flatMap(code => {
    const row = data.matches.find(match => match.sport_id === sport.id && match.code === code);
    if (!row) return [];
    const slots = lookup.slots.get(row.id) || [];
    const sides = slots.map(slot => teams.get(slot.resolved_entry_id));
    const ready = ['scheduled', 'in_progress'].includes(row.status) &&
      sides.length === 2 && sides.every(team => team?.players.length >= 10);
    return [{ ...row, slots, sides, ready }];
  });
  const semifinals = fixtures.filter(fixture => fixture.stage === 'semi-final');
  const eligibleTeams = [...teams.values()].filter(team => team.players.length >= 10).sort((a, b) => a.name.localeCompare(b.name));
  const slots = semifinals.flatMap(fixture => fixture.slots);
  const canSetup = semifinals.length === 2 && eligibleTeams.length === 4 &&
    semifinals.every(fixture => fixture.status === 'scheduled' && fixture.slots.length === 2) &&
    slots.every(slot => slot.source === 'manual');
  return { client, season: data.season, fixtures, eligibleTeams, semifinalSlots: slots, canSetup,
    canDraw: canSetup && slots.every(slot => !slot.entry_id) };
}

export function drawCricketSemifinals(tournament) {
  return read(tournament.client.rpc('mpl_draw_cricket_semifinals', { p_season: tournament.season.id }));
}

export function setCricketSemifinals(tournament, entries) {
  return read(tournament.client.rpc('mpl_set_cricket_semifinals', {
    p_season: tournament.season.id, p_entries: entries, p_revision: tournament.season.revision
  }));
}
