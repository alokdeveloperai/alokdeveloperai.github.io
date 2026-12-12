export const dismissalLabels = {
  bowled: 'Bowled', caught: 'Caught', stumped: 'Stumped', 'hit-wicket': 'Hit wicket',
  'run-out': 'Run out', obstructing: 'Obstructing the field', 'hit-twice': 'Hit the ball twice'
};
const bowlerWickets = ['bowled', 'caught', 'stumped', 'hit-wicket'];
const fieldedWickets = ['caught', 'stumped', 'run-out'];

export const activeInnings = match => match.innings.at(-1);
export const overs = balls => `${Math.floor(balls / 6)}.${balls % 6}`;

function requireScore(condition, message) {
  if (!condition) throw new Error(message);
}

export function teamsFor(match, innings) {
  return {
    batting: match.teams[innings.batting],
    fielding: match.teams[1 - innings.batting]
  };
}

export function newMatch(teams, useFreeHits) {
  requireScore(teams.length === 2 && teams.every(team => team?.players.length === 10) &&
    teams[0].name !== teams[1].name, 'Choose two different 10-player teams.');
  return { teams, useFreeHits, innings: [], oversLimit: 10 };
}

export function startInnings(match, striker, nonStriker, bowler) {
  const previous = activeInnings(match);
  requireScore(!previous || (previous.closed && match.innings.length === 1), 'Finish the current innings first.');
  const innings = {
    batting: match.innings.length, striker, nonStriker, bowler,
    batters: [striker, nonStriker], deliveries: [], closed: '', freeHit: false
  };
  const { batting, fielding } = teamsFor(match, innings);
  requireScore(striker !== nonStriker && batting.players.includes(striker) && batting.players.includes(nonStriker),
    'Choose two different opening batters.');
  requireScore(fielding.players.includes(bowler), 'Choose a bowler from the fielding team.');
  match.innings.push(innings);
}

export function summarize(innings) {
  const batting = new Map(innings.batters.map(name => [name, { name, runs: 0, balls: 0, fours: 0, sixes: 0 }]));
  const bowling = new Map();
  const fielding = new Map();
  const extras = { wide: 0, 'no-ball': 0, bye: 0, 'leg-bye': 0 };
  const score = { runs: 0, wickets: 0, balls: 0, batting, bowling, fielding, extras, falls: [] };
  for (const ball of innings.deliveries) {
    const batter = batting.get(ball.striker);
    if (!bowling.has(ball.bowler)) {
      bowling.set(ball.bowler, { name: ball.bowler, runs: 0, balls: 0, wickets: 0, overs: new Map() });
    }
    const bowler = bowling.get(ball.bowler);
    const over = bowler.overs.get(ball.over) || { runs: 0, balls: 0 };
    if (ball.delivery !== 'wide') batter.balls += 1;
    if (ball.delivery === 'wide') extras.wide += ball.runs + 1;
    else {
      if (ball.delivery === 'no-ball') extras['no-ball'] += 1;
      if (ball.credit === 'bat') {
        batter.runs += ball.runs;
        if (ball.boundary && ball.runs === 4) batter.fours += 1;
        if (ball.boundary && ball.runs === 6) batter.sixes += 1;
      } else extras[ball.credit] += ball.runs;
    }
    const legal = Number(ball.delivery === 'legal');
    const charged = (ball.credit === 'bat' || ball.delivery === 'wide' ? ball.runs : 0) + (1 - legal);
    score.balls += legal;
    score.runs += ball.runs + (1 - legal);
    bowler.balls += legal;
    bowler.runs += charged;
    over.balls += legal;
    over.runs += charged;
    bowler.overs.set(ball.over, over);
    if (!ball.wicket) continue;
    score.wickets += 1;
    const dismissal = { ...ball.wicket, bowler: ball.bowler };
    batting.get(dismissal.batter).dismissal = dismissal;
    score.falls.push({ ...dismissal, runs: score.runs, wickets: score.wickets, balls: score.balls });
    if (bowlerWickets.includes(dismissal.type)) bowler.wickets += 1;
    for (const fielder of dismissal.fielders) {
      const row = fielding.get(fielder) || { name: fielder, caught: 0, stumped: 0, 'run-out': 0 };
      row[dismissal.type] += 1;
      fielding.set(fielder, row);
    }
  }
  return score;
}

export function targetFor(match, innings) {
  return innings.batting === 1 ? summarize(match.innings[0]).runs + 1 : null;
}

export function availableBowlers(match, innings) {
  const { fielding } = teamsFor(match, innings);
  const bowling = summarize(innings).bowling;
  const lastBowler = innings.deliveries.at(-1)?.bowler;
  const secondOvers = [...bowling.values()].filter(row => row.overs.size === 2).length;
  const openingBatters = innings.batting === 1 ? match.innings[0].batters.slice(0, 2) : [];
  const openerHasTwo = openingBatters.some(name => bowling.get(name)?.overs.size === 2);
  return fielding.players.filter(name => {
    const used = bowling.get(name)?.overs.size || 0;
    return name !== lastBowler && used < 2 &&
      (!used || (secondOvers < 2 && !(openingBatters.includes(name) && openerHasTwo)));
  });
}

export function setBowler(match, bowler) {
  const innings = activeInnings(match);
  requireScore(innings && !innings.closed && !innings.bowler && availableBowlers(match, innings).includes(bowler),
    'Choose an eligible bowler at the start of the over.');
  innings.bowler = bowler;
}

export function setBatter(match, batter) {
  const innings = activeInnings(match);
  const { batting } = teamsFor(match, innings);
  requireScore(!innings.closed && (!innings.striker || !innings.nonStriker) &&
    batting.players.includes(batter) && !innings.batters.includes(batter), 'Choose a batter who has not batted.');
  innings.batters.push(batter);
  if (!innings.striker) innings.striker = batter;
  else innings.nonStriker = batter;
}

export function allowedDismissals(delivery, freeHit) {
  if (delivery === 'wide' && freeHit) return ['run-out', 'obstructing'];
  if (freeHit || delivery === 'no-ball') return ['run-out', 'obstructing', 'hit-twice'];
  if (delivery === 'wide') return ['stumped', 'hit-wicket', 'run-out', 'obstructing'];
  return Object.keys(dismissalLabels);
}

export function scoreBall(match, action) {
  const innings = activeInnings(match);
  requireScore(innings && !innings.closed && innings.striker && innings.nonStriker && innings.bowler,
    'Choose the two batters and the bowler before scoring.');
  const { batting, fielding } = teamsFor(match, innings);
  const before = summarize(innings);
  const { delivery, credit, runs, crossed, boundary } = action;
  requireScore(['legal', 'wide', 'no-ball'].includes(delivery) &&
    (delivery === 'wide' ? credit === 'wide' : ['bat', 'bye', 'leg-bye'].includes(credit)),
    'Choose a valid delivery and run type.');
  requireScore(Number.isInteger(runs) && runs >= 0 && runs <= 30, 'Enter a whole number from 0 to 30.');
  let wicket = action.wicket;
  if (wicket) {
    const { type, batter, fielders, incomingEnd } = wicket;
    const mayDismissEither = ['run-out', 'obstructing'].includes(type);
    requireScore(allowedDismissals(delivery, innings.freeHit).includes(type), 'Choose a dismissal allowed on this ball.');
    requireScore(batter === innings.striker || (mayDismissEither && batter === innings.nonStriker),
      'Choose a batter currently at the crease.');
    requireScore(mayDismissEither || runs === 0, 'This dismissal cannot also carry completed runs.');
    requireScore(!mayDismissEither || ['striker', 'nonStriker'].includes(incomingEnd),
      'Choose which end the incoming batter takes.');
    if (fieldedWickets.includes(type)) {
      const max = type === 'run-out' ? 2 : 1;
      requireScore(fielders.length >= 1 && fielders.length <= max && new Set(fielders).size === fielders.length &&
        fielders.every(name => fielding.players.includes(name)), 'Choose the fielder or distinct fielders involved.');
    }
    const target = targetFor(match, innings);
    if (target !== null && before.runs + runs + Number(delivery !== 'legal') >= target) wicket = null;
  }
  const legal = delivery === 'legal';
  innings.deliveries.push({
    over: Math.floor(before.balls / 6) + 1, ball: before.balls % 6 + 1,
    striker: innings.striker, bowler: innings.bowler, delivery, credit, runs,
    boundary: credit === 'bat' && Boolean(boundary), freeHit: innings.freeHit, wicket
  });
  if (wicket) {
    const end = ['run-out', 'obstructing'].includes(wicket.type) ? wicket.incomingEnd : 'striker';
    const remaining = wicket.batter === innings.striker ? innings.nonStriker : innings.striker;
    innings.striker = end === 'striker' ? '' : remaining;
    innings.nonStriker = end === 'nonStriker' ? '' : remaining;
  } else if (crossed) {
    [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
  }
  innings.freeHit = match.useFreeHits && (delivery === 'no-ball' || (innings.freeHit && !legal));
  const after = summarize(innings);
  const target = targetFor(match, innings);
  if (target !== null && after.runs >= target) innings.closed = 'Target reached';
  else if (after.wickets === batting.players.length - 1) innings.closed = 'All out';
  else if (after.balls === match.oversLimit * 6) innings.closed = 'Overs complete';
  if (legal && after.balls % 6 === 0) {
    [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
    innings.bowler = '';
  }
}

export function endInnings(match) {
  const innings = activeInnings(match);
  requireScore(innings && !innings.closed && innings.deliveries.length, 'Record a delivery before closing the innings.');
  innings.closed = 'Closed by scorer';
}

export function resultLabel(match) {
  const second = match.innings[1];
  if (!second?.closed) return '';
  const firstRuns = summarize(match.innings[0]).runs;
  const chase = summarize(second);
  if (firstRuns === chase.runs) return 'Match tied';
  if (firstRuns > chase.runs) {
    const margin = firstRuns - chase.runs;
    return `${match.teams[0].name} won by ${margin} ${margin === 1 ? 'run' : 'runs'}`;
  }
  const margin = match.teams[1].players.length - 1 - chase.wickets;
  return `${match.teams[1].name} won by ${margin} ${margin === 1 ? 'wicket' : 'wickets'}`;
}
