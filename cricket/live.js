import { connect, read } from '../js/supabase-client.js';
import { activeInnings, overs, resultLabel, summarize } from './scoring.js';
import { ballText, describeBall, node, renderInningsCard, renderInningsTabs, renderTeamTotals, situation, wicketText } from './card-view.js';
import { liveInterval, liveTable, readLiveScorecard } from './live-data.js';

const get = id => document.getElementById(id);
const status = get('live-status');
const announce = message => { if (status.textContent !== message) status.textContent = message; };
const fixtureLabels = { 'CR-SF1': 'Semi-final 1', 'CR-SF2': 'Semi-final 2', 'CR-F': 'Final' };
const fixtureCode = new URLSearchParams(location.search).get('fixture');
const time = new Intl.DateTimeFormat('en-IN', { timeStyle: 'medium', timeZone: 'Asia/Kolkata' });
const overViews = new Map();
let game;
let selectedInnings = 0;

function overDetails(innings) {
  const groups = new Map();
  let runs = 0;
  let wickets = 0;
  let balls = 0;
  for (const ball of innings.deliveries) {
    const addedRuns = ball.runs + Number(ball.delivery !== 'legal');
    runs += addedRuns;
    wickets += Number(Boolean(ball.wicket));
    balls += Number(ball.delivery === 'legal');
    if (!groups.has(ball.over)) groups.set(ball.over, { deliveries: [], runs: 0, wickets: 0 });
    const group = groups.get(ball.over);
    group.deliveries.push({ ball, total: `${runs}/${wickets}`, overs: overs(balls) });
    group.runs += addedRuns;
    group.wickets += Number(Boolean(ball.wicket));
  }
  return [...groups].reverse();
}

function outcome(ball) {
  const runs = ball.runs === 1 ? '1 run' : `${ball.runs} runs`;
  const credit = { bat: runs, wide: `${ball.runs + 1} wides`, bye: `${runs} in byes`, 'leg-bye': `${runs} in leg byes` };
  if (ball.delivery === 'wide') return ball.runs ? credit.wide : 'Wide';
  if (ball.delivery === 'no-ball') return ball.runs ? `No-ball + ${credit[ball.credit]}` : 'No-ball';
  if (ball.boundary && ball.credit === 'bat') return ball.runs === 6 ? 'Six' : 'Four';
  return ball.runs ? credit[ball.credit] : ball.wicket ? 'Wicket' : 'Dot ball';
}

function renderDelivery({ ball, total, overs: overCount }) {
  const item = node('li', '', 'live-delivery');
  const chip = node('span', ballText(ball), 'ball-pill');
  chip.classList.toggle('is-extra', ball.credit !== 'bat' || ball.delivery !== 'legal');
  chip.classList.toggle('is-wicket', Boolean(ball.wicket));
  const details = node('div', '', 'live-delivery-detail');
  details.append(node('strong', `${ball.bowler} to ${ball.striker}`),
    node('span', `${outcome(ball)}${ball.freeHit ? ' · Free hit' : ''}`));
  if (ball.wicket) details.append(node('span', `${ball.wicket.batter} out · ${wicketText(ball.wicket, ball.bowler)}`));
  const score = node('div', '', 'live-delivery-score');
  score.append(node('strong', total), node('span', `${overCount} ov`));
  const label = node('div', '', 'live-delivery-label');
  label.append(node('span', `Ball ${ball.ball}`), chip);
  item.append(label, details, score);
  return item;
}

function renderOvers(index) {
  const target = get('live-overs');
  const innings = game.innings[index];
  get('live-ball-team').textContent = innings ? `${game.teams[index].name} batting` : '';
  if (!innings?.deliveries.length) {
    target.replaceChildren(node('p', 'Deliveries appear here after the first ball.'));
    return;
  }
  const groups = overDetails(innings);
  const view = overViews.get(index) || new Map();
  overViews.set(index, view);
  const focused = target.contains(document.activeElement) ? document.activeElement.parentElement.dataset.over : null;
  target.replaceChildren(...groups.map(([over, group], i) => {
    const row = node('details', '', 'live-over');
    row.dataset.over = over;
    row.open = view.get(over) ?? i === 0;
    row.addEventListener('toggle', () => { if (row.isConnected) view.set(over, row.open); });
    const summary = node('summary');
    summary.append(node('strong', `Over ${over}`), node('span', `${group.runs} ${group.runs === 1 ? 'run' : 'runs'} · ${group.wickets} ${group.wickets === 1 ? 'wicket' : 'wickets'}`));
    const deliveries = node('ol', '', 'live-deliveries');
    deliveries.setAttribute('role', 'list');
    deliveries.append(...group.deliveries.map(renderDelivery));
    row.append(summary, deliveries);
    return row;
  }));
  if (focused) target.querySelector(`[data-over="${focused}"] summary`)?.focus({ preventScroll: true });
}

function renderInnings(index) {
  selectedInnings = index;
  renderInningsCard(game, index, get('live-innings-card'), { showLog: false });
  renderOvers(index);
}

function renderMatch(previous) {
  const innings = activeInnings(game);
  const heading = game.teams.map(team => team.name).join(' vs ');
  document.title = `${heading} · MPL Cricket`;
  get('live-match-heading').textContent = heading;
  get('live-phase').textContent = resultLabel(game) ? 'Completed' : innings?.closed ? 'Innings break' : innings?.deliveries.length ? 'Live' : 'Awaiting first ball';
  renderTeamTotals(game, get('live-team-totals'));
  get('live-situation').textContent = innings ? situation(game, innings, summarize(innings)) : 'Waiting for the opening lineup.';
  const lastBall = innings?.deliveries.at(-1);
  get('live-last-ball').textContent = lastBall ? `Last delivery · ${describeBall(lastBall)}` : '';
  const tabs = get('live-innings-tabs');
  const inningsChanged = previous?.innings.length !== game.innings.length;
  const index = inningsChanged ? Math.max(0, game.innings.length - 1) : selectedInnings;
  if (inningsChanged || heading !== previous?.teams.map(team => team.name).join(' vs ')) {
    renderInningsTabs(game, index, tabs, next => {
      [...tabs.children].forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === next)));
      renderInnings(next);
    });
  }
  renderInnings(index);
  get('live-match').hidden = false;
}

async function start() {
  if (!Object.hasOwn(fixtureLabels, fixtureCode)) {
    announce('Choose a cricket fixture in Match Centre to see its scorecard.');
    return;
  }
  get('live-fixture-name').textContent = `Cricket · ${fixtureLabels[fixtureCode]} · ${fixtureCode}`;
  get('live-fixture-back').href = `../?fixture=${encodeURIComponent(fixtureCode)}#fixtures`;
  const client = await connect();
  let matchId;
  let revision;
  let refreshing = false;
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      if (!matchId) {
        const fixture = await read(client.from('matches').select('id, seasons!inner(slug)')
          .eq('code', fixtureCode).eq('seasons.slug', 'season-3').maybeSingle());
        if (!fixture) {
          announce('This cricket fixture is awaiting publication.');
          return;
        }
        matchId = fixture.id;
        client.channel(`mpl-cricket-${matchId}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: liveTable, filter: `match_id=eq.${matchId}` }, refresh)
          .subscribe(state => { if (state === 'SUBSCRIBED') void refresh(); });
      }
      const version = await read(client.from(liveTable).select('revision').eq('match_id', matchId).maybeSingle());
      if (!version) {
        announce('The scorecard will appear when the scorer sets up this match.');
        get('live-match').hidden = true;
        get('live-updated').textContent = '';
        revision = undefined;
        game = undefined;
        overViews.clear();
      } else {
        if (revision !== version.revision) {
          const row = await readLiveScorecard(client, matchId);
          if (!row) return;
          const previous = game;
          game = row.scorecard;
          renderMatch(previous);
          revision = row.revision;
          get('live-updated').textContent = `Last score update ${time.format(new Date(row.updated_at))} IST`;
        }
        announce(resultLabel(game) ? 'Final scorecard' : 'Updates automatically while the match is scored');
      }
    } catch {
      announce(game ? 'Connection delayed. Showing the last received score and reconnecting.' : 'Connecting to the scorecard. Retrying…');
    } finally {
      refreshing = false;
    }
  }
  setInterval(() => { if (!document.hidden) void refresh(); }, liveInterval);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  window.addEventListener('online', () => void refresh());
  await refresh();
}

start().catch(problem => announce(problem.message));
