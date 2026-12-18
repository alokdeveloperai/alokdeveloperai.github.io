const tabs = Array.from(document.querySelectorAll('.sport-tab'));
const panels = Array.from(document.querySelectorAll('.sport-panel'));
const gamePanels = panels.filter(panel => panel.id !== 'panel-team');
const teamLinks = Array.from(document.querySelectorAll('.team-card'));
const rosterSection = document.querySelector('#rosters');
const teamTab = document.querySelector('#tab-team');
const teamRosterList = document.querySelector('#team-roster-list');
const resetFilter = document.querySelector('.roster-reset');
const dateButtons = Array.from(document.querySelectorAll('.date-options button'));
let selectedTeam = '';
let selectedGame = document.querySelector('.sport-tab.active');

function selectSport(tab, moveFocus = false) {
  const sport = tab.dataset.sport;
  if (tab !== teamTab) selectedGame = tab;

  tabs.forEach(item => {
    const isSelected = item === tab;
    item.classList.toggle('active', isSelected);
    item.setAttribute('aria-selected', String(isSelected));
    item.tabIndex = isSelected ? 0 : -1;
  });

  panels.forEach(panel => {
    const isSelected = panel.id === `panel-${sport}`;
    panel.hidden = !isSelected;
    panel.classList.toggle('active', isSelected);
  });

  if (moveFocus) tab.focus();
}

tabs.forEach(tab => {
  tab.addEventListener('click', () => selectSport(tab));
  tab.addEventListener('keydown', event => {
    const visible = tabs.filter(item => !item.hidden);
    const index = visible.indexOf(tab);
    let nextIndex;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % visible.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + visible.length) % visible.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = visible.length - 1;
    if (nextIndex === undefined) return;

    event.preventDefault();
    selectSport(visible[nextIndex], true);
  });
});

function filterTeam(team) {
  selectedTeam = team;
  rosterSection.classList.toggle('is-team-view', Boolean(team));
  teamTab.hidden = !team;
  resetFilter.hidden = !team;
  if (team) {
    activePlayer = '';
    playerSearch.value = '';
    showPlayerResults();
    renderPlayerProfile();
  }
  renderRosters();
  selectSport(team ? teamTab : selectedGame);
}

teamLinks.forEach(link => {
  link.addEventListener('click', () => {
    filterTeam(link.dataset.team);
    teamTab.focus({ preventScroll: true });
  });
});

resetFilter.addEventListener('click', () => {
  filterTeam('');
  selectedGame.focus();
});

const SPORT_NAMES = { carrom: 'Carrom', tt: 'Table tennis', chess: 'Chess', cricket: 'Cricket' };
const TEAM_NAMES = Object.fromEntries(teamLinks.map(link => [link.dataset.team, link.querySelector('.team-name').textContent.trim()]));
const STATUS_NAMES = {
  in_progress: 'In progress', completed: 'Completed',
  postponed: 'Postponed', cancelled: 'Cancelled'
};
const bundledPools = window.MPL_RESULTS?.pools || {};
const fixturesBody = document.querySelector('#fixtures-body');
const fixturesTitle = document.querySelector('#fixtures-title');
const selectedSummary = document.querySelector('#selected-summary');
const fixtureTeam = document.querySelector('#fixture-team');
const fixturePlayer = document.querySelector('#fixture-player');
const fixtureFilters = Array.from(document.querySelectorAll('.fixtures-filter button'));
const bracketSport = document.querySelector('#bracket-sport');
const bracketMatches = document.querySelector('#bracket-matches');
const playerSearch = document.querySelector('#player-search');
const playerSearchStatus = document.querySelector('#player-search-status');
const playerSearchResults = document.querySelector('#player-search-results');
const playerProfile = document.querySelector('#player-profile');
const fixtureIcons = Object.fromEntries(Object.keys(SPORT_NAMES).map(sport => [
  sport, document.querySelector(`.sport-tab .icon-${sport}`)?.outerHTML || ''
]));
const fixtureState = { day: 14, sport: 'all' };
const escapeText = text => String(text ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const normalize = text => text.trim().toLocaleLowerCase();
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const indiaDate = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata'
});

const todayParts = Object.fromEntries(indiaDate.formatToParts(new Date()).map(part => [part.type, part.value]));
const todayDate = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;

function matchDate(day, formatter = dayFormat) {
  return day === null ? 'Date to be decided' : formatter.format(new Date(Date.UTC(2026, 11, day)));
}

const bundledEntries = gamePanels.flatMap(panel => {
  const sport = panel.id.replace('panel-', '');
  return Array.from(panel.querySelectorAll('.roster-col')).flatMap(column => {
    const team = Object.keys(TEAM_NAMES).find(slug => column.classList.contains(`roster-${slug}`));
    const players = Array.from(column.querySelectorAll('.player-name'), item => ({ name: item.textContent.trim() }));
    const size = panel.classList.contains('is-doubles') ? 2 : 1;
    return Array.from({ length: Math.ceil(players.length / size) }, (_, index) => {
      const members = players.slice(index * size, (index + 1) * size);
      const label = members.map(member => member.name).join(' & ');
      const pool = Object.entries(bundledPools[sport] || {}).find(([, rows]) => rows.some(row => row.pair === label))?.[0];
      return { sport, team, pool, members };
    });
  });
});

const bundledFixtures = (window.MPL_FIXTURES || []).map(match => ({
  ...match,
  sides: (window.MPL_FIXTURE_ENTRIES?.[match.id] || []).map(label => {
    const players = label.split(' & ');
    const entry = bundledEntries.find(row => row.sport === match.sport && players.every(name => row.members.some(member => member.name === name)));
    return { name: label, players, team: entry?.team };
  }),
  status: match.score || match.winner ? 'completed' : 'scheduled'
}));
let fixtures = bundledFixtures;
let rosterEntries = bundledEntries;
let teamMembers = {};
let activePlayer = '';
let requestedFixture = new URLSearchParams(location.search).get('fixture');

function rosterPerson(member) {
  const person = document.createElement('div');
  person.className = 'roster-person';
  const avatar = document.createElement('span');
  avatar.className = 'player-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = member.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'player-name';
  button.dataset.player = member.name;
  button.textContent = member.name;
  person.append(avatar, button);
  return person;
}

function renderTeamRoster() {
  if (!selectedTeam) return;
  const members = teamMembers[selectedTeam] || rosterEntries.filter(entry => entry.team === selectedTeam)
    .flatMap(entry => entry.members.map(member => member.name));
  const names = [...new Set(members)].sort((a, b) => a.localeCompare(b));
  document.querySelector('#team-roster-heading').textContent = `${TEAM_NAMES[selectedTeam]} players`;
  document.querySelector('#team-roster-count').textContent = `${names.length} ${names.length === 1 ? 'player' : 'players'}`;
  teamRosterList.className = `roster-col team-player-roster roster-${selectedTeam}`;
  teamRosterList.querySelector('ul').replaceChildren(...names.map(name => {
    const row = document.createElement('li');
    row.className = 'roster-entry';
    row.append(rosterPerson({ name }));
    return row;
  }));
}

function renderRosters() {
  for (const panel of gamePanels) {
    const sport = panel.id.replace('panel-', '');
    for (const column of panel.querySelectorAll('.roster-col')) {
      const team = Object.keys(TEAM_NAMES).find(slug => column.classList.contains(`roster-${slug}`));
      column.hidden = Boolean(selectedTeam && team !== selectedTeam);
      const rows = rosterEntries.filter(entry => entry.sport === sport && entry.team === team);
      const list = column.querySelector('ul');
      list.replaceChildren(...rows.map(entry => {
        const row = document.createElement('li');
        row.className = 'roster-entry';
        row.append(...entry.members.map(rosterPerson));
        return row;
      }));
      if (!rows.length) {
        const empty = document.createElement('li');
        empty.className = 'roster-entry';
        empty.textContent = 'No players registered.';
        list.append(empty);
      }
    }
    const count = panel.querySelector('.sport-header > p:last-child');
    if (count?.classList.contains('sport-coords') === false) {
      const entries = rosterEntries.filter(entry => entry.sport === sport && (!selectedTeam || entry.team === selectedTeam));
      const teams = new Set(entries.map(entry => entry.team)).size;
      const doubles = panel.classList.contains('is-doubles');
      const total = doubles ? entries.length : entries.reduce((sum, entry) => sum + entry.members.length, 0);
      const unit = doubles ? 'pair' : 'player';
      count.textContent = `${total} ${unit}${total === 1 ? '' : 's'}${selectedTeam ? '' : ` across ${teams} teams`}`;
    }
  }
  renderTeamRoster();
}

function fixtureCard(match, bracket = false) {
  const status = Object.hasOwn(STATUS_NAMES, match.status) ? STATUS_NAMES[match.status] : '';
  const scorecard = match.sport === 'cricket' && ['CR-SF1', 'CR-SF2', 'CR-F'].includes(match.id);
  const side = (key, index) => {
    const entry = match.sides?.[index];
    const winner = match.winner === key;
    const name = entry?.name || match[key] || 'To be decided';
    const team = entry?.team && (TEAM_NAMES[entry.team] || entry.teamName);
    return `<div class="fx-side${winner ? ' is-winner' : ''}"><strong>${escapeText(name)}</strong>
      ${team && team !== name ? `<small>${escapeText(team)}</small>` : ''}
      ${winner ? '<span class="visually-hidden"> (winner)</span>' : ''}</div>`;
  };
  return `<li class="fx-card fx-${match.sport}${/final/i.test(match.stage || '') ? ' is-knockout' : ''}"${bracket ? '' : ` id="fixture-${escapeText(match.id)}" tabindex="-1"`}>
    <div class="fx-meta">
      <span class="fx-sport">${fixtureIcons[match.sport] || ''}${SPORT_NAMES[match.sport]}</span>
      <span class="fx-stage">${escapeText(match.stage)}</span>
      <span class="fx-id">${escapeText(match.id)}</span>
    </div>
    ${status ? `<p class="fx-status" data-status="${match.status}">${status}</p>` : ''}
    ${match.text ? `<p class="fx-pending">${escapeText(match.text)}</p>` :
      `<div class="fx-sides">${side('a', 0)}<span class="fx-vs">VS</span>${side('b', 1)}</div>`}
    ${bracket && match.references?.length ? `<p class="bracket-source">${match.references.map(escapeText).join(' · ')}</p>` : ''}
    ${match.score ? `<p class="fx-score">${escapeText(match.score)}</p>` : ''}
    ${scorecard ? `<a class="fx-scorecard" href="cricket/live.html?fixture=${encodeURIComponent(match.id)}" aria-label="Open cricket scorecard for ${escapeText(match.stage)}">Open scorecard <span aria-hidden="true">↗</span></a>` : ''}
  </li>`;
}

function renderFixtures() {
  const query = normalize(fixturePlayer.value);
  const team = fixtureTeam.value;
  const { day, sport } = fixtureState;
  const shown = fixtures.filter(match => match.day === day && (sport === 'all' || match.sport === sport)
    && (!team || match.sides?.some(side => side.team === team))
    && (!query || match.sides?.some(side => side.players.some(name => normalize(name).includes(query)))));
  fixturesTitle.textContent = matchDate(day);
  selectedSummary.textContent = `${shown.length} ${shown.length === 1 ? 'match' : 'matches'}`;
  if (!shown.length) {
    fixturesBody.innerHTML = '<p class="fx-empty">No fixtures match this selection.</p>';
    return;
  }
  const sessions = ['Lunch', 'Tea', ...new Set(shown.map(match => match.session).filter(session => !['Lunch', 'Tea'].includes(session)))];
  fixturesBody.innerHTML = sessions.map(name => [name, shown.filter(match => match.session === name)])
    .filter(([, list]) => list.length).map(([name, list]) => {
      const label = /^(Lunch|Tea)$/.test(name) ? `${name} session` : name;
      return `<section class="fx-session">
        <h4 class="fx-session-name"><span>${escapeText(label)}</span><i>${list.length} ${list.length === 1 ? 'match' : 'matches'}</i></h4>
        <ul class="fx-list">${list.map(match => fixtureCard(match)).join('')}</ul>
      </section>`;
    }).join('');
}

function bracketRound(match) {
  const stage = normalize(match.round || match.stage || '');
  if (/semi.?final/.test(stage)) return 'Semi-finals';
  if (/quarter.?final/.test(stage)) return 'Quarter-finals';
  if (/final/.test(stage)) return 'Finals';
  const sources = [stage, match.text, match.a, match.b, ...(match.references || [])].join(' ').toLowerCase();
  if (/\blosers?\b/.test(sources)) return 'Losers bracket';
  if (/\bwinners?\b/.test(sources)) return 'Winners bracket';
  return 'Opening rounds';
}

function renderBrackets() {
  const rounds = new Map();
  for (const match of fixtures.filter(match => match.sport === bracketSport.value)) {
    const round = bracketRound(match);
    if (!rounds.has(round)) rounds.set(round, []);
    rounds.get(round).push(match);
  }
  const order = ['Opening rounds', 'Winners bracket', 'Losers bracket', 'Quarter-finals', 'Semi-finals', 'Finals'];
  bracketMatches.innerHTML = order.filter(round => rounds.has(round)).map(round =>
    `<section class="bracket-round"><h3>${round}</h3><ul class="fx-list">${rounds.get(round).map(match => fixtureCard(match, true)).join('')}</ul></section>`
  ).join('') || '<p class="fx-empty">No bracket has been published for this game yet.</p>';
}

function playerNames() {
  const participants = rosterEntries.flatMap(entry => entry.members.map(member => member.name));
  return [...new Set([...participants, ...Object.values(teamMembers).flat()])].sort((a, b) => a.localeCompare(b));
}

function renderPlayerProfile() {
  const entries = rosterEntries.filter(entry => entry.members.some(member => member.name === activePlayer));
  const slug = entries[0]?.team || Object.keys(teamMembers).find(key => teamMembers[key].includes(activePlayer));
  playerProfile.hidden = !slug;
  if (!slug) return;
  const team = TEAM_NAMES[slug] || slug;
  const upcoming = fixtures.filter(match => (['in_progress', 'postponed'].includes(match.status)
    || (match.status === 'scheduled' && (match.day === null || `2026-12-${match.day}` >= todayDate)))
    && match.sides?.some(side => side.players.includes(activePlayer)))
    .sort((a, b) => (a.day ?? 99) - (b.day ?? 99) || a.session.localeCompare(b.session) || a.id.localeCompare(b.id));
  playerProfile.innerHTML = `<h3>${escapeText(activePlayer)}</h3>
    <p class="profile-team">${escapeText(team)}</p>
    ${entries.length ? `<ul class="profile-sports">${entries.map(entry => {
      const partner = ['carrom', 'tt'].includes(entry.sport)
        ? entry.members.filter(member => member.name !== activePlayer).map(member => member.name).join(', ') : '';
      return `<li><strong>${SPORT_NAMES[entry.sport]}</strong>${entry.pool ? ` · ${escapeText(entry.pool)}` : ''}${partner ? `<span>Partner · ${escapeText(partner)}</span>` : ''}</li>`;
    }).join('')}</ul>` : '<p>No game entries yet.</p>'}
    <h4>Upcoming matches</h4>${upcoming.length ? `<ul class="profile-matches">${upcoming.map(match =>
      `<li><button type="button" data-match="${escapeText(match.id)}">${escapeText(match.id)} · ${SPORT_NAMES[match.sport]} <span>${matchDate(match.day, shortDate)} · ${escapeText(match.session)}</span></button></li>`
    ).join('')}</ul>` : '<p>No upcoming matches assigned.</p>'}`;
}

function selectPlayer(name) {
  activePlayer = name;
  playerSearch.value = name;
  playerSearchResults.hidden = true;
  playerSearchStatus.textContent = '';
  renderPlayerProfile();
}

function showPlayerResults() {
  const query = normalize(playerSearch.value);
  const matches = query ? playerNames().filter(name => normalize(name).includes(query)) : [];
  playerSearchResults.replaceChildren(...matches.map(name => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.player = name;
    button.textContent = name;
    row.append(button);
    return row;
  }));
  playerSearchResults.hidden = !matches.length;
  playerSearchStatus.textContent = query && !matches.length ? 'No matching players.' : '';
}

for (const [slug, name] of Object.entries(TEAM_NAMES)) fixtureTeam.add(new Option(name, slug));
fixtureTeam.addEventListener('change', renderFixtures);
fixturePlayer.addEventListener('input', renderFixtures);
bracketSport.addEventListener('change', renderBrackets);

function showSport(sport) {
  fixtureState.sport = sport;
  fixtureFilters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.sport === sport)));
}
fixtureFilters.forEach(button => {
  button.addEventListener('click', () => {
    showSport(button.dataset.sport);
    renderFixtures();
  });
});

function selectDay(day) {
  document.querySelectorAll('.date-options button').forEach(button => {
    button.setAttribute('aria-pressed', String((button.dataset.day ? Number(button.dataset.day) : null) === day));
  });
  fixtureState.day = day;
  renderFixtures();
}

function revealFixture(id) {
  const match = fixtures.find(item => item.id === id);
  if (!match) return false;
  fixtureTeam.value = '';
  fixturePlayer.value = '';
  showSport(match.sport);
  selectDay(match.day);
  document.getElementById(`fixture-${match.id}`)?.focus();
  return true;
}

function updateDateButtons() {
  for (const button of dateButtons) {
    const count = fixtures.filter(match => match.day === Number(button.dataset.day)).length;
    button.querySelector('.dday').textContent = `${count} ${count === 1 ? 'match' : 'matches'}`;
  }
  const count = fixtures.filter(match => match.day === null).length;
  let undated = document.querySelector('#undated-fixtures');
  if (count && !undated) {
    undated = document.createElement('button');
    undated.id = 'undated-fixtures';
    undated.type = 'button';
    undated.innerHTML = '<span class="dow">Date</span><span class="dnum">—</span><span class="dday"></span>';
    undated.setAttribute('aria-label', 'Fixtures without a date');
    undated.addEventListener('click', () => selectDay(null));
    dateButtons[0].parentNode.append(undated);
  }
  if (count) {
    undated.setAttribute('aria-pressed', String(fixtureState.day === null));
    undated.querySelector('.dday').textContent = `${count} ${count === 1 ? 'match' : 'matches'}`;
  } else if (undated) {
    undated.remove();
    if (fixtureState.day === null) selectDay(Number(dateButtons[0].dataset.day));
  }
}

dateButtons.forEach(button => button.addEventListener('click', () => selectDay(Number(button.dataset.day))));
playerSearch.addEventListener('input', () => {
  activePlayer = '';
  renderPlayerProfile();
  showPlayerResults();
});
playerSearch.addEventListener('keydown', event => {
  const first = playerSearchResults.querySelector('button');
  if (event.key === 'Enter' && first && !playerSearchResults.hidden) {
    event.preventDefault();
    selectPlayer(first.dataset.player);
  }
});
document.querySelector('#rosters').addEventListener('click', event => {
  const player = event.target.closest('button[data-player]');
  if (player) {
    selectPlayer(player.dataset.player);
    playerSearch.focus();
  }
  const link = event.target.closest('button[data-match]');
  if (link) revealFixture(link.dataset.match);
});

document.addEventListener('mpl:fixtures', event => {
  fixtures = event.detail === window.MPL_FIXTURES ? bundledFixtures : event.detail;
  updateDateButtons();
  if (requestedFixture && revealFixture(requestedFixture)) requestedFixture = null;
  else renderFixtures();
  renderBrackets();
  renderPlayerProfile();
});
document.addEventListener('mpl:rosters', event => {
  rosterEntries = event.detail?.entries || bundledEntries;
  teamMembers = event.detail?.teamMembers || {};
  renderRosters();
  renderPlayerProfile();
  if (!playerSearchResults.hidden) showPlayerResults();
});

const today = dateButtons.find(button => todayDate === `2026-12-${button.dataset.day}`);
if (today) {
  today.classList.add('is-today');
  today.setAttribute('aria-current', 'date');
}
updateDateButtons();
if (requestedFixture && revealFixture(requestedFixture)) requestedFixture = null;
else selectDay(Number(today?.dataset.day || dateButtons[0].dataset.day));
renderRosters();
renderBrackets();

// ═══════════ LEADERBOARD ═══════════
(function leaderboard() {
  let results = window.MPL_RESULTS || {};
  const SPORTS = ['carrom', 'tt', 'chess', 'cricket'];
  const SPORT_NAMES = { carrom: 'Carrom', tt: 'Table tennis', chess: 'Chess', cricket: 'Cricket' };
  const HOUSE_NAMES = { wanda: 'Wanda', thor: 'Thor', ironman: 'Ironman', loki: 'Loki' };
  const COLUMNS = {
    match: [
      { key: 'played', label: 'P', title: 'Played' },
      { key: 'won', label: 'W', title: 'Won' },
      { key: 'points', label: 'Pts', title: 'Points' },
    ],
  };
  const DIFFERENCE = {
    carrom: { key: 'netDifference', label: 'Coin diff.', title: 'Cumulative coin difference' },
    tt: { key: 'netDifference', label: 'Point diff.', title: 'Cumulative point difference' }
  };
  const TOP = 10;
  const num = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
  const stat = (stats, key) => num(key === 'netDifference' ? stats.netDifference ?? stats.points : stats[key]);
  const statText = (stats, key) => {
    const value = stat(stats, key);
    if (key !== 'netDifference' || value === 0) return String(value);
    return value > 0 ? `+${value}` : `−${Math.abs(value)}`;
  };

  // Competition ranking: equal scores share a position (1, 2, 2, 4)
  function rank(list, score) {
    let position = 0;
    return list.map((item, i) => {
      if (i === 0 || score(item) !== score(list[i - 1])) position = i + 1;
      return position;
    });
  }

  // ── Team standings
  const houseBody = document.querySelector('#house-rows');
  const adjustmentNote = document.querySelector('#team-point-adjustments');
  const medalNames = { gold: 'Gold', silver: 'Silver' };
  const houseRows = Array.from(houseBody.querySelectorAll('.hb-row'), row => {
    const button = row.querySelector('.hb-house-in');
    const detail = document.createElement('tr');
    detail.className = 'hb-detail';
    detail.id = `team-breakdown-${row.dataset.house}`;
    detail.hidden = true;
    detail.innerHTML = `<td colspan="5"><div class="hb-breakdown">
      <p class="hb-breakdown-title">Game breakdown</p>
      <ul class="hb-games" role="list">${SPORTS.map(sport => `<li data-sport="${sport}">
        ${fixtureIcons[sport]}
        <span class="hb-game-name">${SPORT_NAMES[sport]}</span>
        <strong class="hb-game-points">0</strong>
        <span>Points</span>
        <span class="hb-game-medals"></span>
      </li>`).join('')}</ul>
    </div></td>`;
    row.after(detail);
    button.setAttribute('aria-controls', detail.id);
    row.addEventListener('click', () => {
      detail.hidden = !detail.hidden;
      button.setAttribute('aria-expanded', String(!detail.hidden));
      row.classList.toggle('is-expanded', !detail.hidden);
    });
    return { row, detail, games: Array.from(detail.querySelectorAll('.hb-games li')) };
  });
  function renderHouses() {
    const houseData = houseRows.map(({ row, detail, games }) => {
      const points = results.houses?.[row.dataset.house] || {};
      const overall = results.houseTotals?.[row.dataset.house];
      const matchPoints = num(overall?.matchPoints ?? SPORTS.reduce((sum, sport) => sum + num(points[sport]), 0));
      const total = num(overall?.total ?? matchPoints);
      const medals = results.houseMedals?.[row.dataset.house] || {};
      return { row, detail, games, points, medals, matchPoints, total, rank: overall?.rank, adjustments: num(overall?.adjustments) };
    });
    const anyHousePoints = houseData.some(house => house.rank != null || house.total !== 0);
    adjustmentNote.hidden = !houseData.some(house => house.adjustments !== 0);
    const sorted = anyHousePoints ? [...houseData].sort((a, b) => b.total - a.total) : houseData;
    const fallbackRanks = rank(sorted, house => house.total);
    const focused = houseBody.contains(document.activeElement) ? document.activeElement : null;
    sorted.forEach(({ row, detail, games, points, medals, matchPoints, rank: position }, index) => {
      const rank = anyHousePoints ? position ?? fallbackRanks[index] : '—';
      const counts = { gold: 0, silver: 0 };
      for (const game of games) {
        const sport = game.dataset.sport;
        game.querySelector('.hb-game-points').textContent = num(points[sport]);
        const badges = [];
        for (const [medal, label] of Object.entries(medalNames)) {
          const count = num(medals[sport]?.[medal]);
          counts[medal] += count;
          if (!count) continue;
          const badge = document.createElement('span');
          badge.className = `hb-game-medal hb-${medal}`;
          badge.innerHTML = `<svg class="hb-medal-icon" aria-hidden="true"><use href="#hb-medal-icon"/></svg>${label}${count > 1 ? ` ×${count}` : ''}`;
          badges.push(badge);
        }
        game.querySelector('.hb-game-medals').replaceChildren(...(badges.length ? badges : ['—']));
      }
      row.querySelector('.hb-gold').textContent = counts.gold;
      row.querySelector('.hb-silver').textContent = counts.silver;
      row.querySelector('.hb-points').textContent = matchPoints;
      row.querySelector('.hb-rank').textContent = rank;
      row.classList.toggle('is-leader', rank === 1);
      const next = houseBody.rows[index * 2];
      if (next !== row) {
        houseBody.insertBefore(row, next);
        houseBody.insertBefore(detail, next);
      }
    });
    if (focused && focused !== document.activeElement) focused.focus({ preventScroll: true });
    return anyHousePoints;
  }

  // ── Players: entries come straight from the rosters above
  function entriesFor(sport) {
    if (results.entries?.[sport]) return results.entries[sport];
    const panel = document.querySelector(`#panel-${sport}`);
    const doubles = panel.classList.contains('is-doubles');
    const stats = (results.players || {})[sport] || {};
    const entries = [];
    panel.querySelectorAll('.roster-col').forEach(column => {
      const house = Object.keys(HOUSE_NAMES).find(key => column.classList.contains(`roster-${key}`));
      const names = Array.from(column.querySelectorAll('.player-name')).map(el => el.textContent.trim());
      const groups = doubles ? names.reduce((pairs, name, i) => (i % 2 ? pairs[pairs.length - 1].push(name) : pairs.push([name]), pairs), []) : names.map(name => [name]);
      groups.forEach(group => {
        const found = stats[group.join(' & ')] || group.map(name => stats[name]).find(Boolean) || {};
        entries.push({ names: group, house, stats: found });
      });
    });
    return entries;
  }

  const playerHead = document.querySelector('#player-head');
  const playerBody = document.querySelector('#player-rows');
  const caption = document.querySelector('#player-board-caption');
  const moreButton = document.querySelector('#board-more');
  const filterButtons = Array.from(document.querySelectorAll('.board-filters button'));
  const state = { sport: 'carrom', sortKey: 'won', expanded: false };

  const playerTable = document.querySelector('.player-board');
  const poolBoard = document.querySelector('#pool-board');
  const escapeHTML = text => String(text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const namesHTML = names => names.map(name => `<span>${escapeHTML(name)}</span>`).join('<i aria-hidden="true">&amp;</i><span class="visually-hidden"> and </span>');

  // Pools rank doubles by wins, then cumulative score difference.
  function renderPools(sport, pools) {
    const entries = entriesFor(sport);
    const findEntry = label => {
      const names = String(label).split('&').map(name => name.trim().toLowerCase());
      return entries.find(entry => entry.names.some(name => names.includes(name.toLowerCase())));
    };
    const metric = DIFFERENCE[sport] || COLUMNS.match[2];
    const order = DIFFERENCE[sport] ? ['won', metric.key] : ['points', 'won'];
    const isPairs = document.querySelector(`#panel-${sport}`).classList.contains('is-doubles');
    const unit = count => (isPairs ? (count === 1 ? 'pair' : 'pairs') : (count === 1 ? 'player' : 'players'));

    poolBoard.innerHTML = Object.entries(pools).map(([poolName, members], p) => {
      const rows = members.map(member => {
        const entry = member.entryId ? entries.find(item => item.id === member.entryId) : findEntry(member.pair);
        return { member, entry: entry && { ...entry, stats: member.stats || entry.stats } };
      }).filter(row => row.entry);
      rows.sort((a, b) => order.reduce((diff, key) => diff || stat(b.entry.stats, key) - stat(a.entry.stats, key), 0));
      const ranks = rank(rows, ({ entry }) => order.map(key => stat(entry.stats, key)).join('|'));
      const [label, letter] = poolName.match(/^(.*?)\s*(\S+)$/).slice(1);
      return `<section class="pool-card" style="--i: ${p}" aria-labelledby="pool-${sport}-${p}">
        <header class="pool-head">
          <h3 id="pool-${sport}-${p}">${escapeHTML(label)} <b>${escapeHTML(letter)}</b></h3>
          <span>${rows.length} ${unit(rows.length)}</span>
        </header>
        <table class="player-board pool-table">
          <caption class="visually-hidden">${SPORT_NAMES[sport]} ${escapeHTML(poolName)} standings</caption>
          <thead><tr><th scope="col" class="pb-rank">#</th><th scope="col" class="pb-name">${isPairs ? 'Pair' : 'Player'}</th><th scope="col" class="pb-stat" title="Played">P</th><th scope="col" class="pb-stat" title="Won">W</th><th scope="col" class="pb-stat${DIFFERENCE[sport] ? ' pb-difference' : ''}" title="${metric.title}">${metric.label}</th></tr></thead>
          <tbody>${rows.map(({ member, entry }, i) => {
            const active = stat(entry.stats, 'played') > 0 || stat(entry.stats, 'won') > 0 || stat(entry.stats, metric.key) !== 0;
            const qualification = member.qualification;
            const showQualification = qualification && !qualification.startsWith('Pending');
            return `<tr class="pb-row${active && ranks[i] === 1 ? ' is-leader' : ''}" style="--house: var(--hc-${entry.house}); --i: ${i}">
              <td class="pb-rank">${active ? ranks[i] : '—'}</td>
              <th scope="row" class="pb-name"><span class="pb-names">${namesHTML(entry.names)}</span><span class="pb-house"><b aria-hidden="true"></b>${HOUSE_NAMES[entry.house]}</span>${showQualification ? `<span class="pool-qualification${qualification === 'Qualified' ? ' is-qualified' : ''}">${escapeHTML(qualification)}</span>` : ''}</th>
              <td class="pb-stat">${num(entry.stats.played)}</td>
              <td class="pb-stat">${num(entry.stats.won)}</td>
              <td class="pb-stat is-sorted">${statText(entry.stats, metric.key)}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </section>`;
    }).join('');
  }

  function renderCricketStandings() {
    const rows = (results.cricketTeams || Object.entries(HOUSE_NAMES).map(([slug, name]) => ({
      slug, name, points: results.houses?.[slug]?.cricket
    }))).toSorted((a, b) => num(b.points) - num(a.points));
    const active = rows.some(team => num(team.played) > 0 || num(team.points) !== 0);
    const ranks = rank(rows, team => num(team.points));
    poolBoard.innerHTML = `<section class="pool-card cricket-standings" aria-labelledby="cricket-standings-title">
      <header class="pool-head">
        <h3 id="cricket-standings-title">Cricket standings</h3>
      </header>
      <table class="player-board pool-table" aria-labelledby="cricket-standings-title">
        <thead><tr>
          <th scope="col" class="pb-rank">#</th>
          <th scope="col">Team</th>
          <th scope="col" class="pb-stat" aria-label="Played" title="Played">P</th>
          <th scope="col" class="pb-stat" aria-label="Won" title="Won">W</th>
          <th scope="col" class="pb-stat" aria-label="Lost" title="Lost">L</th>
          <th scope="col" class="pb-stat" aria-label="Points" title="Points">Pts</th>
        </tr></thead>
        <tbody>${rows.map((team, i) => {
          const color = Object.hasOwn(HOUSE_NAMES, team.slug) ? `var(--hc-${team.slug})` : 'var(--rule)';
          return `<tr class="pb-row${active && ranks[i] === 1 ? ' is-leader' : ''}" style="--house: ${color}; --i: ${i}">
            <td class="pb-rank">${active ? ranks[i] : '—'}</td>
            <th scope="row" class="pb-name"><span class="pb-names">${escapeHTML(team.name)}</span></th>
            <td class="pb-stat">${num(team.played)}</td>
            <td class="pb-stat">${num(team.won)}</td>
            <td class="pb-stat">${num(team.lost)}</td>
            <td class="pb-stat is-sorted">${num(team.points)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </section>`;
  }

  function renderPlayers() {
    const pools = ((results.pools || {})[state.sport]);
    const usePools = Boolean(pools && Object.keys(pools).length);
    const useTeams = state.sport === 'cricket';
    playerTable.hidden = usePools || useTeams;
    poolBoard.hidden = !(usePools || useTeams);
    if (usePools || useTeams) {
      moreButton.hidden = true;
      if (useTeams) renderCricketStandings();
      else renderPools(state.sport, pools);
      return;
    }
    const difference = DIFFERENCE[state.sport];
    const columns = difference ? [...COLUMNS.match.slice(0, 2), difference] : COLUMNS.match;
    const key = state.sortKey;
    const tieBreak = columns.map(col => col.key).filter(k => k !== key && k !== 'played');
    const entries = [...entriesFor(state.sport)].sort((a, b) =>
      stat(b.stats, key) - stat(a.stats, key) ||
      tieBreak.reduce((diff, k) => diff || stat(b.stats, k) - stat(a.stats, k), 0) ||
      a.names[0].localeCompare(b.names[0]));
    const rankKeys = difference ? [key, ...tieBreak] : columns.map(col => col.key);
    const ranks = rank(entries, entry => rankKeys.map(statKey => stat(entry.stats, statKey)).join('|'));
    const visible = state.expanded ? entries : entries.slice(0, TOP);

    caption.textContent = `${SPORT_NAMES[state.sport]} player standings`;
    playerHead.innerHTML = `<tr><th scope="col" class="pb-rank">#</th><th scope="col" class="pb-name">${state.sport === 'carrom' || state.sport === 'tt' ? 'Pair' : 'Player'}</th>${columns.map(col =>
      `<th scope="col" class="pb-stat${col.key === 'netDifference' ? ' pb-difference' : ''}" aria-sort="${col.key === key ? 'descending' : 'none'}"><button type="button" data-key="${col.key}" title="Sort by ${col.title.toLowerCase()}">${col.label}<span aria-hidden="true">${col.key === key ? '↓' : ''}</span></button></th>`).join('')}</tr>`;

    playerBody.innerHTML = visible.map((entry, i) => {
      const active = columns.some(col => stat(entry.stats, col.key) !== 0);
      const position = active ? ranks[i] : '—';
      const leader = active && ranks[i] === 1 ? ' is-leader' : '';
      const names = namesHTML(entry.names);
      return `<tr class="pb-row${leader}" style="--house: var(--hc-${entry.house}); --i: ${i}">
        <td class="pb-rank">${position}</td>
        <th scope="row" class="pb-name"><span class="pb-names">${names}</span><span class="pb-house"><b aria-hidden="true"></b>${HOUSE_NAMES[entry.house]}</span></th>
        ${columns.map(col => `<td class="pb-stat${col.key === key ? ' is-sorted' : ''}">${statText(entry.stats, col.key)}</td>`).join('')}
      </tr>`;
    }).join('');

    moreButton.hidden = entries.length <= TOP;
    moreButton.textContent = state.expanded ? 'Show top 10' : `Show all ${entries.length}`;
    moreButton.setAttribute('aria-expanded', String(state.expanded));

    playerHead.querySelectorAll('button').forEach(button => {
      button.addEventListener('click', () => { state.sortKey = button.dataset.key; renderPlayers(); });
    });
  }

  filterButtons.forEach(button => {
    button.addEventListener('click', () => {
      state.sport = button.dataset.sport;
      state.sortKey = DIFFERENCE[state.sport] ? 'won' : 'points';
      state.expanded = false;
      filterButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      renderPlayers();
    });
  });
  moreButton.addEventListener('click', () => { state.expanded = !state.expanded; renderPlayers(); });

  // ── Houses / Players switch
  const boardTabs = Array.from(document.querySelectorAll('.board-switch [role="tab"]'));
  function selectBoard(tab, moveFocus = false) {
    boardTabs.forEach(item => {
      const on = item === tab;
      item.setAttribute('aria-selected', String(on));
      item.tabIndex = on ? 0 : -1;
      document.getElementById(item.getAttribute('aria-controls')).hidden = !on;
    });
    if (moveFocus) tab.focus();
  }
  boardTabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectBoard(tab));
    tab.addEventListener('keydown', event => {
      const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!direction && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      const next = direction ? (i + direction + boardTabs.length) % boardTabs.length : event.key === 'Home' ? 0 : boardTabs.length - 1;
      selectBoard(boardTabs[next], true);
    });
  });

  const statusText = document.querySelector('#board-status-text');
  const initialStatus = statusText.textContent;
  function renderLeaderboard() {
    const anyHousePoints = renderHouses();
    renderPlayers();
    const anyPlayerStats = SPORTS.some(sport => Object.keys(results.players?.[sport] || {}).length);
    const isLive = Boolean(results.updated) || anyHousePoints || anyPlayerStats;
    document.querySelector('#board-status').classList.toggle('is-live', isLive);
    statusText.textContent = results.updated ? `Updated ${results.updated}` : isLive ? 'Live' : initialStatus;
  }

  renderLeaderboard();
  document.addEventListener('mpl:results', event => {
    results = event.detail;
    renderLeaderboard();
  });

  // ── Reveal on scroll
  const board = document.querySelector('.board-section');
  board.classList.add('is-animated');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        board.classList.add('is-visible');
        observer.disconnect();
      }
    }, { threshold: 0.15 });
    observer.observe(board);
  } else {
    board.classList.add('is-visible');
  }
})();
