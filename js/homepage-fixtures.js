import { connect, read } from './supabase-client.js';
import { describe, statusLabel } from './tournament.js';

const initial = window.MPL_FIXTURES || [];
const publishedFixtures = new Map(initial.map((entry, index) => [entry.id, { entry, index }]));
const publishedSides = window.MPL_FIXTURE_ENTRIES || {};

function formatFixtures(data) {
  const lookup = describe(data);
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
    const score = result ? `${result.score_a}–${result.score_b}${result.winner_side === null ? ' · Draw' : ''}` : '';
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
      score: score || (row.status !== 'scheduled' ? statusLabel[row.status] : '')
    };
  });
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
      loadedRevision = data?.season.published ? `${data.season.id}:${data.season.revision}` : null;
      const fixtures = data?.season.published ? formatFixtures(data) : initial;
      const payload = JSON.stringify(fixtures);
      if (payload === last) return;
      last = payload;
      document.dispatchEvent(new CustomEvent('mpl:fixtures', { detail: fixtures }));
    } catch (error) {
      console.warn('Unable to refresh fixtures from Supabase.', error.message);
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
