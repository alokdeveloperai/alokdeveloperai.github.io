import { connect, read } from './supabase-client.js';
import { describe, scoreLabel, statusLabel } from './tournament.js';

const initial = window.MPL_FIXTURES || [];
const publishedFixtures = new Map(initial.map((entry, index) => [entry.id, { entry, index }]));
const publishedSides = window.MPL_FIXTURE_ENTRIES || {};

function formatFixtures(data, lookup) {
  const sessions = new Map(data.schedule_sessions.map(session => [session.id, session]));
  const results = new Map(data.match_results.map(result => [result.match_id, result]));

  return data.matches.toSorted((a, b) =>
    (publishedFixtures.get(a.code)?.index ?? Infinity) - (publishedFixtures.get(b.code)?.index ?? Infinity)
    || (a.starts_at || '99:00').localeCompare(b.starts_at || '99:00')
    || a.code.localeCompare(b.code, 'en', { numeric: true })).map(row => {
    const initialCard = publishedFixtures.get(row.code)?.entry;
    const sides = lookup.slots.get(row.id) || [];
    const result = results.get(row.id);
    const sport = lookup.sports.get(row.sport_id)?.code;
    const names = sides.map((slot, index) => {
      const display = initialCard?.[index === 0 ? 'a' : 'b'];
      if (slot.resolved_entry_id) {
        const name = lookup.entryName(slot.resolved_entry_id);
        return publishedSides[row.code]?.[index] === name && display ? display : name;
      }
      if (slot.source_match_id && display === `${lookup.matches.get(slot.source_match_id)?.code} ${slot.source}`) return display;
      if (slot.source_pool_id && slot.pool_rank === 1 && display?.startsWith(`${lookup.pools.get(slot.source_pool_id)?.name} `)) return display;
      return lookup.slotName(slot);
    });
    const undecided = sides.length !== 2 || sides.some(slot => !slot.resolved_entry_id);
    const score = result && (sport === 'cricket'
      ? `${scoreLabel(sport, result, 'a')} – ${scoreLabel(sport, result, 'b')}`
      : `${result.score_a}–${result.score_b}${sport === 'carrom' && result.details.coin_basis === 'remaining' ? ' coins remaining' : ''}`);
    const resultText = score && result.winner_side === null ? `${score} · Draw` : score;
    return {
      id: row.code,
      day: row.match_date ? Number(row.match_date.slice(-2)) : null,
      session: sessions.get(row.session_id)?.name || row.session_label || row.starts_at?.slice(0, 5) || 'Time to be decided',
      sport,
      stage: row.stage_label || (row.pool_id ? lookup.pools.get(row.pool_id)?.name : row.stage),
      a: names[0] || 'To be decided',
      b: names[1] || 'To be decided',
      text: sides.every(slot => !slot.resolved_entry_id) ? row.fixture_note : null,
      tbd: undecided,
      winner: result?.winner_side === 1 ? 'a' : result?.winner_side === 2 ? 'b' : '',
      score: resultText || (row.status !== 'scheduled' ? statusLabel[row.status] : '')
    };
  });
}

const initialStandings = window.MPL_RESULTS || {};

export function formatStandings(data, lookup = describe(data)) {
  const houses = {};
  const houseTotals = {};
  for (const row of data.mpl_leaderboard) {
    const team = lookup.teams.get(row.team_id);
    if (!team) continue;
    houses[team.slug] = Object.fromEntries(Object.entries(row.by_sport).map(([id, points]) => [lookup.sports.get(id)?.code, points]));
    houseTotals[team.slug] = { total: row.total, rank: row.rank };
  }

  const entryTotals = new Map();
  const tableTennisPoolMargins = new Map();
  for (const result of data.match_results) {
    const match = lookup.matches.get(result.match_id);
    const sport = lookup.sports.get(match?.sport_id)?.code;
    if (!sport || sport === 'cricket') continue;
    const margin = sport === 'tt'
      ? result.details.games.reduce((sum, game) => sum + game.a - game.b, 0)
      : sport === 'carrom' && result.details.coin_basis === 'remaining' ? result.score_b - result.score_a
        : result.score_a - result.score_b;
    for (const [i, id] of [result.entry_a, result.entry_b].entries()) {
      const side = i + 1;
      const stats = entryTotals.get(id) || { played: 0, won: 0, points: 0, netDifference: 0 };
      stats.played += 1;
      stats.won += Number(result.winner_side === side);
      const signedMargin = i === 0 ? margin : -margin;
      if (sport === 'chess') stats.points += Number(i === 0 ? result.score_a : result.score_b);
      else stats.netDifference += signedMargin;
      entryTotals.set(id, stats);
      if (sport === 'tt' && match.pool_id) {
        tableTennisPoolMargins.set(id, (tableTennisPoolMargins.get(id) || 0) + signedMargin);
      }
    }
  }

  const entries = {};
  for (const entry of data.entries) {
    const sport = lookup.sports.get(entry.sport_id)?.code;
    const team = lookup.teams.get(entry.team_id);
    if (!sport || sport === 'cricket' || !team) continue;
    const members = lookup.members.get(entry.id) || [];
    const names = members.map(member => lookup.players.get(member.player_id)?.name).filter(Boolean);
    (entries[sport] ||= []).push({
      id: entry.id, names: names.length ? names : [lookup.entryName(entry.id)], house: team.slug,
      stats: entryTotals.get(entry.id) || {}
    });
  }

  const pools = {};
  const poolEntries = (data.mpl_pool_standings || []).toSorted((a, b) =>
    lookup.pools.get(a.pool_id).name.localeCompare(lookup.pools.get(b.pool_id).name)
    || lookup.entryName(a.entry_id).localeCompare(lookup.entryName(b.entry_id)));
  for (const row of poolEntries) {
    const pool = lookup.pools.get(row.pool_id);
    const sport = lookup.sports.get(pool.sport_id)?.code;
    const pair = lookup.entryName(row.entry_id);
    const original = initialStandings.pools?.[sport]?.[pool.name]?.find(item => item.pair === pair);
    const rows = ((pools[sport] ||= {})[pool.name] ||= []);
    rows.push({ pair, entryId: row.entry_id, level: original?.level,
      stats: {
        played: row.played, won: row.won,
        ...(sport === 'chess' ? { points: row.points } : {
          netDifference: sport === 'tt' ? tableTennisPoolMargins.get(row.entry_id) || 0 : row.net_score
        })
      }
    });
  }

  const newest = [...data.match_results, ...data.point_adjustments].map(row => row.updated_at).sort().at(-1);
  const updated = newest ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit', timeZone: data.season.time_zone }).format(new Date(newest)) : '';
  return { houses, houseTotals, entries, pools, updated };
}

async function start() {
  const client = await connect();
  let timer;
  let request = 0;
  let loadedRevision;
  let last = '';
  async function refresh() {
    const current = ++request;
    try {
      const season = await read(client.from('seasons').select('id,revision').eq('slug', 'season-3').eq('published', true).maybeSingle());
      const revision = season ? `${season.id}:${season.revision}` : null;
      if (current !== request || revision === loadedRevision) return;
      const data = season ? await read(client.rpc('mpl_snapshot', { p_season: season.id })) : null;
      if (current !== request) return;
      let fixtures = initial;
      let results = initialStandings;
      if (data?.season.published) {
        const lookup = describe(data);
        fixtures = formatFixtures(data, lookup);
        results = formatStandings(data, lookup);
      }
      const payload = JSON.stringify({ fixtures, results });
      loadedRevision = data?.season.published ? `${data.season.id}:${data.season.revision}` : null;
      if (payload === last) return;
      last = payload;
      document.dispatchEvent(new CustomEvent('mpl:fixtures', { detail: fixtures }));
      document.dispatchEvent(new CustomEvent('mpl:results', { detail: results }));
    } catch (error) {
      console.warn('Unable to refresh fixtures and results from Supabase.', error.message);
    }
  }

  client.channel('mpl-homepage-fixtures')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'seasons' }, () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 120);
    })
    .subscribe(state => { if (state === 'SUBSCRIBED') refresh(); });
  // Poll the small revision record if the browser misses a Realtime event.
  setInterval(() => { if (!document.hidden) refresh(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  await refresh();
}

start().catch(error => { console.warn('Using the bundled MPL fixtures.', error.message); });
