import { dismissalLabels, overs, resultLabel, summarize, targetFor, teamsFor } from './scoring.js';

export function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}

export function renderTeamTotals(match, target) {
  const overLabel = match.oversLimit === 1 ? 'over' : 'overs';
  target.replaceChildren(...match.teams.map((team, index) => {
    const innings = match.innings[index];
    const score = innings && summarize(innings);
    const tile = node('div', '', `score-team team-${team.name.toLowerCase()}`);
    tile.classList.toggle('is-batting', Boolean(innings && !innings.closed));
    tile.append(node('span', team.name), node('b', score ? `${score.runs}/${score.wickets}` : '—'),
      node('small', score ? `${overs(score.balls)} / ${match.oversLimit} ${overLabel}` : 'Yet to bat'));
    return tile;
  }));
}

export function situation(match, innings, score) {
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

export function ballText(ball) {
  const suffix = { wide: 'wd', 'no-ball': 'nb', bye: 'b', 'leg-bye': 'lb', bat: '' };
  const label = ball.delivery === 'wide' || ball.delivery === 'no-ball'
    ? `${suffix[ball.delivery]}${ball.runs ? '+' + ball.runs + (ball.credit === 'wide' ? '' : suffix[ball.credit]) : ''}`
    : `${ball.runs}${ball.runs ? suffix[ball.credit] : ''}`;
  return ball.wicket ? (label === '0' ? 'W' : `${label}·W`) : label;
}

export function wicketText(wicket, bowler) {
  if (!wicket) return '';
  const fielders = wicket.fielders.join(' / ');
  if (wicket.type === 'caught') return `Caught ${fielders}, bowled ${bowler}`;
  if (wicket.type === 'stumped') return `Stumped ${fielders}, bowled ${bowler}`;
  if (wicket.type === 'run-out') return `Run out (${fielders})`;
  if (['bowled', 'hit-wicket'].includes(wicket.type)) return `${dismissalLabels[wicket.type]} · ${bowler}`;
  return dismissalLabels[wicket.type];
}

export function describeBall(ball) {
  const dismissal = ball.wicket ? ` · ${ball.wicket.batter} out · ${wicketText(ball.wicket, ball.bowler)}` : '';
  return `Over ${ball.over} · Ball ${ball.ball} · ${ball.bowler} to ${ball.striker} · ${ballText(ball)}${dismissal}`;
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

export function renderInningsTabs(game, current, tabs, select) {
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

export function renderInningsCard(game, inningsIndex, target, { renderDelivery, logOpen = false, onLogToggle, showLog = true } = {}) {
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
  if (showLog && innings.deliveries.length) {
    const log = node('details', '', 'delivery-log');
    log.open = logOpen;
    if (onLogToggle) log.addEventListener('toggle', () => { if (log.isConnected) onLogToggle(log.open); });
    log.append(node('summary', 'Full delivery log'));
    const items = node('ol');
    items.setAttribute('role', 'list');
    for (const [index, ball] of innings.deliveries.entries()) {
      const item = node('li');
      if (renderDelivery) item.append(renderDelivery(innings.batting, index, ball));
      else item.textContent = describeBall(ball);
      items.append(item);
    }
    log.append(items);
    target.append(log);
  }
}
