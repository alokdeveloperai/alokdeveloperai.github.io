import {
  activeInnings, allowedDismissals, availableBowlers, dismissalLabels, endInnings, newMatch,
  overs, resultLabel, scoreBall, setBatter, setBowler, startInnings, summarize, targetFor, teamsFor
} from './scoring.mjs';

const get = id => document.getElementById(id);
const setup = get('setup-form');
const lineup = get('lineup-form');
const ballForm = get('ball-form');
const options = ballForm.elements;
const storageKey = 'mpl-cricket-test-v1';

let registry = [];
let match;
let history = [];
let cardIndex = 0;

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function choices(select, items, placeholder) {
  const previous = select.value;
  select.replaceChildren(...(placeholder ? [new Option(placeholder, '')] : []),
    ...items.map(item => typeof item === 'string' ? new Option(item, item) : new Option(item[1], item[0])));
  if (Array.from(select.options).some(option => option.value === previous)) select.value = previous;
  else select.selectedIndex = 0;
}

function selectField(parent, key, label, items, required = true) {
  const wrapper = node('label', label);
  const select = node('select');
  select.name = key;
  select.required = required;
  choices(select, items, required ? 'Choose a player' : 'None');
  wrapper.append(select);
  parent.append(wrapper);
  return select;
}

function error(message = '') {
  get('scoring-error').textContent = message;
  get('scoring-error').hidden = !message;
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ match, history }));
  } catch {
    error('This browser could not save the match. Keep this tab open while scoring.');
  }
}

function update(fn, label) {
  error();
  const before = structuredClone(match);
  try {
    fn();
  } catch (problem) {
    match = before;
    error(problem.message);
    return false;
  }
  if (label) history.push({ match: before, label });
  save();
  render();
  return true;
}

function teamTotals() {
  get('team-totals').replaceChildren(...match.teams.map((team, index) => {
    const innings = match.innings[index];
    const score = innings && summarize(innings);
    const tile = node('div', '', `score-team team-${team.name.toLowerCase()}`);
    tile.classList.toggle('is-batting', Boolean(innings && !innings.closed));
    tile.append(node('span', team.name), node('b', score ? `${score.runs}/${score.wickets}` : '—'),
      node('small', score ? `${overs(score.balls)} / ${match.oversLimit} overs` : 'Yet to bat'));
    return tile;
  }));
}

function situation(innings, score) {
  const result = resultLabel(match);
  if (result) return result;
  if (!innings) return 'Choose the opening batters and bowler.';
  const { batting } = teamsFor(match, innings);
  if (innings.closed) {
    return `Innings break · ${match.teams[1].name} need ${score.runs + 1} to win`;
  }
  const target = targetFor(match, innings);
  if (target !== null) {
    const runs = target - score.runs;
    const balls = match.oversLimit * 6 - score.balls;
    return `${batting.name} need ${runs} ${runs === 1 ? 'run' : 'runs'} from ${balls} ${balls === 1 ? 'ball' : 'balls'} · Target ${target}`;
  }
  return `${batting.name} batting · First innings`;
}

function renderLineup(innings) {
  const result = resultLabel(match);
  const opening = !innings || Boolean(innings.closed && !result);
  const missingBatter = !opening && !result && (!innings.striker || !innings.nonStriker);
  const missingBowler = !opening && !result && !innings.bowler;
  lineup.hidden = !(opening || missingBatter || missingBowler);
  lineup.replaceChildren();
  if (lineup.hidden) return;

  const fields = node('div', '', 'cricket-fields');
  if (opening) {
    const battingIndex = match.innings.length;
    const { batting, fielding } = teamsFor(match, { batting: battingIndex });
    const striker = selectField(fields, 'striker', `${batting.name} striker`, batting.players);
    const nonStriker = selectField(fields, 'nonStriker', 'Non-striker', batting.players);
    const firstBowler = selectField(fields, 'bowler', `${fielding.name} opening bowler`, fielding.players);
    striker.value = batting.players[0];
    nonStriker.value = batting.players[1];
    firstBowler.value = fielding.players[0];
  } else {
    if (missingBatter) {
      const { batting } = teamsFor(match, innings);
      selectField(fields, 'batter', innings.striker ? 'Incoming non-striker' : 'Incoming striker',
        batting.players.filter(name => !innings.batters.includes(name)));
    }
    if (missingBowler) selectField(fields, 'bowler', 'Bowler for the next over', availableBowlers(match, innings));
  }
  const submit = node('button', opening ? (innings ? 'Start chase' : 'Start innings') : 'Confirm players', 'cricket-primary');
  submit.type = 'submit';
  lineup.append(fields, submit);
}

function renderPitch(innings, score) {
  const pitch = get('pitch');
  pitch.hidden = !innings || Boolean(innings.closed);
  pitch.replaceChildren();
  if (pitch.hidden) return;
  const selected = [
    ['Striker', innings.striker], ['Non-striker', innings.nonStriker], ['Bowler', innings.bowler]
  ];
  for (const [i, [role, name]] of selected.entries()) {
    const card = node('div');
    card.append(node('span', role), node('b', name || 'Choose player'));
    const figures = score.batting.get(name);
    if (name && i < 2) card.append(node('small', `${figures.runs} runs · ${figures.balls} balls`));
    if (name && i === 2) {
      const bowler = score.bowling.get(name);
      card.append(node('small', bowler ? `${bowler.wickets}/${bowler.runs} · ${overs(bowler.balls)} ov` : '0/0 · 0.0 ov'));
    }
    pitch.append(card);
  }
}

function ballText(ball) {
  const suffix = { wide: 'wd', 'no-ball': 'nb', bye: 'b', 'leg-bye': 'lb', bat: '' };
  const label = ball.delivery === 'wide' || ball.delivery === 'no-ball'
    ? `${suffix[ball.delivery]}${ball.runs ? '+' + ball.runs + (ball.credit === 'wide' ? '' : suffix[ball.credit]) : ''}`
    : `${ball.runs}${ball.runs ? suffix[ball.credit] : ''}`;
  return ball.wicket ? (label === '0' ? 'W' : `${label}·W`) : label;
}

function wicketText(wicket, bowler) {
  if (!wicket) return '';
  const fielders = wicket.fielders.join(' / ');
  if (wicket.type === 'caught') return `Caught ${fielders}, bowled ${bowler}`;
  if (wicket.type === 'stumped') return `Stumped ${fielders}, bowled ${bowler}`;
  if (wicket.type === 'run-out') return `Run out (${fielders})`;
  if (['bowled', 'hit-wicket'].includes(wicket.type)) return `${dismissalLabels[wicket.type]} · ${bowler}`;
  return dismissalLabels[wicket.type];
}

function describeBall(ball) {
  const dismissal = ball.wicket ? ` · ${ball.wicket.batter} out · ${wicketText(ball.wicket, ball.bowler)}` : '';
  return `${ball.over}.${ball.ball} · ${ball.bowler} to ${ball.striker} · ${ballText(ball)}${dismissal}`;
}

function renderOvers(innings) {
  const target = get('over-history');
  target.replaceChildren();
  if (!innings?.deliveries.length) {
    target.append(node('p', 'Deliveries will appear here as you score.', 'cricket-note'));
    return;
  }
  const groups = new Map();
  for (const ball of innings.deliveries) {
    if (!groups.has(ball.over)) groups.set(ball.over, []);
    groups.get(ball.over).push(ball);
  }
  for (const [over, balls] of Array.from(groups).slice(-3).reverse()) {
    const row = node('div', '', 'over-row');
    const tokens = node('div', '', 'over-balls');
    const total = balls.reduce((sum, ball) => sum + ball.runs + Number(ball.delivery !== 'legal'), 0);
    for (const ball of balls) {
      const chip = node('span', ballText(ball), 'ball-pill');
      chip.classList.toggle('is-extra', ball.delivery !== 'legal' || ball.credit !== 'bat');
      chip.classList.toggle('is-wicket', Boolean(ball.wicket));
      chip.title = describeBall(ball);
      tokens.append(chip);
    }
    row.append(node('p', `Over ${over} · ${balls[0].bowler} · ${total} ${total === 1 ? 'run' : 'runs'}`), tokens);
    target.append(row);
  }
}

function statTable(title, labels, rows) {
  const frame = node('div', '', 'score-table-frame');
  const table = node('table', '', 'score-table');
  const head = table.createTHead().insertRow();
  for (const label of labels) {
    const cell = node('th', label);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const [name, status, ...figures] of rows) {
    const row = body.insertRow();
    const player = node('th', name);
    player.scope = 'row';
    if (status) player.append(node('small', status));
    row.append(player, ...figures.map(value => node('td', value)));
  }
  table.createCaption().textContent = title;
  frame.append(table);
  return frame;
}

function renderCard() {
  get('innings-tabs').replaceChildren(...match.innings.map((innings, i) => {
    const tab = node('button', match.teams[innings.batting].name);
    tab.type = 'button';
    tab.setAttribute('aria-pressed', String(i === cardIndex));
    tab.addEventListener('click', () => {
      cardIndex = i;
      renderCard();
      get('innings-tabs').children[i].focus();
    });
    return tab;
  }));
  const innings = match.innings[cardIndex];
  const target = get('innings-card');
  target.replaceChildren();
  if (!innings) {
    target.append(node('p', 'Start the first innings to open the scorecard.', 'innings-note'));
    return;
  }

  const score = summarize(innings);
  const { batting, fielding } = teamsFor(match, innings);
  const batters = [...score.batting.values()].map(row => [row.name + (row.name === innings.striker && !innings.closed ? ' *' : ''),
    row.dismissal ? wicketText(row.dismissal, row.dismissal.bowler) : 'Not out', row.runs, row.balls, row.fours, row.sixes,
    row.balls ? (100 * row.runs / row.balls).toFixed(1) : '—']);
  const bowlers = [...score.bowling.values()].map(row =>
    [row.name, '', overs(row.balls), [...row.overs.values()].filter(over => over.balls === 6 && over.runs === 0).length,
      row.runs, row.wickets, row.balls ? (6 * row.runs / row.balls).toFixed(2) : '—']);
  const tables = node('div', '', 'score-tables');
  tables.append(statTable(`${batting.name} batting`, ['Batter', 'R', 'B', '4s', '6s', 'SR'], batters));
  tables.append(bowlers.length
    ? statTable(`${fielding.name} bowling`, ['Bowler', 'O', 'M', 'R', 'W', 'Econ'], bowlers)
    : node('p', 'Bowling figures appear after the first delivery.', 'innings-note'));
  if (score.fielding.size) tables.append(statTable(`${fielding.name} fielding`, ['Fielder', 'Catches', 'Stumpings', 'Run outs'],
    [...score.fielding.values()].map(row => [row.name, '', row.caught, row.stumped, row['run-out']])));
  target.append(tables);
  const { extras } = score;
  const extraRuns = Object.values(extras).reduce((total, count) => total + count, 0);
  target.append(node('p', `Extras ${extraRuns} · ${extras.wide} wides · ${extras['no-ball']} no-balls · ${extras.bye} byes · ${extras['leg-bye']} leg byes`, 'score-extras'));
  const waiting = batting.players.filter(name => !innings.batters.includes(name));
  if (waiting.length) target.append(node('p', `Yet to bat · ${waiting.join(', ')}`, 'innings-note'));
  if (score.falls.length) target.append(node('p', `Fall of wickets · ${score.falls.map(fall => `${fall.runs}/${fall.wickets} (${fall.batter}, ${overs(fall.balls)} ov)`).join(' · ')}`, 'innings-note'));
  if (innings.deliveries.length) {
    const log = node('details', '', 'delivery-log');
    log.open = matchLogWasOpen;
    log.addEventListener('toggle', () => { if (log.isConnected) matchLogWasOpen = log.open; });
    log.append(node('summary', 'Full delivery log'));
    const items = node('ol');
    items.append(...innings.deliveries.map(ball => node('li', describeBall(ball))));
    log.append(items);
    target.append(log);
  }
}

let matchLogWasOpen = false;

function render() {
  get('setup').hidden = Boolean(match);
  get('match').hidden = !match;
  if (!match) return;
  const innings = activeInnings(match);
  const score = innings && summarize(innings);
  const previousUpdate = history.at(-1)?.label;
  get('match-heading').textContent = `${match.teams[0].name} vs ${match.teams[1].name}`;
  teamTotals();
  get('match-situation').textContent = situation(innings, score);
  get('scoring-title').textContent = resultLabel(match) ? 'Match complete' : !innings ? 'Opening lineup'
    : innings.closed ? 'Start second innings' : `Over ${Math.floor(score.balls / 6) + 1} · Ball ${score.balls % 6 + 1}`;
  const lastBall = innings?.deliveries.at(-1);
  get('last-update').textContent = innings?.closed ? innings.closed : innings?.freeHit ? 'Free hit on the next ball'
    : lastBall ? describeBall(lastBall) : '';
  get('undo-score').disabled = !previousUpdate;
  get('undo-score').title = previousUpdate ? `Undo ${previousUpdate}` : '';
  renderPitch(innings, score);
  renderLineup(innings);
  get('ball-entry').hidden = Boolean(!innings || innings.closed || !lineup.hidden);
  get('finish-controls').hidden = Boolean(!innings || innings.closed || !innings.deliveries.length);
  renderOvers(innings);
  renderCard();
}

function renderBallOptions() {
  const innings = activeInnings(match);
  if (!innings || innings.closed) return;
  const type = options.dismissal.value;
  const before = Object.fromEntries(new FormData(ballForm));
  const delivery = options.delivery.value;
  const extra = delivery !== 'legal';
  const wide = delivery === 'wide';
  get('run-credit').hidden = wide;
  get('extra-hint').hidden = !extra;
  get('runs-label').textContent = extra ? 'Runs in addition to the penalty' : 'Runs off the ball';
  const canScoreRuns = !type || ['run-out', 'obstructing'].includes(type);
  options.runs.disabled = !canScoreRuns;
  if (!canScoreRuns) options.runs.value = 0;
  const canMarkBoundary = !wide && options.credit.value === 'bat' && [4, 6].includes(Number(options.runs.value));
  get('boundary-option').hidden = !canMarkBoundary;
  if (!canMarkBoundary) options.boundary.checked = false;
  get('crossed-option').hidden = Boolean(type) || Number(options.runs.value) === 0;

  const fields = get('wicket-fields');
  fields.hidden = !type;
  fields.replaceChildren();
  if (!type) return;
  const { fielding } = teamsFor(match, innings);
  if (['run-out', 'obstructing'].includes(type)) {
    const dismissed = selectField(fields, 'dismissed', 'Batter out', [innings.striker, innings.nonStriker]);
    const end = selectField(fields, 'end', 'Incoming end before any over change', [
      ['striker', 'Striker’s end'], ['nonStriker', 'Non-striker’s end']
    ]);
    dismissed.value = before.dismissed || innings.striker;
    end.value = before.end || '';
  }
  if (['caught', 'stumped', 'run-out'].includes(type)) {
    const label = { caught: 'Caught by', stumped: 'Wicketkeeper', 'run-out': 'Fielder who made the run out' }[type];
    const fielder = selectField(fields, 'fielder', label, fielding.players);
    fielder.value = before.fielder || '';
  }
  if (type === 'run-out') {
    const assist = selectField(fields, 'assist', 'Assisting fielder', fielding.players, false);
    assist.value = before.assist || '';
  }
}

function updateDismissals() {
  const innings = activeInnings(match);
  if (!innings || innings.closed) return;
  choices(options.dismissal, [['', 'No wicket'], ...allowedDismissals(options.delivery.value, innings.freeHit)
    .map(type => [type, dismissalLabels[type]])]);
  renderBallOptions();
}

function postBall(action, moveFocus) {
  if (!update(() => scoreBall(match, action), 'last ball')) return;
  ballForm.reset();
  get('wicket-fields').replaceChildren();
  get('ball-options').open = false;
  updateDismissals();
  if (!lineup.hidden) lineup.querySelector('select')?.focus();
  else if (moveFocus || get('ball-entry').hidden) get('scoring-title').focus();
}

for (const runs of [0, 1, 2, 3, 4, 6]) {
  const quick = node('button', runs === 0 ? '•' : runs);
  quick.type = 'button';
  quick.setAttribute('aria-label', runs === 0 ? 'Dot ball' : runs === 1 ? '1 run' : `${runs} runs`);
  if (runs > 3) quick.dataset.boundary = '';
  quick.addEventListener('click', () => postBall({
    delivery: 'legal', credit: 'bat', runs, crossed: runs % 2 === 1, boundary: runs > 3
  }, false));
  get('quick-runs').append(quick);
}

setup.addEventListener('submit', event => {
  event.preventDefault();
  const form = new FormData(setup);
  const teams = [form.get('first'), form.get('second')].map(name => registry.find(team => team.name === name));
  if (update(() => { match = newMatch(teams, form.has('freeHits')); })) lineup.querySelector('select')?.focus();
});

lineup.addEventListener('submit', event => {
  event.preventDefault();
  const form = new FormData(lineup);
  if (update(() => {
    if (form.has('striker')) {
      startInnings(match, form.get('striker'), form.get('nonStriker'), form.get('bowler'));
      cardIndex = match.innings.length - 1;
    } else {
      if (form.has('bowler')) setBowler(match, form.get('bowler'));
      if (form.has('batter')) setBatter(match, form.get('batter'));
    }
  }, form.has('striker') ? 'innings setup' : 'lineup change')) {
    updateDismissals();
    get('scoring-title').focus();
  }
});

ballForm.addEventListener('submit', event => {
  event.preventDefault();
  const form = new FormData(ballForm);
  const innings = activeInnings(match);
  const type = form.get('dismissal');
  const delivery = form.get('delivery');
  postBall({
    delivery, credit: delivery === 'wide' ? 'wide' : form.get('credit'),
    runs: Number(form.get('runs')), crossed: !get('crossed-option').hidden && form.has('crossed'),
    boundary: !get('boundary-option').hidden && form.has('boundary'),
    wicket: type ? {
      type, batter: form.get('dismissed') || innings.striker,
      fielders: [form.get('fielder'), form.get('assist')].filter(Boolean),
      incomingEnd: form.get('end')
    } : null
  }, true);
});

options.delivery.addEventListener('change', updateDismissals);
for (const key of ['dismissal', 'credit']) options[key].addEventListener('change', renderBallOptions);
options.runs.addEventListener('input', () => {
  options.crossed.checked = Number(options.runs.value) % 2 === 1;
  options.boundary.checked = false;
  renderBallOptions();
});

get('end-innings').addEventListener('click', () => {
  if (!window.confirm('Close this innings at the current score?')) return;
  if (update(() => endInnings(match), 'innings closure')) {
    (lineup.querySelector('select') || get('scoring-title')).focus();
  }
});

get('undo-score').addEventListener('click', () => {
  const previous = history.pop();
  if (!previous) return;
  update(() => {
    match = previous.match;
    cardIndex = match.innings.length - 1;
  });
  ballForm.reset();
  get('wicket-fields').replaceChildren();
  get('ball-options').open = false;
  updateDismissals();
  if (get('undo-score').disabled) get('scoring-title').focus();
});

get('reset-match').addEventListener('click', () => {
  if (!window.confirm('Clear this test match and its delivery history from this browser?')) return;
  update(() => {
    match = null;
    history = [];
    cardIndex = 0;
    matchLogWasOpen = false;
    ballForm.reset();
    get('wicket-fields').replaceChildren();
    get('ball-options').open = false;
  });
  setup.elements.first.focus();
});

try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  match = stored?.match;
  history = stored?.history || [];
  cardIndex = Math.max(0, (match?.innings.length ?? 1) - 1);
  render();
  updateDismissals();
} catch {
  error('The saved scoring session could not be loaded.');
}

try {
  const response = await fetch('../index.html');
  if (!response.ok) throw new Error();
  const html = new DOMParser().parseFromString(await response.text(), 'text/html');
  registry = [...html.querySelectorAll('#panel-cricket .roster-col')].map(col => ({
    name: col.querySelector('h4').firstChild.textContent.trim(),
    players: [...col.querySelectorAll('.player-name')].map(player => player.textContent.trim())
  }));
  if (registry.length < 2) throw new Error();
  const teamNames = registry.map(team => team.name);
  choices(setup.elements.first, teamNames);
  choices(setup.elements.second, teamNames);
  setup.elements.second.value = teamNames[1];
  setup.querySelector('button').disabled = false;
} catch {
  error('Could not load the MPL cricket rosters. Open this page through the local site and reload.');
}
