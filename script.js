const tabs = Array.from(document.querySelectorAll('.sport-tab'));
const panels = Array.from(document.querySelectorAll('.sport-panel'));
const teamLinks = Array.from(document.querySelectorAll('.team-card'));
const rosterColumns = Array.from(document.querySelectorAll('.roster-col'));
const resetFilter = document.querySelector('.roster-reset');
const navToggle = document.querySelector('.nav-toggle');
const masthead = document.querySelector('.masthead');
const dateButtons = Array.from(document.querySelectorAll('.date-options button'));
const selectedDate = document.querySelector('#selected-date');
let selectedTeam = '';

function selectSport(tab, moveFocus = false) {
  const sport = tab.dataset.sport;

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

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectSport(tab));
  tab.addEventListener('keydown', event => {
    let nextIndex;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === undefined) return;

    event.preventDefault();
    selectSport(tabs[nextIndex], true);
  });
});

function filterTeam(team) {
  selectedTeam = team;
  rosterColumns.forEach(column => {
    const matches = !team || column.classList.contains(`roster-${team}`);
    column.classList.toggle('is-muted', Boolean(team) && !matches);
    column.classList.toggle('is-highlighted', Boolean(team) && matches);
  });
  resetFilter.hidden = !team;
}

teamLinks.forEach(link => {
  link.addEventListener('click', () => filterTeam(link.dataset.team));
});

resetFilter.addEventListener('click', () => {
  filterTeam('');
  teamLinks[0].focus();
});

document.querySelectorAll('.player-name').forEach(name => {
  const words = name.textContent.replace(/^[&\s]+/, '').trim().split(/\s+/).filter(Boolean);
  const initials = words.slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const avatar = document.createElement('span');
  avatar.className = 'player-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = initials;
  name.before(avatar);
});

function setNavigationOpen(isOpen) {
  masthead.classList.toggle('nav-open', isOpen);
  navToggle.setAttribute('aria-expanded', String(isOpen));
  navToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
  navToggle.querySelector('path').setAttribute(
    'd',
    isOpen ? 'm6 6 12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'
  );
  navToggle.querySelector('span').textContent = isOpen ? 'Close' : 'Menu';
}

navToggle.addEventListener('click', () => {
  setNavigationOpen(navToggle.getAttribute('aria-expanded') !== 'true');
});

document.querySelectorAll('.main-nav a').forEach(link => {
  link.addEventListener('click', () => setNavigationOpen(false));
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navToggle.getAttribute('aria-expanded') === 'true') {
    setNavigationOpen(false);
    navToggle.focus();
  }
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 640 && navToggle.getAttribute('aria-expanded') === 'true') {
    setNavigationOpen(false);
  }
});

const selectedDay = document.querySelector('#selected-day');
const dateFormat = new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

// ── Fixtures for the selected day
let fixtures = window.MPL_FIXTURES || [];
const FIXTURE_SPORTS = { carrom: 'Carrom', tt: 'Table tennis', chess: 'Chess', cricket: 'Cricket' };
const fixturesBody = document.querySelector('#fixtures-body');
const fixturesTitle = document.querySelector('#fixtures-title');
const selectedSummary = document.querySelector('#selected-summary');
const fixtureFilters = Array.from(document.querySelectorAll('.fixtures-filter button'));
const fixtureIcons = Object.fromEntries(Object.keys(FIXTURE_SPORTS).map(sport => {
  const icon = document.querySelector(`.sport-tab .icon-${sport}`);
  return [sport, icon ? icon.outerHTML : ''];
}));
const fixtureState = { day: 14, sport: 'all' };
const escapeText = text => String(text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

function fixtureCard(match) {
  const side = key => `<span class="fx-side${match.winner === key ? ' is-winner' : ''}${match.winner && match.winner !== key ? ' is-loser' : ''}">${escapeText(match[key])}</span>`;
  const big = /final/i.test(match.stage || '') ? ' is-knockout' : '';
  const body = match.text
    ? `<p class="fx-sides"><span class="fx-side">${escapeText(match.text)}</span></p>`
    : `<p class="fx-sides">${side('a')}<span class="fx-vs" aria-label="versus">vs</span>${side('b')}</p>`;
  return `<li class="fx-card fx-${match.sport}${big}${match.tbd ? ' is-tbd' : ''}">
    <div class="fx-meta">
      <span class="fx-sport">${fixtureIcons[match.sport] || ''}${FIXTURE_SPORTS[match.sport] || ''}</span>
      <span class="fx-stage">${escapeText(match.stage || '')}</span>
      <span class="fx-id">${escapeText(match.id)}</span>
    </div>
    ${body}
    ${match.score ? `<p class="fx-score">${escapeText(match.score)}</p>` : ''}
  </li>`;
}

function renderFixtures() {
  const { day, sport } = fixtureState;
  const dayMatches = fixtures.filter(match => match.day === day);
  const shown = dayMatches.filter(match => sport === 'all' || match.sport === sport);
  fixturesTitle.textContent = day === null ? 'Date to be decided' : dayFormat.format(new Date(2026, 11, day));

  const counts = Object.keys(FIXTURE_SPORTS)
    .map(key => [key, dayMatches.filter(match => match.sport === key).length])
    .filter(([, count]) => count);
  selectedSummary.textContent = dayMatches.length
    ? `${dayMatches.length} matches · ${counts.map(([key, count]) => `${count} ${FIXTURE_SPORTS[key].toLowerCase()}`).join(', ')}`
    : 'No carrom, table tennis or chess today. Cricket timings to follow.';

  if (!shown.length) {
    fixturesBody.innerHTML = `<p class="fx-empty">${dayMatches.length ? 'No matches in this game today.' : 'No carrom, table tennis or chess matches on this day. Cricket fixtures will be shared separately.'}</p>`;
    return;
  }
  const sessions = ['Lunch', 'Tea', ...new Set(shown.map(match => match.session).filter(session => !['Lunch', 'Tea'].includes(session)))];
  fixturesBody.innerHTML = sessions.map(name => [name, shown.filter(match => match.session === name)])
    .filter(([, list]) => list.length).map(([name, list]) => `
    <section class="fx-session" aria-label="${escapeText(name)} session">
      <h4 class="fx-session-name"><span>${escapeText(name)}</span><i>${list.length} ${list.length === 1 ? 'match' : 'matches'}</i></h4>
      <ul class="fx-list">${list.map(fixtureCard).join('')}</ul>
    </section>`).join('');
}

fixtureFilters.forEach(button => {
  button.addEventListener('click', () => {
    fixtureState.sport = button.dataset.sport;
    fixtureFilters.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    renderFixtures();
  });
});

function updateDateButtons() {
  dateButtons.forEach(button => {
    const count = fixtures.filter(match => match.day === Number(button.dataset.day)).length;
    const label = button.querySelector('.dday');
    if (label) label.textContent = count ? `${count} matches` : 'TBA';
  });

  const count = fixtures.filter(match => match.day === null).length;
  let unscheduled = document.querySelector('#undated-fixtures');
  if (count && !unscheduled) {
    unscheduled = document.createElement('button');
    unscheduled.id = 'undated-fixtures';
    unscheduled.type = 'button';
    unscheduled.setAttribute('aria-label', 'Fixtures without a date');
    unscheduled.innerHTML = '<span class="dow">Date</span><span class="dnum">—</span><span class="dday"></span>';
    unscheduled.addEventListener('click', () => selectDay(unscheduled));
    dateButtons[0].parentNode.append(unscheduled);
  }
  if (count) {
    unscheduled.setAttribute('aria-pressed', String(fixtureState.day === null));
    unscheduled.querySelector('.dday').textContent = `${count} ${count === 1 ? 'match' : 'matches'}`;
  } else if (unscheduled) {
    unscheduled.remove();
    if (fixtureState.day === null) selectDay(dateButtons[0]);
  }
}

function selectDay(button) {
  const day = button.dataset.day ? Number(button.dataset.day) : null;
  document.querySelectorAll('.date-options button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  selectedDate.textContent = day === null ? 'Date to be decided' : dateFormat.format(new Date(2026, 11, day));
  selectedDay.textContent = day === null ? 'Unscheduled fixtures' : `Day ${day - 13} of 6`;
  fixtureState.day = day;
  renderFixtures();
}

document.addEventListener('mpl:fixtures', event => {
  fixtures = event.detail;
  updateDateButtons();
  renderFixtures();
});

updateDateButtons();
renderFixtures();
dateButtons.forEach(button => button.addEventListener('click', () => selectDay(button)));

// Tournament week runs 14–19 Dec 2026 in Indore (IST, UTC+5:30)
const START = new Date('2026-12-14T00:00:00+05:30').getTime();
const END = new Date('2026-12-20T00:00:00+05:30').getTime();
const countdownLabel = document.querySelector('#countdown-label');
const countdownTiles = document.querySelector('#countdown-tiles');
const countdownStatus = document.querySelector('#countdown-status');
const countdownParts = ['days', 'hours', 'mins', 'secs'].map(id => document.querySelector(`#cd-${id}`));
const pad = n => String(n).padStart(2, '0');

function tick() {
  const now = Date.now();
  if (now < START) {
    const left = Math.floor((START - now) / 1000);
    const parts = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
    parts.forEach((value, i) => { countdownParts[i].textContent = pad(value); });
    return true;
  }
  countdownTiles.hidden = true;
  countdownStatus.hidden = false;
  if (now < END) {
    const day = Math.floor((now - START) / 86400000) + 1;
    countdownLabel.textContent = 'Tournament week';
    countdownStatus.textContent = `Day ${day} of 6`;
    const todayButton = dateButtons[day - 1];
    if (todayButton) {
      todayButton.classList.add('is-today');
      selectDay(todayButton);
    }
  } else {
    countdownLabel.textContent = 'Season 03';
    countdownStatus.textContent = 'Season complete';
  }
  return false;
}
if (tick()) {
  const timer = setInterval(() => { if (!tick()) clearInterval(timer); }, 1000);
}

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

  // ── Houses
  const houseBody = document.querySelector('#house-rows');
  const houseRows = Array.from(houseBody.querySelectorAll('.hb-row'));
  function renderHouses() {
    const houseData = houseRows.map(row => {
      const points = results.houses?.[row.dataset.house] || {};
      const overall = results.houseTotals?.[row.dataset.house];
      const perSport = Object.fromEntries(SPORTS.map(sport => [sport, num(points[sport])]));
      const total = overall ? num(overall.total) : SPORTS.reduce((sum, sport) => sum + perSport[sport], 0);
      return { row, perSport, total, rank: overall?.rank };
    });
    const anyHousePoints = houseData.some(house => house.rank != null || house.total !== 0);
    const maxTotal = Math.max(1, ...houseData.map(house => house.total));
    const sorted = anyHousePoints ? [...houseData].sort((a, b) => b.total - a.total) : houseData;
    const fallbackRanks = rank(sorted, house => house.total);
    sorted.forEach(({ row, perSport, total, rank: position }, index) => {
      const rank = anyHousePoints ? position ?? fallbackRanks[index] : '—';
      SPORTS.forEach(sport => { row.querySelector(`[data-sport="${sport}"]`).textContent = perSport[sport]; });
      row.querySelector('.hb-total').textContent = total;
      row.querySelector('.hb-rank').textContent = rank;
      row.style.setProperty('--share', `${(Math.max(0, total) / maxTotal) * 100}%`);
      row.classList.toggle('is-leader', rank === 1);
      houseBody.append(row);
    });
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
            const level = member.level ? `<span class="pool-level${/strong/i.test(member.level) ? ' is-strong' : ''}">${escapeHTML(member.level)}</span>` : '';
            return `<tr class="pb-row${active && ranks[i] === 1 ? ' is-leader' : ''}" style="--house: var(--hc-${entry.house}); --i: ${i}">
              <td class="pb-rank">${active ? ranks[i] : '—'}</td>
              <th scope="row" class="pb-name"><span class="pb-names">${namesHTML(entry.names)}</span><span class="pb-house"><b aria-hidden="true"></b>${HOUSE_NAMES[entry.house]}${level}</span></th>
              <td class="pb-stat">${num(entry.stats.played)}</td>
              <td class="pb-stat">${num(entry.stats.won)}</td>
              <td class="pb-stat is-sorted">${statText(entry.stats, metric.key)}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </section>`;
    }).join('');
  }

  // Cricket: one card per team, players ranked on runs, then wickets
  function renderTeams(sport) {
    const entries = entriesFor(sport);
    poolBoard.innerHTML = Object.keys(HOUSE_NAMES).map((house, t) => {
      const rows = entries.filter(entry => entry.house === house).sort((a, b) =>
        num(b.stats.runs) - num(a.stats.runs) ||
        num(b.stats.wickets) - num(a.stats.wickets) ||
        a.names[0].localeCompare(b.names[0]));
      const ranks = rank(rows, row => `${num(row.stats.runs)}|${num(row.stats.wickets)}`);
      const totals = rows.reduce((sum, row) => ({ runs: sum.runs + num(row.stats.runs), wickets: sum.wickets + num(row.stats.wickets) }), { runs: 0, wickets: 0 });
      const crest = document.querySelector(`.hb-row[data-house="${house}"] .standing-swatch`);
      return `<section class="pool-card squad-card squad-${house}" style="--house: var(--hc-${house}); --i: ${t}" aria-labelledby="team-${sport}-${house}">
        <header class="pool-head squad-head">
          <h3 id="team-${sport}-${house}">${crest ? crest.outerHTML : ''}${HOUSE_NAMES[house]}</h3>
          <span>${rows.length} players</span>
        </header>
        <table class="player-board pool-table">
          <caption class="visually-hidden">${HOUSE_NAMES[house]} cricket players: runs and wickets</caption>
          <thead><tr><th scope="col" class="pb-rank">#</th><th scope="col" class="pb-name">Player</th><th scope="col" class="pb-stat" title="Runs">Runs</th><th scope="col" class="pb-stat" title="Wickets">Wkts</th></tr></thead>
          <tbody>${rows.map((row, i) => {
            const active = num(row.stats.runs) > 0 || num(row.stats.wickets) > 0;
            return `<tr class="pb-row${active && ranks[i] === 1 ? ' is-leader' : ''}" style="--i: ${i}">
              <td class="pb-rank">${active ? ranks[i] : '—'}</td>
              <th scope="row" class="pb-name"><span class="pb-names">${namesHTML(row.names)}</span></th>
              <td class="pb-stat is-sorted">${num(row.stats.runs)}</td>
              <td class="pb-stat">${num(row.stats.wickets)}</td>
            </tr>`;
          }).join('')}</tbody>
          <tfoot><tr class="squad-total"><td></td><th scope="row">Team total</th><td class="pb-stat">${totals.runs}</td><td class="pb-stat">${totals.wickets}</td></tr></tfoot>
        </table>
      </section>`;
    }).join('');
  }

  function renderPlayers() {
    const pools = ((results.pools || {})[state.sport]);
    const usePools = Boolean(pools && Object.keys(pools).length);
    const useTeams = state.sport === 'cricket';
    playerTable.hidden = usePools || useTeams;
    poolBoard.hidden = !(usePools || useTeams);
    if (usePools || useTeams) {
      moreButton.hidden = true;
      if (useTeams) renderTeams(state.sport);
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
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      selectBoard(boardTabs[(i + 1) % boardTabs.length], true);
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
