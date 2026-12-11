import { connect, read } from './supabase-client.js';
import { dateLabel, describe, element, scoreLabel, statusLabel } from './tournament.js';

const get = id => document.getElementById(id);
const rosterGrid = document.querySelector('.teams-grid');
const dateOptions = document.querySelector('.date-options');
const seasonSelect = get('season-select');
const sportFilter = get('fixture-sport');
const teamFilter = get('fixture-team');
const liveStatus = get('tournament-status');
const sectionIds = ['fixture-list', 'result-list', 'bracket-list', 'pool-list'];
const crestPaths = {
  wanda: 'M19 22h26M19 29h26',
  thor: 'm22 22 10 8 10-8M32 30v13',
  ironman: 'M22 22h20v18H22zM27 27h10v8H27z',
  loki: 'm19 22 13 9 13-9M19 38l13-9 13 9'
};

function option(value, label) {
  return new Option(label, value);
}

function setOptions(select, choices, all) {
  const old = select.value;
  select.replaceChildren(...(all ? [option('', all)] : []), ...choices.map(row => option(row.id, row.name)));
  if ([...select.options].some(row => row.value === old)) select.value = old;
}

function crest(team) {
  const shell = element('span', 'team-crest');
  shell.setAttribute('aria-hidden', 'true');
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 64 72');
  for (const d of ['M32 3 56 12v20c0 16-11 28-24 36C19 60 8 48 8 32V12L32 3Z', crestPaths[team.slug]]) {
    if (!d) continue;
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  const letter = document.createElementNS(ns, 'text');
  letter.setAttribute('x', '32');
  letter.setAttribute('y', '56');
  letter.textContent = team.name[0];
  svg.append(letter);
  shell.append(svg);
  return shell;
}

function renderTeams(data, lookup) {
  const { teams, sports, members } = lookup;
  rosterGrid.replaceChildren(...data.teams.map((team, i) => {
    const card = element('a', 'team-card');
    card.href = '#rosters';
    card.dataset.team = team.id;
    const number = String(i + 1).padStart(2, '0');
    card.dataset.index = number;
    card.style.setProperty('--team-color', team.color);
    const channels = team.color.slice(1).match(/../g).map(channel => parseInt(channel, 16));
    const brightness = (299 * channels[0] + 587 * channels[1] + 114 * channels[2]) / 1000;
    if (brightness > 145) card.style.setProperty('--team-ink', 'var(--ink)');
    const indoor = new Set();
    const cricket = new Set();
    for (const entry of data.entries.filter(entry => entry.team_id === team.id)) {
      const target = sports.get(entry.sport_id).code === 'cricket' ? cricket : indoor;
      for (const member of members.get(entry.id) || []) target.add(member.player_id);
    }
    card.append(element('span', 'team-number', number), crest(team), element('span', 'team-name', team.name),
      element('span', 'team-color-label', team.color_label),
      element('span', 'team-stats', `${indoor.size} indoor / ${cricket.size} cricket`), element('span', 'team-arrow', '↗'));
    return card;
  }));
  if (!teams.size) rosterGrid.append(element('p', '', 'Teams will appear here once added.'));
}

function renderRosters(data, { sports, players, members }) {
  for (const panel of document.querySelectorAll('.sport-panel')) {
    const code = panel.id.replace('panel-', '');
    const sport = [...sports.values()].find(row => row.code === code);
    const tab = get(`tab-${code}`);
    tab.querySelector('.tab-detail').textContent = sport?.format_label || '';
    const heading = panel.querySelector('h3');
    heading.textContent = sport ? `${sport.name} · ${sport.format_label}` : tab.querySelector('.sport-tab-label').textContent.trim();
    const sportEntries = sport ? data.entries.filter(entry => entry.sport_id === sport.id) : [];
    panel.querySelector('.sport-header p').textContent = sportEntries.length ? sport.rules : 'No participants are published for this sport.';
    const grid = panel.querySelector('.roster-grid');
    grid.replaceChildren();
    for (const team of data.teams) {
      const teamEntries = sportEntries.filter(entry => entry.team_id === team.id);
      if (!teamEntries.length) continue;
      const col = element('div', 'roster-col');
      col.dataset.team = team.id;
      col.style.setProperty('--team-color', team.color);
      const list = element('ul');
      const heading = element('h4', '', team.name);
      if (code === 'cricket') heading.append(element('span', 'cricket-count', members.get(teamEntries[0].id)?.length || 0));
      col.append(heading, list);
      for (const entry of teamEntries) {
        const roster = members.get(entry.id) || [];
        for (const [i, member] of roster.entries()) {
          const name = players.get(member.player_id).name;
          const avatar = element('span', 'player-avatar', name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase());
          avatar.setAttribute('aria-hidden', 'true');
          const item = element('li');
          item.append(avatar, element('span', 'player-name', i && ['tt', 'carrom'].includes(code) ? `& ${name}` : name));
          if (member.tier) item.append(element('span', `tier tier-${member.tier.toLowerCase()}`, member.tier));
          if (code === 'chess' && data.entry_members.some(row => row.player_id === member.player_id && ['tt', 'carrom'].includes(sports.get(row.sport_id)?.code))) {
            const crossover = element('span', 'cross-enter', '*');
            crossover.title = 'Also in Carrom or Table Tennis';
            item.append(crossover);
          }
          if (code === 'cricket' && !data.entry_members.some(row => row.player_id === member.player_id && row.sport_id !== sport.id)) {
            item.append(element('span', 'cricket-only', 'C'));
          }
          list.append(item);
        }
        if (code === 'cricket') {
          const assigned = data.team_members.filter(row => row.team_id === team.id && !roster.some(member => member.player_id === row.player_id));
          for (const row of assigned) {
            const item = element('li');
            item.append(element('span', 'player-name', players.get(row.player_id).name), element('span', 'no-cricket', 'No cricket'));
            list.append(item);
          }
        }
      }
      grid.append(col);
    }
  }
}

function dateRange(season) {
  const dates = [];
  const current = new Date(`${season.starts_on}T00:00:00Z`);
  while (current.toISOString().slice(0, 10) <= season.ends_on) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

function renderDates(season, allDates, selected) {
  const { starts_on: start, ends_on: end } = season;
  const seasonName = season.name.replace(/^season\s*/i, '');
  const shortName = /^\d+$/.test(seasonName) ? `S${seasonName.padStart(2, '0')}` : 'MPL';
  const year = start.slice(0, 4);
  const lastYear = end.slice(0, 4);
  const yearLabel = year === lastYear ? year : `${year}–${lastYear}`;
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const fullMonth = day => dateLabel(day, { month: 'long' });
  const shortMonth = day => dateLabel(day, { month: 'short' });
  document.querySelector('.season-link span').textContent = seasonName;
  document.querySelector('.footer-wordmark span').textContent = seasonName;
  document.querySelector('.edition-year').textContent = yearLabel;
  document.querySelector('.edition-date').textContent = start === end ? `${start.slice(-2)} ${shortMonth(start)}`
    : sameMonth ? `${start.slice(-2)}—${end.slice(-2)} ${shortMonth(end)}`
      : `${start.slice(-2)} ${shortMonth(start)} – ${end.slice(-2)} ${shortMonth(end)}`;
  get('hero-year').textContent = yearLabel;
  get('hero-season').textContent = season.name;
  get('emblem-season').textContent = shortName;
  document.title = `${season.name} · Mindpath Premier League`;
  document.querySelector('.date-board-kicker').textContent = season.name;
  const range = document.querySelector('.date-board-range');
  range.replaceChildren(start.slice(-2));
  if (start !== end) range.append(element('span', '', '—'), end.slice(-2));
  document.querySelector('.date-board-month').replaceChildren(
    sameMonth ? fullMonth(start) : `${fullMonth(start)} – ${fullMonth(end)}`, element('b', '', yearLabel));
  document.querySelector('.date-board-foot').textContent = season.time_zone;
  dateOptions.replaceChildren(...[...allDates, 'unscheduled'].map(day => {
    const button = element('button', '', day === 'unscheduled' ? 'TBD' : day.slice(-2));
    button.type = 'button';
    button.dataset.date = day;
    button.setAttribute('aria-label', day === 'unscheduled' ? 'Unscheduled fixtures' : dateLabel(day));
    button.setAttribute('aria-pressed', String(day === selected));
    return button;
  }));
  const now = new Date().toLocaleDateString('sv-SE', { timeZone: season.time_zone });
  const until = Math.round((Date.parse(start) - Date.parse(now)) / 86400000);
  get('countdown-value').textContent = until > 0 ? until : now <= end ? 'On' : '—';
  get('countdown-label').textContent = until > 0 ? `day${until === 1 ? '' : 's'} until play` : now <= end ? 'tournament in progress' : 'tournament dates have passed';
}

function matchCard(match, result, lookup) {
  const card = element('article', 'match-card');
  const code = lookup.sports.get(match.sport_id)?.code;
  card.append(element('h4', '', `${match.code} · ${lookup.sports.get(match.sport_id)?.name}`),
    element('p', 'match-meta', [lookup.pools.get(match.pool_id)?.name || match.stage,
      match.match_date && dateLabel(match.match_date, { month: 'short', day: 'numeric' }), match.starts_at?.slice(0, 5), statusLabel[match.status]].filter(Boolean).join(' · ')));
  for (const slot of lookup.slots.get(match.id) || []) {
    const row = element('div', `match-side${result?.winner_side === slot.side ? ' match-winner' : ''}`);
    row.append(element('span', '', lookup.slotName(slot)));
    if (result) row.append(element('strong', '', scoreLabel(code, result, slot.side === 1 ? 'a' : 'b')));
    card.append(row);
  }
  if (result?.winner_side === null) {
    const side = lookup.slots.get(match.id)?.find(slot => slot.side === result.advancement_side);
    card.append(element('p', 'match-meta', side ? `Draw · ${lookup.slotName(side)} advances` : 'Draw'));
  }
  if (code === 'carrom' && result) card.append(element('p', 'match-meta', `${result.details.minutes} minutes`));
  if (result?.details.note) card.append(element('p', 'match-meta', result.details.note));
  return card;
}

function renderFixtures(data, lookup, date, results) {
  get('selected-date').textContent = date === 'unscheduled' ? 'Unscheduled fixtures' : dateLabel(date);
  const list = get('fixture-list');
  list.replaceChildren();
  const sessions = data.schedule_sessions.filter(row => row.session_date === date);
  const fixtures = data.matches.filter(match => (match.match_date || 'unscheduled') === date &&
    (!sportFilter.value || match.sport_id === sportFilter.value) &&
    (!teamFilter.value || lookup.slots.get(match.id)?.some(slot => lookup.entries.get(slot.resolved_entry_id)?.team_id === teamFilter.value)));
  const schedule = [...sessions.map(row => ({ row, time: row.starts_at, session: true })),
    ...fixtures.map(row => ({ row, time: row.starts_at || '99', session: false }))];
  for (const { row, session } of schedule.sort((a, b) => a.time.localeCompare(b.time))) {
    if (session) {
      list.append(element('p', 'match-meta', `${row.starts_at.slice(0, 5)}–${row.ends_at.slice(0, 5)} · ${row.name}`));
    } else {
      const card = matchCard(row, results.get(row.id), lookup);
      const block = sessions.find(item => item.id === row.session_id);
      if (block) card.append(element('p', 'match-meta', block.name));
      list.append(card);
    }
  }
  if (!fixtures.length) list.append(element('p', '', 'No fixtures match this selection.'));
}

function renderResultsAndBrackets(data, lookup, results) {
  const list = get('result-list');
  const brackets = get('bracket-list');
  list.replaceChildren();
  brackets.replaceChildren();
  const matches = data.matches.toSorted((a, b) => (a.match_date || '').localeCompare(b.match_date || '') || a.code.localeCompare(b.code));
  for (const match of matches.filter(match => results.has(match.id)).reverse()) {
    list.append(matchCard(match, results.get(match.id), lookup));
  }
  if (!list.children.length) list.append(element('p', '', 'Results will appear after confirmation.'));
  for (const sport of data.sports) {
    const sportMatches = matches.filter(match => match.sport_id === sport.id);
    if (!sportMatches.length) continue;
    const group = element('section', 'bracket-sport');
    group.append(element('h3', '', sport.name));
    const stages = ['pool', 'league', 'winners', 'losers', 'quarter-final', 'semi-final', 'third-place', 'final'];
    for (const stage of stages) {
      const stageMatches = sportMatches.filter(match => match.stage === stage);
      const groups = new Map();
      for (const match of stageMatches) {
        const label = lookup.pools.get(match.pool_id)?.name || stage;
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(match);
      }
      for (const [label, groupMatches] of groups) {
        const column = element('section', 'bracket-stage');
        column.append(element('h4', '', label));
        for (const match of groupMatches) column.append(matchCard(match, results.get(match.id), lookup));
        group.append(column);
      }
    }
    brackets.append(group);
  }
  if (!brackets.children.length) brackets.append(element('p', '', 'Brackets will appear once fixtures are published.'));
}

function renderStandings(data, lookup) {
  const standings = document.querySelector('.standings');
  const head = element('div', 'standings-head');
  for (const label of ['Team', 'Pos.', 'Pts.']) head.append(element('span', '', label));
  standings.replaceChildren(head);
  for (const row of data.mpl_leaderboard.toSorted((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))) {
    const team = lookup.teams.get(row.team_id);
    const item = element('div', 'standing-row');
    const name = element('span', '', `${team.name} ${team.color_label}`);
    const swatch = element('i', 'standing-swatch');
    swatch.style.backgroundColor = team.color;
    name.prepend(swatch);
    item.append(name, element('span', '', row.rank ?? '—'), element('span', '', row.rank === null ? '—' : row.total));
    standings.append(item);
    if (row.rank !== null) {
      const details = element('details', 'point-details');
      details.append(element('summary', '', `Points breakdown · ${team.name}`));
      for (const [sport, points] of Object.entries(row.by_sport)) {
        details.append(element('p', '', `${lookup.sports.get(sport).name} · ${points}`));
      }
      details.append(element('p', '', `Adjustments · ${row.adjustments}`));
      for (const adjust of data.point_adjustments.filter(adjust => adjust.team_id === team.id)) {
        details.append(element('p', '', `${lookup.sports.get(adjust.sport_id)?.name || 'Overall'} · ${adjust.points} · ${adjust.reason}`));
      }
      standings.append(details);
    }
  }
  if (standings.children.length === 1) standings.append(element('p', '', 'Standings are awaiting teams.'));
  const pools = get('pool-list');
  pools.replaceChildren();
  for (const pool of data.pools) {
    const wrap = element('div', 'pool-table');
    const table = element('table');
    const caption = element('caption', '', `${lookup.sports.get(pool.sport_id).name} · ${pool.name}`);
    const header = table.createTHead().insertRow();
    for (const label of ['Entry', 'Pos.', 'P', 'W', 'L', 'D', 'Pts.', 'Score for', 'Net score', 'Qualification']) {
      const th = element('th', '', label);
      th.scope = 'col';
      header.append(th);
    }
    table.prepend(caption);
    const body = table.createTBody();
    for (const row of data.mpl_pool_standings.filter(row => row.pool_id === pool.id).sort((a, b) => a.rank - b.rank)) {
      const tr = body.insertRow();
      for (const value of [lookup.entryName(row.entry_id), row.rank, row.played, row.won, row.lost, row.drawn, row.points,
        row.score_for, row.net_score, row.qualified_rank ? `Qualified · ${row.qualified_rank}` : row.qualification_status]) {
        tr.append(element('td', '', value));
      }
    }
    wrap.append(table);
    if (!body.rows.length) wrap.append(element('p', '', 'No entries are assigned to this pool.'));
    pools.append(wrap);
  }
  if (!pools.children.length) pools.append(element('p', '', 'No pools are published.'));
}

export async function startTournament(filterTeam) {
  let client;
  let data;
  let selectedDate;
  let selectedTeam = '';
  let request = 0;
  let refreshTimer;
  const refresh = get('refresh');

  function fixtures() {
    if (data) renderFixtures(data, describe(data), selectedDate, new Map(data.match_results.map(row => [row.match_id, row])));
  }

  function clear(message) {
    data = null;
    rosterGrid.replaceChildren();
    document.querySelectorAll('.sport-header h3, .sport-header p, .roster-grid, .date-board span, .standings')
      .forEach(node => node.replaceChildren());
    dateOptions.replaceChildren();
    get('selected-date').textContent = '';
    get('countdown-value').textContent = '—';
    get('countdown-label').textContent = '';
    for (const id of sectionIds) get(id).textContent = message;
    liveStatus.textContent = message;
  }

  async function load() {
    const current = ++request;
    if (!data) liveStatus.textContent = 'Loading tournament…';
    refresh.disabled = true;
    try {
      if (!client) {
        client = await connect();
        client.channel('mpl-public-seasons')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'seasons' }, () => {
            clearTimeout(refreshTimer);
            refreshTimer = setTimeout(load, 250);
          })
          .subscribe();
        setInterval(() => { if (!document.hidden) load(); }, 30000);
      }
      const seasons = await read(client.from('seasons').select('id,name').eq('published', true).order('starts_on', { ascending: false }));
      if (current !== request) return;
      setOptions(seasonSelect, seasons);
      seasonSelect.disabled = !seasons.length;
      const seasonId = seasonSelect.value;
      if (!seasonId) {
        clear('No season has been published yet.');
        return;
      }
      const snapshot = await read(client.rpc('mpl_snapshot', { p_season: seasonId }));
      if (current !== request) return;
      if (!snapshot?.season.published) {
        clear('This season is no longer published.');
        return;
      }
      if (data?.season.id !== snapshot.season.id) {
        selectedTeam = '';
        selectedDate = null;
      }
      data = snapshot;
      data.teams.sort((a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name));
      const lookup = describe(data);
      const results = new Map(data.match_results.map(row => [row.match_id, row]));
      const dates = dateRange(data.season);
      if (selectedDate !== 'unscheduled' && !dates.includes(selectedDate)) {
        const today = new Date().toLocaleDateString('sv-SE', { timeZone: data.season.time_zone });
        selectedDate = dates.includes(today) ? today : dates[0];
      }
      setOptions(sportFilter, data.sports, 'All sports');
      setOptions(teamFilter, data.teams, 'All teams');
      renderDates(data.season, dates, selectedDate);
      renderTeams(data, lookup);
      renderRosters(data, lookup);
      filterTeam(lookup.teams.has(selectedTeam) ? selectedTeam : '');
      fixtures();
      renderResultsAndBrackets(data, lookup, results);
      renderStandings(data, lookup);
      liveStatus.textContent = '';
    } catch (error) {
      if (current === request) clear(client ? 'Tournament data could not be loaded. Use Refresh to try again.' : error.message);
    } finally {
      if (current === request) refresh.disabled = false;
    }
  }

  rosterGrid.addEventListener('click', event => { selectedTeam = event.target.closest('.team-card')?.dataset.team || ''; });
  document.querySelector('.roster-reset').addEventListener('click', () => { selectedTeam = ''; });
  dateOptions.addEventListener('click', event => {
    const day = event.target.closest('button');
    if (!day) return;
    selectedDate = day.dataset.date;
    for (const button of dateOptions.children) button.setAttribute('aria-pressed', String(button === day));
    fixtures();
  });
  for (const filter of [sportFilter, teamFilter]) filter.addEventListener('change', fixtures);
  seasonSelect.addEventListener('change', load);
  refresh.addEventListener('click', load);
  await load();

}
