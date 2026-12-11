export function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function indexById(rows) {
  return new Map(rows.map(row => [row.id, row]));
}

export function describe(data) {
  const teams = indexById(data.teams);
  const sports = indexById(data.sports);
  const players = indexById(data.players);
  const entries = indexById(data.entries);
  const matches = indexById(data.matches);
  const pools = indexById(data.pools);
  const members = new Map();
  const slots = new Map();
  for (const row of data.entry_members.toSorted((a, b) => a.position - b.position)) {
    if (!members.has(row.entry_id)) members.set(row.entry_id, []);
    members.get(row.entry_id).push(row);
  }
  for (const row of data.match_slots.toSorted((a, b) => a.side - b.side)) {
    if (!slots.has(row.match_id)) slots.set(row.match_id, []);
    slots.get(row.match_id).push(row);
  }

  function entryName(id) {
    const entry = entries.get(id);
    if (!entry) return 'To be decided';
    if (entry.label) return entry.label;
    if (sports.get(entry.sport_id)?.code === 'cricket') return teams.get(entry.team_id)?.name;
    return members.get(id)?.map(row => players.get(row.player_id)?.name).join(' & ') || teams.get(entry.team_id)?.name;
  }

  function slotName(slot) {
    if (slot.resolved_entry_id) return entryName(slot.resolved_entry_id);
    if (slot.source_match_id) return `${slot.source === 'winner' ? 'Winner' : 'Loser'} of ${matches.get(slot.source_match_id)?.code}`;
    if (slot.source_pool_id) return `${pools.get(slot.source_pool_id)?.name} qualifier ${slot.pool_rank}`;
    if (slot.source === 'manual') return 'Awaiting manual qualification';
    return 'To be decided';
  }

  return { teams, sports, players, entries, matches, pools, members, slots, entryName, slotName };
}

export const statusLabel = {
  scheduled: 'Scheduled',
  in_progress: 'In Progress',
  completed: 'Completed',
  postponed: 'Postponed',
  cancelled: 'Cancelled'
};

export function scoreLabel(code, result, side) {
  const value = result.details[side];
  if (code === 'cricket') return `${value.runs}/${value.wickets} · ${value.overs}.${value.balls} ov`;
  if (code === 'tt') {
    const games = result[`score_${side}`];
    return `${games} ${games === 1 ? 'game' : 'games'} · ${result.details.games.map(game => game[side]).join(', ')}`;
  }
  if (code === 'carrom') return `${value} coins${result.details.coin_basis === 'remaining' ? ' remaining' : ''}`;
  return String(result[`score_${side}`]);
}

export function dateLabel(day, options = { dateStyle: 'full' }) {
  return new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`));
}
