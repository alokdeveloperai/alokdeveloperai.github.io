import {
  activeInnings, adjustSquad, allowedDismissals, availableBowlers, availableReplacements, canReopenInnings,
  deliveryCrossed, dismissalLabels, endInnings, newMatch, nextDelivery, overs, reopenInnings, resultLabel,
  reviseDelivery, scoreBall, setBatter, setBowler, startInnings, summarize, targetFor, teamsFor
} from './scoring.js';
import { cricketTournament, drawCricketSemifinals, setCricketSemifinals } from './fixtures.js';

const get = id => document.getElementById(id);
const setup = get('setup-form');
const semifinalForm = get('semifinal-form');
const semifinalFields = [...semifinalForm.querySelectorAll('select')];
const lineup = get('lineup-form');
const squadForm = get('squad-form');
const extrasForm = get('extras-form');
const wicketForm = get('wicket-form');
const editForm = get('edit-form');
const editDialog = get('delivery-edit');
const previousDialog = get('previous-scorecard');
const wicketPicker = get('wicket-picker');
const lineupPicker = get('lineup-picker');
const deliveryForms = [extrasForm, wicketForm];
const wicketOptions = get('wicket-options');
const extrasOptions = get('extras-options');
const storageKey = 'mpl-cricket-test-v1';

let tournament;
let match;
let history = [];
let previousMatches = [];
let cardIndex = 0;
let editing;
let savingPairings = false;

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

function openPicker(dialog, options, onChoose, selected) {
  const list = dialog.querySelector('.picker-choices');
  list.replaceChildren(...options.map(([value, label]) => {
    const option = node('button', label);
    option.type = 'button';
    if (value === selected) option.setAttribute('aria-current', 'true');
    option.addEventListener('click', () => {
      dialog.close();
      onChoose(value);
    });
    return option;
  }));
  dialog.showModal();
  (list.querySelector('[aria-current="true"]') || list.firstElementChild)?.focus();
}

function lineupField(parent, key, label, names, selected = '') {
  const select = node('select');
  select.name = key;
  select.required = true;
  select.hidden = true;
  choices(select, names, 'Choose a player');
  select.value = selected;

  const trigger = node('button', '', 'lineup-player');
  trigger.type = 'button';
  trigger.disabled = !names.length;
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', lineupPicker.id);
  const name = node('strong', select.value || (names.length ? 'Choose a player' : 'No eligible players'));
  trigger.append(node('span', label), name);
  trigger.addEventListener('click', () => {
    get('lineup-picker-heading').textContent = label;
    openPicker(lineupPicker, names.map(player => [player, player]), player => {
      select.value = player;
      name.textContent = player;
      lineup.querySelector('[type="submit"]').disabled = !lineup.checkValidity();
      trigger.focus();
    }, select.value);
  });
  parent.append(trigger, select);
}

function error(message = '') {
  get('scoring-error').textContent = message;
  get('scoring-error').hidden = !message;
}

function save(state = { match, history, previousMatches }) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    error('This browser could not save the match. Keep this tab open while scoring.');
    return false;
  }
}

function update(fn, label, onError = error) {
  error();
  const before = structuredClone(match);
  try {
    fn();
  } catch (problem) {
    match = before;
    onError(problem.message);
    return false;
  }
  if (match && resultLabel(match)) match.completedAt ||= new Date().toISOString();
  else if (match) delete match.completedAt;
  if (label) history.push({ match: before, label });
  save();
  render();
  return true;
}

function replaceScorecards(nextMatch, nextPreviousMatches, nextHistory = []) {
  error();
  if (!save({ match: nextMatch, history: nextHistory, previousMatches: nextPreviousMatches })) return false;
  const switching = nextMatch !== match;
  match = nextMatch;
  history = nextHistory;
  previousMatches = nextPreviousMatches;
  if (switching) {
    cardIndex = Math.max(0, (match?.innings.length ?? 1) - 1);
    matchLogWasOpen = false;
    get('squad-options').open = false;
    get('squad-feedback').textContent = '';
  }
  render();
  if (switching) resetDeliveryForms();
  return true;
}

function teamTotals() {
  const overLabel = match.oversLimit === 1 ? 'over' : 'overs';
  get('team-totals').replaceChildren(...match.teams.map((team, index) => {
    const innings = match.innings[index];
    const score = innings && summarize(innings);
    const tile = node('div', '', `score-team team-${team.name.toLowerCase()}`);
    tile.classList.toggle('is-batting', Boolean(innings && !innings.closed));
    tile.append(node('span', team.name), node('b', score ? `${score.runs}/${score.wickets}` : '—'),
      node('small', score ? `${overs(score.balls)} / ${match.oversLimit} ${overLabel}` : 'Yet to bat'));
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
    lineupField(fields, 'striker', `${batting.name} striker`, batting.players, batting.players[0]);
    lineupField(fields, 'nonStriker', 'Non-striker', batting.players, batting.players[1]);
    lineupField(fields, 'bowler', `${fielding.name} opening bowler`, fielding.players, fielding.players[0]);
  } else {
    if (missingBatter) {
      const { batting } = teamsFor(match, innings);
      lineupField(fields, 'batter', innings.striker ? 'Incoming non-striker' : 'Incoming striker',
        batting.players.filter(name => !innings.batters.includes(name)));
    }
    if (missingBowler) lineupField(fields, 'bowler', 'Bowler for the next over', availableBowlers(match, innings));
  }
  const submit = node('button', opening ? (innings ? 'Start chase' : 'Start innings') : 'Confirm players', 'cricket-primary');
  submit.type = 'submit';
  lineup.append(fields, submit);
  submit.disabled = !lineup.checkValidity();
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
  return `Over ${ball.over} · Ball ${ball.ball} · ${ball.bowler} to ${ball.striker} · ${ballText(ball)}${dismissal}`;
}

function renderOvers(innings) {
  const target = get('over-history');
  target.replaceChildren();
  get('edit-hint').hidden = !innings?.deliveries.length;
  if (!innings?.deliveries.length) {
    target.append(node('p', 'Deliveries will appear here as you score.', 'cricket-note'));
    return;
  }
  const groups = new Map();
  for (const [index, ball] of innings.deliveries.entries()) {
    if (!groups.has(ball.over)) groups.set(ball.over, []);
    groups.get(ball.over).push({ index, ball });
  }
  for (const [over, balls] of Array.from(groups).slice(-3).reverse()) {
    const row = node('div', '', 'over-row');
    const tokens = node('div', '', 'over-balls');
    const total = balls.reduce((sum, { ball }) => sum + ball.runs + Number(ball.delivery !== 'legal'), 0);
    for (const { index, ball } of balls) {
      const chip = deliveryButton(innings.batting, index, ball, true);
      chip.classList.toggle('is-extra', ball.delivery !== 'legal' || ball.credit !== 'bat');
      chip.classList.toggle('is-wicket', Boolean(ball.wicket));
      tokens.append(chip);
    }
    row.append(node('p', `Over ${over} · ${balls[0].ball.bowler} · ${total} ${total === 1 ? 'run' : 'runs'}`), tokens);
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
  renderInningsTabs(match, cardIndex, get('innings-tabs'), index => {
    cardIndex = index;
    renderCard();
  });
  renderInningsCard(match, cardIndex, get('innings-card'), true);
}

function renderInningsTabs(game, current, tabs, select) {
  tabs.replaceChildren(...game.innings.map((innings, i) => {
    const tab = node('button', game.teams[innings.batting].name);
    tab.type = 'button';
    tab.setAttribute('aria-pressed', String(i === current));
    tab.addEventListener('click', () => {
      select(i);
      tabs.children[i].focus();
    });
    return tab;
  }));
}

function renderInningsCard(game, inningsIndex, target, editable) {
  const innings = game.innings[inningsIndex];
  target.replaceChildren();
  if (!innings) {
    target.append(node('p', 'Start the first innings to open the scorecard.', 'innings-note'));
    return;
  }

  const score = summarize(innings);
  const { batting, fielding } = teamsFor(game, innings);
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
    if (editable) {
      log.open = matchLogWasOpen;
      log.addEventListener('toggle', () => { if (log.isConnected) matchLogWasOpen = log.open; });
    }
    log.append(node('summary', 'Full delivery log'));
    const items = node('ol');
    items.setAttribute('role', 'list');
    for (const [index, ball] of innings.deliveries.entries()) {
      const item = node('li');
      if (editable) item.append(deliveryButton(innings.batting, index, ball));
      else item.textContent = describeBall(ball);
      items.append(item);
    }
    log.append(items);
    target.append(log);
  }
}

let matchLogWasOpen = false;

function refreshSquadChoices() {
  const index = Number(squadForm.elements.team.value);
  const team = match.teams[index];
  choices(squadForm.elements.replaces, availableReplacements(match, index), 'No replacement');
  get('squad-reserves').replaceChildren(...(team.reserves || []).map(name => new Option(name, name)));
}

function renderSquads() {
  squadForm.hidden = Boolean(resultLabel(match));
  choices(squadForm.elements.team, match.teams.map(({ name }, i) => [String(i), name]));
  refreshSquadChoices();
  get('squad-rosters').replaceChildren(...match.teams.map(team => {
    const section = node('section');
    section.append(node('h3', team.name), node('p', team.players.join(', ')));
    if (team.reserves?.length) section.append(node('p', `Reserves · ${team.reserves.join(', ')}`));
    return section;
  }));
}

const completedDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata'
});
const matchTitle = game => game.teams.map(team => team.name).join(' vs ');

function recordedScore(game) {
  return game.innings.map(innings => {
    const score = summarize(innings);
    return `${game.teams[innings.batting].name} ${score.runs}/${score.wickets} (${overs(score.balls)} ov)`;
  }).join(' · ');
}

function savedMatchSummary(game) {
  return [resultLabel(game) || 'In progress', recordedScore(game)].filter(Boolean).join(' · ');
}

function openPrevious(game) {
  get('previous-match-heading').textContent = matchTitle(game);
  get('previous-result').textContent = savedMatchSummary(game);
  function select(index) {
    renderInningsTabs(game, index, get('previous-tabs'), select);
    renderInningsCard(game, index, get('previous-card'), false);
  }
  select(0);
  previousDialog.showModal();
}

function focusScoring() {
  (lineup.querySelector('.lineup-player:not(:disabled)') || get('scoring-title')).focus();
}

function reopenCurrentInnings() {
  if (update(() => reopenInnings(match), 'innings reopening')) {
    resetDeliveryForms();
    focusScoring();
  }
}

function resumePrevious(game) {
  if (game === match) {
    reopenCurrentInnings();
    return;
  }
  const reopened = structuredClone(game);
  const reopening = Boolean(resultLabel(game)) && canReopenInnings(game);
  const saved = previousMatches.filter(savedGame => savedGame !== game);
  if (match) saved.unshift(match);
  if (reopening) {
    reopenInnings(reopened);
    delete reopened.completedAt;
  }
  const reopeningHistory = reopening ? [{ match: game, label: 'innings reopening' }] : [];
  if (replaceScorecards(reopened, saved, reopeningHistory)) focusScoring();
}

function deletePrevious(game) {
  if (!window.confirm(`Delete the saved scorecard for ${matchTitle(game)} from this browser?`)) return;
  const deleted = game === match
    ? replaceScorecards(null, previousMatches)
    : replaceScorecards(match, previousMatches.filter(saved => saved !== game), history);
  if (deleted) get('previous-heading').focus();
}

function renderPreviousMatches() {
  const games = match && resultLabel(match) ? [match, ...previousMatches] : previousMatches;
  get('previous-empty').hidden = games.length > 0;
  get('previous-list').replaceChildren(...games.map(game => {
    const row = node('li', '', 'previous-match');
    const summary = node('div');
    summary.append(node('h3', matchTitle(game)), node('p', savedMatchSummary(game)));
    if (game.completedAt) {
      const time = node('time', completedDate.format(new Date(game.completedAt)));
      time.dateTime = game.completedAt;
      summary.append(time);
    }
    const view = node('button', 'View scorecard');
    view.type = 'button';
    view.setAttribute('aria-label', `View scorecard for ${matchTitle(game)}`);
    view.addEventListener('click', () => openPrevious(game));
    const actions = node('div', '', 'previous-actions');
    actions.append(view);
    if (!resultLabel(game) || canReopenInnings(game)) {
      const resume = node('button', 'Resume scoring');
      resume.type = 'button';
      resume.setAttribute('aria-label', `Resume scoring ${matchTitle(game)}`);
      resume.addEventListener('click', () => resumePrevious(game));
      actions.append(resume);
    }
    const remove = node('button', 'Delete', 'delete-scorecard');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Delete scorecard for ${matchTitle(game)}`);
    remove.addEventListener('click', () => deletePrevious(game));
    actions.append(remove);
    row.append(summary, actions);
    return row;
  }));
}

function scoringHeading(innings, nextBall, overComplete) {
  if (resultLabel(match)) return 'Match complete';
  if (!innings) return 'Opening lineup';
  if (innings.closed) return 'Start second innings';
  if (overComplete) return 'Choose the next bowler';
  return `Over ${nextBall.over} · Ball ${nextBall.ball}`;
}

function render() {
  get('setup').hidden = Boolean(match);
  get('match').hidden = !match;
  get('cricket-format').textContent = `Cricket · T${match?.oversLimit || 10}`;
  renderPreviousMatches();
  if (!match) return;
  const innings = activeInnings(match);
  const score = innings && summarize(innings);
  const nextBall = score && nextDelivery(score.balls);
  const overComplete = innings && !innings.closed && !innings.bowler && nextBall.ball === 1 && score.balls > 0;
  const previousUpdate = history.at(-1)?.label;
  get('match-heading').textContent = matchTitle(match);
  const published = get('published-fixture');
  published.hidden = !match.fixture;
  if (match.fixture) {
    published.href = `../?fixture=${encodeURIComponent(match.fixture.code)}#fixtures`;
    published.textContent = `${match.fixture.code} · View in Match Centre`;
  }
  teamTotals();
  get('match-situation').textContent = situation(innings, score);
  get('scoring-title').textContent = scoringHeading(innings, nextBall, overComplete);
  const lastBall = innings?.deliveries.at(-1);
  get('last-update').textContent = innings?.closed ? innings.closed : overComplete ? `Over ${nextBall.over - 1} complete.`
    : innings?.freeHit ? 'Free hit on the next ball' : lastBall ? `Last delivery · ${describeBall(lastBall)}` : '';
  get('undo-score').disabled = !previousUpdate;
  get('undo-score').title = previousUpdate ? `Undo ${previousUpdate}` : '';
  renderPitch(innings, score);
  renderLineup(innings);
  renderSquads();
  get('ball-entry').hidden = Boolean(!innings || innings.closed || !lineup.hidden);
  const canClose = Boolean(innings && !innings.closed && innings.deliveries.length);
  const canReopen = canReopenInnings(match);
  get('end-innings').hidden = !canClose;
  get('reopen-innings').hidden = !canReopen;
  get('finish-controls').hidden = !canClose && !canReopen;
  renderOvers(innings);
  renderCard();
}

function renderRunOptions(form) {
  const options = form.elements;
  const type = options.dismissal?.value;
  const delivery = options.delivery.value;
  const extra = delivery !== 'legal';
  const wide = delivery === 'wide';
  form.querySelector('.run-credit').hidden = wide;
  form.querySelector('.extra-hint').hidden = !extra;
  form.querySelector('.runs-label').textContent = extra ? 'Runs in addition to the penalty' : 'Runs off the ball';
  const canScoreRuns = !type || ['run-out', 'obstructing'].includes(type);
  options.runs.disabled = !canScoreRuns;
  if (!canScoreRuns) options.runs.value = 0;
  const canMarkBoundary = !wide && options.credit.value === 'bat' && [4, 6].includes(Number(options.runs.value));
  form.querySelector('.boundary-option').hidden = !canMarkBoundary;
  if (!canMarkBoundary) options.boundary.checked = false;
  form.querySelector('.crossed-option').hidden = form === wicketForm || Boolean(type) || Number(options.runs.value) === 0;
}

function renderWicketFields(form = wicketForm, innings = activeInnings(match)) {
  if (!innings || (form === wicketForm && innings.closed)) return;
  const type = form.elements.dismissal.value;
  const before = Object.fromEntries(new FormData(form));
  const fields = get(form === editForm ? 'edit-wicket-fields' : 'wicket-fields');
  fields.hidden = !type;
  fields.replaceChildren();
  if (!type) return;
  const { batting, fielding } = teamsFor(match, innings);
  if (['run-out', 'obstructing'].includes(type)) {
    const dismissed = selectField(fields, 'dismissed', 'Batter out', [innings.striker, innings.nonStriker]);
    const end = selectField(fields, 'end', 'Incoming end before any over change', [
      ['striker', 'Striker’s end'], ['nonStriker', 'Non-striker’s end']
    ]);
    dismissed.value = before.dismissed || innings.striker;
    const naturalEnd = () => dismissed.value === innings.striker ? 'striker' : 'nonStriker';
    end.value = before.end || naturalEnd();
    dismissed.addEventListener('change', () => { end.value = naturalEnd(); });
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
  if (form === editForm && !editing.ball.wicket && editing.hasLaterBalls) {
    const next = selectField(fields, 'nextBatter', 'Incoming batter', batting.players.filter(name => !innings.batters.includes(name)), false);
    next.value = before.nextBatter || '';
  }
}

function updateDismissals(form = wicketForm, innings = activeInnings(match)) {
  if (!innings || (form === wicketForm && innings.closed)) return;
  const options = form.elements;
  const label = form === editForm ? 'No wicket' : 'Choose a dismissal';
  choices(options.dismissal, allowedDismissals(options.delivery.value, innings.freeHit)
    .map(type => [type, dismissalLabels[type]]), label);
  renderRunOptions(form);
  renderWicketFields(form, innings);
}

function resetDeliveryForms() {
  for (const form of deliveryForms) {
    form.reset();
    form.closest('details').open = false;
    renderRunOptions(form);
  }
  get('wicket-delivery').open = false;
  get('wicket-fields').replaceChildren();
  updateDismissals();
}

function postBall(action, moveFocus) {
  if (!update(() => scoreBall(match, action), 'last ball')) return;
  resetDeliveryForms();
  if (!lineup.hidden) focusScoring();
  else if (moveFocus || get('ball-entry').hidden) get('scoring-title').focus();
}

for (const runs of [0, 1, 2, 3, 4, 6]) {
  const quick = node('button', runs);
  quick.type = 'button';
  quick.setAttribute('aria-label', runs === 0 ? 'Dot ball' : runs === 1 ? '1 run' : `${runs} runs`);
  if (runs > 3) quick.dataset.boundary = '';
  quick.addEventListener('click', () => postBall({
    delivery: 'legal', credit: 'bat', runs, crossed: runs % 2 === 1, boundary: runs > 3
  }, false));
  get('quick-runs').append(quick);
}
const wicketButton = node('button', 'W', 'quick-wicket');
wicketButton.type = 'button';
wicketButton.setAttribute('aria-label', 'Wicket');
wicketButton.setAttribute('aria-haspopup', 'dialog');
wicketButton.setAttribute('aria-controls', wicketPicker.id);
wicketButton.addEventListener('click', () => {
  const innings = activeInnings(match);
  const options = allowedDismissals(wicketForm.elements.delivery.value, innings.freeHit)
    .map(type => [type, dismissalLabels[type]]);
  openPicker(wicketPicker, options, type => {
    updateDismissals();
    const dismissal = wicketForm.elements.dismissal;
    dismissal.value = type;
    dismissal.dispatchEvent(new Event('change'));
    extrasOptions.open = false;
    wicketOptions.open = true;
    const field = get('wicket-fields').querySelector('select') || wicketForm.querySelector('button[type="submit"]');
    field.focus();
  });
});
get('quick-runs').append(wicketButton);

get('quick-extras').addEventListener('click', event => {
  const delivery = event.target.closest('button[data-extra]')?.dataset.extra;
  if (delivery) postBall({ delivery, credit: delivery === 'wide' ? 'wide' : 'bat', runs: 0 }, false);
});

setup.addEventListener('submit', event => {
  event.preventDefault();
  const form = new FormData(setup);
  const fixture = tournament?.fixtures.find(row => row.id === form.get('fixture') && row.ready);
  if (!fixture) return;
  const batting = fixture.sides.findIndex(team => team.entry === form.get('first'));
  if (batting === -1) return;
  if (update(() => {
    const draft = newMatch([fixture.sides[batting], fixture.sides[1 - batting]], Number(form.get('overs')));
    match = { ...draft, fixture: { id: fixture.id, code: fixture.code } };
  })) {
    get('squad-feedback').textContent = '';
    focusScoring();
  }
});

function refreshFixtureSides() {
  const fixture = tournament.fixtures.find(row => row.id === setup.elements.fixture.value && row.ready);
  choices(setup.elements.first, fixture ? fixture.sides.map(team => [team.entry, team.name]) : []);
  setup.elements.first.disabled = !fixture;
  setup.querySelector('button[type="submit"]').disabled = !fixture;
}

setup.elements.fixture.addEventListener('change', refreshFixtureSides);
get('refresh-fixtures').addEventListener('click', () => loadTournament(tournament?.client));

function pairingStatus(message = '') {
  const status = get('semifinal-status');
  status.hidden = !message;
  status.textContent = message;
}

function refreshPairingOptions() {
  const selected = new Set(semifinalFields.map(field => field.value).filter(Boolean));
  for (const field of semifinalFields) {
    field.dataset.selectedTeam = field.value;
    for (const option of field.options) {
      option.disabled = !field.value && selected.has(option.value);
    }
  }
}

async function publishPairings(publish, reportError = error) {
  if (savingPairings) return;
  savingPairings = true;
  const buttons = [get('draw-semifinals'), semifinalForm.querySelector('button[type="submit"]')];
  for (const button of buttons) button.disabled = true;
  error();
  pairingStatus();
  try {
    await publish();
    await loadTournament(tournament.client);
    setup.elements.fixture.focus();
  } catch (problem) {
    reportError(problem.message);
  } finally {
    savingPairings = false;
    for (const button of buttons) button.disabled = false;
  }
}

get('draw-semifinals').addEventListener('click', () => {
  if (window.confirm('Randomly assign the four teams to both semi-finals and publish the draw?')) {
    publishPairings(() => drawCricketSemifinals(tournament));
  }
});

semifinalForm.addEventListener('change', event => {
  const changed = event.target;
  const duplicate = changed.value && semifinalFields.find(field => field !== changed && field.value === changed.value);
  if (duplicate) duplicate.value = changed.dataset.selectedTeam || '';
  refreshPairingOptions();
});
semifinalForm.addEventListener('submit', event => {
  event.preventDefault();
  const entries = semifinalFields.map(field => field.value);
  if (entries.some(entry => !entry) || new Set(entries).size !== 4) {
    pairingStatus('Choose each of the four teams once.');
    return;
  }
  publishPairings(() => setCricketSemifinals(tournament, entries), pairingStatus);
});

squadForm.elements.team.addEventListener('change', refreshSquadChoices);
squadForm.addEventListener('submit', event => {
  event.preventDefault();
  const selected = new FormData(squadForm);
  const name = selected.get('player').trim();
  const replaced = squadForm.querySelector('details').open ? selected.get('replaces') : '';
  if (update(() => adjustSquad(match, Number(selected.get('team')), name, replaced), 'squad change')) {
    squadForm.elements.player.value = '';
    squadForm.elements.replaces.value = '';
    get('squad-feedback').textContent = replaced ? `${name} replaces ${replaced}.` : `${name} added to the team.`;
    renderWicketFields();
  }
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
    renderRunOptions(extrasForm);
    updateDismissals();
    get('scoring-title').focus();
  }
});

function deliveryAction(form, innings) {
  const data = new FormData(form);
  const delivery = data.get('delivery');
  const dismissal = data.get('dismissal');
  return {
    delivery, credit: delivery === 'wide' ? 'wide' : data.get('credit'),
    runs: Number(data.get('runs')), crossed: !form.querySelector('.crossed-option').hidden && data.has('crossed'),
    boundary: data.has('boundary'), nextBatter: data.get('nextBatter'),
    wicket: dismissal ? {
      type: dismissal, batter: data.get('dismissed') || innings.striker,
      fielders: [data.get('fielder'), data.get('assist')].filter(Boolean),
      incomingEnd: data.get('end')
    } : null
  };
}

function deliveryButton(inningsIndex, ballIndex, ball, compact = false) {
  const label = describeBall(ball);
  const button = node('button', compact ? ballText(ball) : label, compact ? 'ball-pill' : '');
  button.type = 'button';
  button.title = `Edit ${label}`;
  button.setAttribute('aria-label', button.title);
  button.addEventListener('click', () => openDeliveryEditor(inningsIndex, ballIndex));
  return button;
}

function editError(message = '') {
  get('edit-error').textContent = message;
  get('edit-error').hidden = !message;
}

function openDeliveryEditor(inningsIndex, ballIndex) {
  const innings = match.innings[inningsIndex];
  const ball = innings.deliveries[ballIndex];
  const wickets = innings.deliveries.slice(0, ballIndex).flatMap(row => row.wicket ? [row.wicket.batter] : []);
  const batters = innings.batters.slice(0, wickets.length + 2);
  const nonStriker = ball.nonStriker || batters.find(name => name !== ball.striker && !wickets.includes(name));
  editing = { inningsIndex, ballIndex, ball, hasLaterBalls: ballIndex < innings.deliveries.length - 1,
    pitch: { batting: innings.batting, striker: ball.striker, nonStriker, freeHit: ball.freeHit, batters } };
  editForm.reset();
  editError();
  get('edit-wicket-fields').replaceChildren();
  get('edit-context').textContent = describeBall(ball);
  const options = editForm.elements;
  options.delivery.value = ball.delivery;
  options.credit.value = ball.delivery === 'wide' ? 'bat' : ball.credit;
  options.runs.value = ball.runs;
  options.crossed.checked = deliveryCrossed(innings, ballIndex);
  options.boundary.checked = ball.boundary;
  options.dismissal.value = '';
  updateDismissals(editForm, editing.pitch);
  options.dismissal.value = ball.wicket?.type || '';
  renderRunOptions(editForm);
  renderWicketFields(editForm, editing.pitch);
  if (options.dismissed) options.dismissed.value = ball.wicket.batter;
  if (options.end) options.end.value = ball.wicket.incomingEnd;
  if (options.fielder) options.fielder.value = ball.wicket.fielders[0];
  if (options.assist) options.assist.value = ball.wicket.fielders[1] || '';
  editDialog.showModal();
}

for (const form of [...deliveryForms, editForm]) {
  const deliveryFields = get('delivery-fields').content.cloneNode(true);
  if (form === editForm) get('edit-runs').append(deliveryFields);
  else if (form === wicketForm) get('wicket-delivery').append(deliveryFields);
  else form.prepend(deliveryFields);
  const options = form.elements;
  const isWicketForm = form === wicketForm;
  const isEditForm = form === editForm;
  const pitch = () => isEditForm ? editing.pitch : activeInnings(match);
  if (isWicketForm || isEditForm) {
    const dismissal = selectField(get(isEditForm ? 'edit-dismissal' : 'dismissal-picker'), 'dismissal', 'Dismissal', [], isWicketForm);
    dismissal.addEventListener('change', () => {
      renderRunOptions(form);
      renderWicketFields(form, pitch());
    });
  } else {
    options.delivery.querySelector('[value="wide"]').defaultSelected = true;
    options.credit.querySelector('[value="bye"]').defaultSelected = true;
  }
  options.delivery.addEventListener('change', options.dismissal ? () => updateDismissals(form, pitch()) : () => renderRunOptions(form));
  options.credit.addEventListener('change', () => renderRunOptions(form));
  options.runs.addEventListener('input', () => {
    options.crossed.checked = Number(options.runs.value) % 2 === 1;
    options.boundary.checked = false;
    renderRunOptions(form);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const action = deliveryAction(form, pitch());
    if (!isEditForm) {
      postBall(action, true);
    } else {
      editError();
      if (update(() => reviseDelivery(match, editing.inningsIndex, editing.ballIndex, action), 'delivery correction', editError)) {
        editDialog.close();
        resetDeliveryForms();
        get('card-heading').focus();
      }
    }
  });
}

get('cancel-edit').addEventListener('click', () => editDialog.close());
get('close-previous').addEventListener('click', () => previousDialog.close());

get('end-innings').addEventListener('click', () => {
  if (!window.confirm('Close this innings at the current score?')) return;
  if (update(() => endInnings(match), 'innings closure')) focusScoring();
});
get('reopen-innings').addEventListener('click', reopenCurrentInnings);

get('undo-score').addEventListener('click', () => {
  const previous = history.pop();
  if (!previous) return;
  update(() => {
    match = previous.match;
    cardIndex = match.innings.length - 1;
  });
  resetDeliveryForms();
  get('squad-feedback').textContent = '';
  if (get('undo-score').disabled) get('scoring-title').focus();
});

get('reset-match').addEventListener('click', () => {
  if (!resultLabel(match) && !window.confirm('Save this scorecard for later and set up a new match?')) return;
  if (replaceScorecards(null, [match, ...previousMatches])) setup.elements.fixture.focus();
});

try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  match = stored?.match;
  history = stored?.history || [];
  previousMatches = stored?.previousMatches || [];
  cardIndex = Math.max(0, (match?.innings.length ?? 1) - 1);
  render();
  resetDeliveryForms();
} catch {
  error('The saved scoring session could not be loaded.');
}

let tournamentClient;
export async function loadTournament(client = tournamentClient) {
  tournamentClient = client;
  const refresh = get('refresh-fixtures');
  if (refresh.disabled) return;
  refresh.disabled = true;
  error();
  try {
    tournament = await cricketTournament(client);
    const fixtureSelect = setup.elements.fixture;
    choices(fixtureSelect, tournament.fixtures.map(fixture => {
      const pairing = fixture.sides.every(Boolean) && fixture.sides.length === 2
        ? fixture.sides.map(team => team.name).join(' vs ') : 'Teams TBD';
      return [fixture.id, `${fixture.stage_label} · ${pairing}${fixture.status === 'completed' ? ' (completed)' : ''}`];
    }), 'Choose a fixture');
    for (const option of fixtureSelect.options) {
      if (option.value) option.disabled = !tournament.fixtures.find(fixture => fixture.id === option.value)?.ready;
    }
    if (!fixtureSelect.value || fixtureSelect.selectedOptions[0]?.disabled) {
      fixtureSelect.value = tournament.fixtures.find(fixture => fixture.ready)?.id || '';
    }
    get('draw-semifinals').hidden = !tournament.canDraw;
    get('semifinal-setup').hidden = !tournament.canSetup;
    if (tournament.canSetup) {
      const teams = tournament.eligibleTeams.map(team => [team.entry, team.name]);
      for (const [i, field] of semifinalFields.entries()) {
        const assigned = tournament.semifinalSlots[i].entry_id;
        choices(field, teams, 'Choose a team');
        if (!get('semifinal-setup').open || !field.value) field.value = assigned || '';
      }
      refreshPairingOptions();
    }
    get('playoff-status').textContent = !tournament.fixtures.length ? 'The Saturday cricket fixtures are awaiting setup.'
      : tournament.canDraw ? 'Saturday, 19 December · Set the semi-final teams to start scoring.'
      : 'Saturday, 19 December · The final is available once both semi-final results are published.';
    refreshFixtureSides();
  } catch (problem) {
    error(problem.message);
  } finally {
    refresh.disabled = false;
  }
}
