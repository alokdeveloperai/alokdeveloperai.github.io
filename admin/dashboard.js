import { connect, read } from '../js/supabase-client.js';
import { describe, element, scoreLabel, statusLabel } from '../js/tournament.js';

const get = id => document.getElementById(id);
const status = get('dashboard-status');
const editor = get('admin-editor');
const seasonSelect = get('admin-season');
const stages = ['pool', 'league', 'winners', 'losers', 'quarter-final', 'semi-final', 'third-place', 'final'];
const sportCodes = { carrom: 'Carrom', tt: 'Table tennis', chess: 'Chess', cricket: 'Cricket' };
const actions = {
  overview: 'Overview', matches: 'Fixtures', results: 'Results', entries: 'Sport entries', teams: 'Teams', players: 'Players',
  team_members: 'Team assignments', pools: 'Pools', pool_entries: 'Pool assignments', schedule_sessions: 'Sessions',
  scoring_rules: 'Scoring rules', point_adjustments: 'Points adjustments', sports: 'Sports', seasons: 'Season settings', audit: 'Audit history'
};

let client;
let data;
let lookup;
const primarySections = ['overview', 'matches', 'results', 'teams', 'players'];
const sectionHelp = {
  matches: 'Schedule a match, assign participants, or change its status.',
  results: 'Choose a match, enter the score or outcome, and publish it.',
  players: 'Add an organizer-approved player or edit an existing player’s name.',
  entries: 'Build individual entries, doubles pairings, or cricket squads.',
  team_members: 'Assign players to their teams.',
  pool_entries: 'Place entries in pools or confirm a qualification rank manually.'
};
const recordNames = {
  matches: 'fixture', players: 'player', entries: 'entry', teams: 'team',
  team_members: 'team assignment', pools: 'pool', pool_entries: 'pool assignment',
  schedule_sessions: 'session', scoring_rules: 'scoring rule', point_adjustments: 'points adjustment', sports: 'sport'
};

let current = 'overview';
let selectedId;
let adding = false;
const sectionFilters = new Map();
let busy = false;

const field = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
const number = (key, label, min, extra = {}) => field(key, label, 'number', { min, ...extra });
const pick = (key, label, options, optional = false) => field(key, label, 'select', { options, optional });
const choices = values => values.map(value => [value, value]);
const records = (table, name = row => row.name) => (data?.[table] || []).map(row => [row.id, name(row)]);
const sportName = id => lookup.sports.get(id)?.name;
const teamName = id => lookup.teams.get(id)?.name;
const calendarDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC'
});
const dayName = value => value ? calendarDate.format(new Date(`${value}T00:00:00Z`)) : 'Date to be decided';
const fixtureOrder = (a, b) =>
  (a.match_date || '9999').localeCompare(b.match_date || '9999')
  || (a.starts_at || '99:00').localeCompare(b.starts_at || '99:00')
  || (a.session_label || '').localeCompare(b.session_label || '')
  || a.code.localeCompare(b.code, 'en', { numeric: true });
const reason = (label = 'Reason') => field('audit_reason', label, 'textarea', { optional: true });

function button(label, click, type = 'button') {
  const node = element('button', '', label);
  node.type = type;
  if (click) node.addEventListener('click', click);
  if (type === 'submit') node.classList.add('primary-button');
  return node;
}

function setArea(area, { id = null, create = false, focus = true } = {}) {
  current = area;
  selectedId = id;
  adding = create;
  renderEditor();
  if (focus) editor.querySelector('h2')?.focus();
}

function heading(text) {
  const node = element('h2', '', text);
  node.tabIndex = -1;
  return node;
}

function showStatus(message, state = '') {
  status.textContent = message;
  status.dataset.state = state;
}

function addField(container, spec, value) {
  const label = element('label', 'admin-field', spec.label);
  let input;
  if (spec.type === 'textarea') {
    input = element('textarea');
    input.rows = spec.rows || 3;
  } else if (spec.type === 'select') {
    input = element('select');
    input.append(new Option(spec.optional ? 'None' : 'Select…', ''));
    for (const [key, text] of spec.options) input.append(new Option(text, key));
  } else {
    input = element('input');
    input.type = spec.type;
    if (spec.min !== undefined) input.min = spec.min;
    if (spec.max !== undefined) input.max = spec.max;
    if (spec.type === 'number') input.step = spec.step || '1';
  }
  input.name = spec.key;
  input.required = !spec.optional && spec.type !== 'checkbox';
  if (spec.type === 'checkbox') input.checked = Boolean(value ?? spec.default);
  else input.value = value ?? spec.default ?? '';
  label.append(input);
  container.append(label);
  return input;
}

function valuesOf(form) {
  const values = {};
  for (const input of form.querySelectorAll('input,select,textarea')) {
    if (!input.name || input.disabled) continue;
    if (input.type === 'checkbox') values[input.name] = input.checked;
    else if (input.type === 'number') values[input.name] = input.value === '' ? null : Number(input.value);
    else values[input.name] = input.value.trim() || null;
  }
  return values;
}

function seasonFields() {
  return [field('slug', 'Season URL identifier'), field('name', 'Name'), field('starts_on', 'First date', 'date'),
    field('ends_on', 'Last date', 'date'), field('time_zone', 'IANA time zone', 'text', { default: 'Asia/Kolkata' })];
}

function entityFields(entity, row) {
  const sports = records('sports');
  const teams = records('teams');
  const players = records('players');
  const entries = records('entries', entry => `${sportName(entry.sport_id)} · ${teamName(entry.team_id)} · ${lookup.entryName(entry.id)}`);
  const pools = records('pools', pool => `${sportName(pool.sport_id)} · ${pool.name}`);
  const sport = pick('sport_id', 'Sport', sports);
  const team = pick('team_id', 'Team', teams);
  switch (entity) {
    case 'seasons': return [...seasonFields(), field('published', 'Publish season', 'checkbox')];
    case 'sports': return [pick('code', 'Sport discipline', Object.entries(sportCodes)), field('name', 'Display name'),
      field('format_label', 'Format label'), field('rules', 'Public rules', 'textarea', { optional: true })];
    case 'teams': return [field('slug', 'Team identifier'), field('name', 'Name'), field('color_label', 'Colour name'),
      field('color', 'Colour', 'color', { default: '#d93f2c' }), number('display_order', 'Display order', 0, { default: 0 })];
    case 'players': return [field('name', 'Name'), reason('Reason when editing a name used in a started fixture')];
    case 'team_members': return [pick('player_id', 'Player', players), team];
    case 'entries': return [sport, team, field('label', 'Entry display name', 'text', { optional: true })];
    case 'pools': return [sport, field('name', 'Pool name'), number('qualify_count', 'Number of qualifiers', 0, { default: 0 }),
      field('tiebreakers', 'Tie-breakers in order, comma-separated (won, net_score, score_for)', 'text', { optional: true }),
      field('qualification_ready', 'Pool fixture list is complete and ready for automatic qualification', 'checkbox')];
    case 'pool_entries': return [sport, pick('pool_id', 'Pool', pools), pick('entry_id', 'Entry', entries),
      number('manual_rank', 'Manually confirmed qualifier rank', 1, { optional: true }), reason('Reason for manual qualification')];
    case 'schedule_sessions': return [field('name', 'Session or break name'), field('session_date', 'Date', 'date'),
      field('starts_at', 'Starts at', 'time'), field('ends_at', 'Ends at', 'time')];
    case 'matches': return [sport, field('code', 'Match code'), pick('stage', 'Stage', choices(stages)),
      pick('pool_id', 'Pool for pool-stage matches', pools, true), field('match_date', 'Match date', 'date', { optional: true }),
      field('starts_at', 'Time', 'time', { optional: true }),
      pick('session_label', 'Session', choices([...new Set(['Lunch', 'Tea', row?.session_label].filter(Boolean))]), true),
      field('stage_label', 'Published stage label', 'text', { optional: true }),
      field('fixture_note', 'Fixture note', 'text', { optional: true }),
      pick('session_id', 'Scheduled time block', records('schedule_sessions', item => `${item.session_date} · ${item.name}`), true),
      pick('status', 'Status', Object.entries(statusLabel).filter(([key]) => key !== 'completed')),
      reason('Reason for any manual slot assignment')];
    case 'scoring_rules': return [sport, pick('stage', 'Stage', choices(['all', ...stages])),
      ...['pool', 'team'].flatMap(group => ['win', 'draw', 'loss'].map(outcome =>
        number(`${group}_${outcome}`, group === 'team' && outcome === 'draw'
          ? 'Overall draw points (0.5 for Chess league or its pools)'
          : `${group === 'pool' ? 'Pool' : 'Overall team'} points · ${outcome}`,
          undefined, { step: 'any', optional: true })))];
    case 'point_adjustments': return [team, { ...sport, optional: true }, number('points', 'Points adjustment', undefined, { step: 'any' }),
      field('reason', 'Reason', 'textarea')];
    default: throw new Error(`Unknown management area ${entity}`);
  }
}

function titleFor(entity, row) {
  switch (entity) {
    case 'matches': case 'results': return `${row.code} · ${sportName(row.sport_id)} · ${statusLabel[row.status]}`;
    case 'team_members': return `${lookup.players.get(row.player_id)?.name} · ${teamName(row.team_id)}`;
    case 'entries': return `${sportName(row.sport_id)} · ${teamName(row.team_id)} · ${lookup.entryName(row.id)}`;
    case 'pool_entries': return `${lookup.pools.get(row.pool_id)?.name} · ${lookup.entryName(row.entry_id)}`;
    case 'schedule_sessions': return `${row.session_date} · ${row.name}`;
    case 'scoring_rules': return `${sportName(row.sport_id)} · ${row.stage}`;
    case 'point_adjustments': return `${teamName(row.team_id)} · ${row.points} · ${row.reason}`;
    default: return row.name;
  }
}

function selectRelated(select, options, value) {
  select.replaceChildren(new Option('None', ''), ...options.map(([key, label]) => new Option(label, key)));
  select.value = value || '';
}

function renderSlots(form, row, base) {
  const fieldsets = [];
  const input = form.elements;
  const prior = lookup.slots.get(row?.id) || [];
  for (const side of [1, 2]) {
    const slot = prior.find(item => item.side === side);
    const group = element('fieldset');
    fieldsets.push(group);
    group.append(element('legend', '', `Side ${side === 1 ? 'A' : 'B'}`));
    const source = addField(group, { ...pick(`source_${side}`, 'Slot source', [
      ['direct', 'Direct participant'], ['winner', 'Winner of previous match'],
      ['loser', 'Loser of previous match'], ['pool', 'Pool qualifier'], ['manual', 'Manually confirmed participant']
    ]), default: 'direct' }, slot?.source);
    const entry = addField(group, pick(`entry_${side}`, 'Participant', [], true));
    const match = addField(group, pick(`dependency_${side}`, 'Previous match', [], true));
    const pool = addField(group, pick(`pool_${side}`, 'Source pool', [], true));
    const rank = addField(group, number(`rank_${side}`, 'Qualification rank', 1, { optional: true }), slot?.pool_rank);

    function update(previous = false) {
      const forSport = item => item.sport_id === input.sport_id.value;
      selectRelated(entry, records('entries', item => `${teamName(item.team_id)} · ${lookup.entryName(item.id)}`).filter(([id]) =>
        forSport(lookup.entries.get(id)) && (!input.pool_id.value || data.pool_entries.some(pe => pe.pool_id === input.pool_id.value && pe.entry_id === id))),
      previous ? slot?.entry_id : entry.value);
      selectRelated(match, records('matches', item => item.code).filter(([id]) => id !== row?.id && forSport(lookup.matches.get(id))),
        previous ? slot?.source_match_id : match.value);
      selectRelated(pool, records('pools').filter(([id]) => forSport(lookup.pools.get(id))), previous ? slot?.source_pool_id : pool.value);
      for (const [control, shown, required] of [
        [entry, ['direct', 'manual'].includes(source.value), false],
        [match, ['winner', 'loser'].includes(source.value), true],
        [pool, source.value === 'pool', true], [rank, source.value === 'pool', true]
      ]) {
        control.closest('label').hidden = !shown;
        control.disabled = !shown;
        control.required = shown && required;
      }
    }

    source.addEventListener('change', () => update());
    for (const control of [input.sport_id, input.pool_id, input.stage]) control.addEventListener('change', () => update());
    update(true);
  }
  base.append(...fieldsets);
}

function renderEntryMembers(form, row, base) {
  const group = element('fieldset');
  group.append(element('legend', '', 'Entry players'));
  base.append(group);
  const prior = lookup.members.get(row?.id) || [];
  let initialized = false;
  function render() {
    while (group.children.length > 1) group.lastElementChild.remove();
    const code = lookup.sports.get(form.elements.sport_id.value)?.code;
    const assigned = data.team_members.filter(member => member.team_id === form.elements.team_id.value)
      .sort((a, b) => lookup.players.get(a.player_id).name.localeCompare(lookup.players.get(b.player_id).name));
    if (code === 'cricket') {
      for (const member of assigned) addField(group, field(`member_${member.player_id}`, lookup.players.get(member.player_id).name, 'checkbox'),
        prior.some(old => old.player_id === member.player_id));
    } else if (code) {
      const playerOptions = assigned.map(member => [member.player_id, lookup.players.get(member.player_id).name]);
      for (let i = 0; i < (code === 'chess' ? 1 : 2); i += 1) {
        addField(group, pick(`member_${i}`, `Player ${i + 1}`, playerOptions), initialized ? null : prior[i]?.player_id);
        addField(group, pick(`tier_${i}`, `Player ${i + 1} tier`, choices(['A', 'I', 'B']), true), initialized ? null : prior[i]?.tier);
      }
    }
    if (!assigned.length) group.append(element('p', '', 'Assign players to the team to build its entry.'));
    initialized = true;
  }
  form.elements.sport_id.addEventListener('change', render);
  form.elements.team_id.addEventListener('change', render);
  render();
}

function renderRuleOptions(form, row, base) {
  const group = element('fieldset');
  group.append(element('legend', '', 'Score validation rules'));
  base.append(group);
  function render() {
    while (group.children.length > 1) group.lastElementChild.remove();
    const options = row?.options || {};
    const code = lookup.sports.get(form.elements.sport_id.value)?.code;
    if (code === 'carrom' || code === 'cricket') {
      addField(group, pick('allow_draw', 'Allow draws', [['true', 'Yes'], ['false', 'No']], true),
        options.allow_draw === undefined ? null : String(options.allow_draw));
    }
    if (code === 'cricket') {
      addField(group, number('max_overs', 'Maximum overs', 1, { optional: true }), options.max_overs);
      addField(group, number('max_wickets', 'Maximum wickets', 1, { optional: true }), options.max_wickets);
    }
    if (code === 'tt') {
      addField(group, number('best_of', 'Best of (final always best of three)', 1, { optional: true }), options.best_of);
      addField(group, number('win_by', 'Required winning margin', 1, { optional: true }), options.win_by);
      addField(group, pick('cap_mode', 'Point cap', [['none', 'No cap'], ['capped', 'Set a cap']], true),
        Object.hasOwn(options, 'point_cap') ? options.point_cap === null ? 'none' : 'capped' : '');
      addField(group, number('point_cap', 'Maximum points per game', 21, { optional: true }), options.point_cap);
    }
    if (code === 'chess') group.append(element('p', '', 'Pool points are fixed at 1 / 0.5 / 0.'));
  }
  form.elements.sport_id.addEventListener('change', render);
  render();
}

function readEntityForm(entity, form, row) {
  const inputs = valuesOf(form);
  const values = Object.fromEntries(entityFields(entity, row).filter(spec => spec.key !== 'audit_reason').map(spec => [spec.key, inputs[spec.key]]));
  if (entity === 'sports') values.rules ||= '';
  if (entity === 'pools') values.tiebreakers = (values.tiebreakers || '').split(',').map(value => value.trim()).filter(Boolean);
  if (entity === 'matches') values.slots = [1, 2].map(side => ({
    side, source: inputs[`source_${side}`], entry_id: inputs[`entry_${side}`] || null,
    source_match_id: inputs[`dependency_${side}`] || null, source_pool_id: inputs[`pool_${side}`] || null,
    pool_rank: inputs[`rank_${side}`] || null
  }));
  if (entity === 'entries') {
    const code = lookup.sports.get(values.sport_id)?.code;
    const previous = lookup.members.get(row?.id) || [];
    const members = code === 'cricket' ? Object.keys(inputs).filter(key => key.startsWith('member_') && inputs[key])
      .map(key => ({ player_id: key.slice(7), tier: null }))
      : Array.from({ length: code === 'chess' ? 1 : 2 }, (_, i) => ({ player_id: inputs[`member_${i}`], tier: inputs[`tier_${i}`] }));
    const unchanged = members.length === previous.length && (code === 'cricket'
      ? members.every(member => previous.some(prior => prior.player_id === member.player_id))
      : members.every((member, i) => member.player_id === previous[i].player_id && member.tier === previous[i].tier));
    if (!row || !unchanged || row.team_id !== values.team_id) values.members = members;
  }
  if (entity === 'scoring_rules') {
    values.options = Object.fromEntries(['max_overs', 'max_wickets', 'best_of', 'win_by'].filter(key => inputs[key] != null)
      .map(key => [key, inputs[key]]));
    if (inputs.allow_draw) values.options.allow_draw = inputs.allow_draw === 'true';
    if (inputs.cap_mode === 'none') values.options.point_cap = null;
    if (inputs.cap_mode === 'capped') {
      if (inputs.point_cap === null) throw new Error('Enter the maximum points per game.');
      values.options.point_cap = inputs.point_cap;
    }
  }
  return { values, why: inputs.audit_reason };
}

function manage(entity, row) {
  const form = element('form', 'admin-form');
  const grid = element('div', 'admin-fields');
  const extra = element('details', 'form-options');
  const extraFields = element('div', 'admin-fields');
  const moreFields = ['starts_at', 'session_id', 'stage_label', 'fixture_note', 'audit_reason'];
  form.append(grid);
  for (const spec of entityFields(entity, row)) {
    let value = row?.[spec.key];
    if (spec.key === 'tiebreakers') value = value?.join(', ');
    if (spec.key === 'status' && !row) value = 'scheduled';
    if (spec.type === 'time' && value) value = value.slice(0, 5);
    const destination = entity === 'matches' && moreFields.includes(spec.key) ? extraFields : grid;
    addField(destination, spec, value);
  }
  if (entity === 'matches') {
    extra.append(element('summary', '', 'Timing, display and audit notes'), extraFields);
    form.append(extra);
  }
  if (entity === 'entries') renderEntryMembers(form, row, grid);
  if (entity === 'matches') {
    const pairing = element('section', 'fixture-pairing');
    const participants = element('div', 'admin-fields');
    pairing.append(element('h3', '', 'Participants'), participants);
    form.append(pairing);
    renderSlots(form, row, participants);
  }
  if (entity === 'scoring_rules') renderRuleOptions(form, row, grid);
  if (entity === 'matches' && ['completed', 'in_progress'].includes(row?.status)) {
    for (const input of form.elements) input.disabled = true;
    editor.append(element('p', '', 'Use Results to record or correct a score, or reopen this match before editing it.'));
    return form;
  }
  const controls = element('div', 'tournament-controls');
  controls.classList.add('form-actions');
  controls.append(button(entity === 'matches' ? 'Save fixture' : 'Save changes', null, 'submit'));
  if (row && entity !== 'seasons') {
    const remove = button('Delete', () => {
      if (!window.confirm(`Delete ${titleFor(entity, row)}?`)) return;
      run(async () => {
        const why = form.elements.audit_reason?.value || null;
        await mutation('mpl_save', { p_entity: entity, p_id: row.id, p_values: {}, p_reason: entity === 'point_adjustments' ? form.elements.reason.value : why, p_delete: true });
        selectedId = null;
        adding = false;
        await load();
      }, 'Record deleted.');
    });
    remove.className = 'text-button destructive-button';
    controls.append(remove);
  }
  form.append(controls);
  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const { values, why } = readEntityForm(entity, form, row);
      adding = false;
      selectedId = await mutation('mpl_save', { p_entity: entity, p_id: row?.id || null, p_values: values, p_reason: why });
      await load();
    }, 'Saved.');
  });
  return form;
}

function tableTennisScores(form, row, existing) {
  const rules = data.scoring_rules.filter(rule => rule.sport_id === row.sport_id);
  const base = rules.find(rule => rule.stage === 'all')?.options;
  const stage = rules.find(rule => rule.stage === row.stage)?.options;
  const bestOf = row.stage === 'final' ? 3 : stage?.best_of ?? base?.best_of ?? 1;
  const winsNeeded = (bestOf + 1) / 2;
  const scores = element('section', 'tt-scorecard');
  if (bestOf > 1) scores.append(element('p', 'help-text', `Best of ${bestOf}. Enter one game at a time.`));
  const games = Array.from({ length: bestOf }, (_, i) => {
    const group = element('fieldset', 'tt-game');
    group.append(element('legend', '', bestOf === 1 ? 'Final score' : `Game ${i + 1}`));
    const saved = existing?.details.games?.[i];
    const left = addField(group, number('a', 'Side A points', 0), saved?.a);
    const right = addField(group, number('b', 'Side B points', 0), saved?.b);
    scores.append(group);
    return { group, left, right };
  });

  function updateGames() {
    let leftWins = 0;
    let rightWins = 0;
    let previousComplete = true;
    for (const { group, left, right } of games) {
      const show = previousComplete && Math.max(leftWins, rightWins) < winsNeeded;
      group.hidden = !show;
      group.disabled = !show;
      previousComplete = show && left.value !== '' && right.value !== '' && left.valueAsNumber !== right.valueAsNumber;
      if (previousComplete) {
        if (left.valueAsNumber > right.valueAsNumber) leftWins += 1;
        else rightWins += 1;
      }
    }
  }
  scores.addEventListener('input', updateGames);
  updateGames();
  form.append(scores);

  return () => games.filter(game => !game.group.hidden).map(({ left, right }) => ({
    a: left.valueAsNumber,
    b: right.valueAsNumber
  }));
}

function renderResult(row) {
  if (!row) return element('p', '', 'Select a scheduled, started or completed match.');
  const existing = data.match_results.find(result => result.match_id === row.id);
  const code = lookup.sports.get(row.sport_id).code;
  const names = (lookup.slots.get(row.id) || []).map(lookup.slotName);
  const form = element('form', 'admin-form score-form');
  const grid = element('div', 'admin-fields');
  const participants = element('div', 'result-participants');
  for (const [i, name] of names.entries()) {
    const side = element('p', 'participant', i === 0 ? 'Side A' : 'Side B');
    side.append(element('strong', '', name || 'To be decided'));
    participants.append(side);
  }
  form.append(participants);
  if (existing) {
    const outcome = existing.winner_side ? `${names[existing.winner_side - 1]} won` : 'Draw';
    form.append(element('p', 'result-preview',
      `${outcome} · ${scoreLabel(code, existing, 'a')} / ${scoreLabel(code, existing, 'b')}`));
  }

  let collectGames;
  if (code === 'tt') {
    collectGames = tableTennisScores(form, row, existing);
  } else {
    form.append(grid);
  }
  if (code === 'chess') {
    addField(grid, pick('outcome', 'Outcome', [['side_a', 'Side A wins'], ['side_b', 'Side B wins'],
      ...(['pool', 'league'].includes(row.stage) ? [['draw', 'Draw']] : [])]), existing?.details.outcome);
  }
  if (code === 'carrom') {
    const remaining = existing?.details.coin_basis === 'remaining' ? existing.details : null;
    const guidance = existing && !remaining
      ? 'This result used the previous scoring format. Enter the remaining coins to save a correction.'
      : 'Enter coins remaining on each side, excluding the Queen. Fewer coins wins.';
    form.insertBefore(element('p', 'help-text', guidance), grid);
    const coinInputs = ['a', 'b'].map(side => addField(grid,
      number(side, `Side ${side.toUpperCase()} coins remaining`, 0, { max: 9 }), remaining?.[side]));
    const tieBreaker = addField(grid, pick('tie_break_winner', 'Coin tie-break winner',
      [['a', 'Side A'], ['b', 'Side B']], true), remaining?.tie_break_winner);
    function showTieBreaker() {
      const equal = coinInputs.every(input => input.value !== '') && coinInputs[0].valueAsNumber === coinInputs[1].valueAsNumber;
      tieBreaker.closest('label').hidden = !equal;
      tieBreaker.disabled = !equal;
      if (!equal) tieBreaker.value = '';
    }
    coinInputs.forEach(input => input.addEventListener('input', showTieBreaker));
    showTieBreaker();
  }
  if (code === 'cricket') {
    for (const side of ['a', 'b']) {
      const group = element('fieldset');
      group.append(element('legend', '', `Side ${side.toUpperCase()}`));
      for (const item of ['runs', 'wickets', 'overs', 'balls']) {
        addField(group, number(`${side}_${item}`, item === 'balls' ? 'Balls in incomplete over' : item, 0, item === 'balls' ? { max: 5 } : {}),
          existing?.details[side]?.[item]);
      }
      grid.append(group);
    }
    const cricketOverride = element('details', 'form-options');
    cricketOverride.append(element('summary', '', 'Official outcome'));
    addField(cricketOverride, pick('outcome', 'Outcome', [['side_a', 'Side A wins'], ['side_b', 'Side B wins'], ['draw', 'Draw']], true),
      existing?.details.outcome);
    cricketOverride.open = existing?.details.method === 'official';
    form.append(cricketOverride);
  }

  function details() {
    if (code === 'tt') return { games: collectGames() };
    const input = valuesOf(form);
    if (code === 'chess') return { outcome: input.outcome };
    if (code === 'carrom') return { a: input.a, b: input.b, ...(input.tie_break_winner ? { tie_break_winner: input.tie_break_winner } : {}) };
    const scores = Object.fromEntries(['a', 'b'].map(side => [side, Object.fromEntries(['runs', 'wickets', 'overs', 'balls']
      .map(key => [key, input[`${side}_${key}`]]))]));
    if (input.outcome) {
      Object.assign(scores, { method: 'official', outcome: input.outcome });
      if (existing?.details.note) scores.note = existing.details.note;
    }
    return scores;
  }

  const controls = element('div', 'tournament-controls form-actions');
  const confirm = button(existing ? 'Save correction' : 'Publish result', null, 'submit');
  controls.append(confirm);
  if (['in_progress', 'completed'].includes(row.status)) {
    const reopen = button('Reopen match', () => {
      if (!window.confirm(`Reopen ${row.code} and withdraw its result, if present?`)) return;
      run(async () => {
        await mutation('mpl_reopen_match', { p_match: row.id, p_reason: null });
        await load();
      }, row.status === 'completed' ? 'Match reopened and its result withdrawn.' : 'Match reopened.');
    });
    reopen.className = 'text-button';
    controls.append(reopen);
  }
  form.append(controls);
  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const score = details();
      confirm.disabled = true;
      try {
        await mutation('mpl_confirm_result', { p_match: row.id, p_details: score });
        await load();
      } finally {
        confirm.disabled = false;
      }
    }, data.season.published ? 'Result published.' : 'Result saved to the draft season.');
  });
  return form;
}

function renderOverview() {
  const open = data.matches.filter(row => row.status === 'scheduled').toSorted(fixtureOrder);
  const hero = element('section', 'overview-hero');
  const title = heading(`${data.season.name} overview`);
  hero.append(title, element('p', 'overview-date',
    `${dayName(data.season.starts_on)} – ${dayName(data.season.ends_on)} ${data.season.ends_on.slice(0, 4)}`));
  const actions = element('div', 'quick-actions');
  const addFixture = button('Add fixture', () => setArea('matches', { create: true }));
  addFixture.classList.add('primary-button');
  actions.append(addFixture, button('Enter a result', () => setArea('results')), button('Manage players', () => setArea('players')));
  hero.append(actions);
  editor.append(hero);

  const cards = element('dl', 'admin-stats');
  for (const [label, count, colour] of [
    ['Scheduled', open.length, 'var(--blue)'],
    ['In progress', data.matches.filter(row => row.status === 'in_progress').length, 'var(--red)'],
    ['Results recorded', data.match_results.length, 'var(--green)'],
    ['Teams', data.teams.length, 'var(--yellow)']
  ]) {
    const card = element('div', 'stat-card');
    card.style.setProperty('--stat-colour', colour);
    card.append(element('dt', '', label), element('dd', '', count));
    cards.append(card);
  }
  editor.append(cards);

  const summary = element('div', 'overview-columns');
  const next = element('section', 'overview-panel');
  next.append(element('h3', '', 'Next fixtures'));
  const upcoming = open.find(row => row.match_date)?.match_date;
  if (upcoming) {
    next.append(element('p', 'overview-date', dayName(upcoming)));
    const list = element('ul', 'record-list next-list');
    const dayRows = open.filter(row => row.match_date === upcoming);
    for (const row of dayRows.slice(0, 3)) {
      const item = element('li');
      const record = button('', () => setArea('matches', { id: row.id }));
      record.className = 'record-link';
      record.append(element('strong', '', row.code), element('span', 'next-sport', sportName(row.sport_id)),
        element('span', 'record-session', row.session_label || row.starts_at?.slice(0, 5) || 'Time TBD'));
      item.append(record);
      list.append(item);
    }
    next.append(list);
    const more = button(`View all ${dayRows.length} fixtures for this date`, () => {
      sectionFilters.set('matches', { date_filter: upcoming });
      setArea('matches');
    });
    more.className = 'text-button';
    next.append(more);
  } else {
    next.append(element('p', 'help-text', 'No upcoming fixtures have a date yet.'));
  }

  const leaders = element('section', 'overview-panel overview-standings');
  leaders.append(element('h3', '', 'Team standings'));
  const leaderboard = data.mpl_leaderboard.toSorted((a, b) => b.total - a.total);
  if (!leaderboard.length) leaders.append(element('p', 'help-text', 'Add teams to see their standings here.'));
  for (const row of leaderboard) {
    const team = lookup.teams.get(row.team_id);
    const line = element('p', 'leader-row');
    const colour = element('span', 'team-colour');
    colour.style.setProperty('--team-colour', team.color);
    colour.setAttribute('aria-hidden', 'true');
    line.append(colour, element('strong', '', team.name),
      element('span', 'team-total', row.rank === null ? 'Awaiting results' : `#${row.rank} · ${row.total} pts`));
    leaders.append(line);
  }
  summary.append(next, leaders);
  editor.append(summary);
}

function renderAudit() {
  const audit = element('div');
  const pageSize = 25;
  let cursor = 0;
  const season = data.season.id;
  async function append() {
    const logs = await read(client.from('audit_logs').select('*').eq('season_id', season)
      .order('created_at', { ascending: false }).order('id').range(cursor, cursor + pageSize - 1));
    if (!audit.isConnected) return;
    cursor += logs.length;
    if (!logs.length && cursor === 0) audit.append(element('p', '', 'No changes have been recorded.'));
    for (const log of logs) {
      const item = element('details');
      item.append(element('summary', '', `${new Date(log.created_at).toLocaleString()} · ${log.action}${log.reason ? ` · ${log.reason}` : ''}`),
        element('pre', '', JSON.stringify({ actor: log.actor_id, record: log.entity_id, before: log.previous, after: log.current }, null, 2)));
      audit.append(item);
    }
    if (logs.length === pageSize) audit.append(button('More activity', event => run(async () => {
      await append();
      event.target.remove();
    })));
  }
  editor.append(audit);
  append().catch(error => { if (audit.isConnected) status.textContent = error.message; });
}

function renderRecords(rows, matches) {
  const saved = sectionFilters.get(current) || {};
  const filters = element('div', 'record-filters');
  const search = addField(filters, field('search', matches ? 'Match code or participant' : 'Search records', 'search', { optional: true }), saved.search);
  const inputs = [search];
  const filter = (key, title, options, empty) => {
    const input = addField(filters, pick(key, title, options, true), saved[key]);
    input.options[0].text = empty;
    inputs.push(input);
    return input;
  };

  let dateFilter;
  let sportFilter;
  let statusFilter;
  if (matches) {
    const dates = [...new Set(rows.map(row => row.match_date).filter(Boolean))].sort();
    dateFilter = filter('date_filter', 'Date', dates.map(day => [day, dayName(day)]), 'All dates');
    sportFilter = filter('sport_filter', 'Sport', records('sports'), 'All sports');
    statusFilter = filter('status_filter', 'Status', Object.entries(statusLabel).filter(([key]) =>
      current !== 'results' || ['scheduled', 'in_progress', 'completed'].includes(key)), 'All statuses');
  }

  const tools = element('div', 'record-tools');
  const count = element('p', 'list-count');
  count.setAttribute('role', 'status');
  const clear = button('Clear filters', () => {
    for (const input of inputs) input.value = '';
    displayRows();
    search.focus();
  });
  clear.className = 'text-button';
  tools.append(count, clear);
  const groups = element('div', 'record-groups');
  editor.append(filters, tools, groups);

  function displayRows() {
    const query = search.value.trim().toLowerCase();
    sectionFilters.set(current, Object.fromEntries(inputs.map(input => [input.name, input.value])));
    clear.hidden = inputs.every(input => !input.value);
    const visible = rows.filter(row => {
      const names = matches ? (lookup.slots.get(row.id) || []).map(lookup.slotName) : [];
      const caption = [titleFor(current, row), row.session_label, row.stage_label, ...names].join(' ').toLowerCase();
      return caption.includes(query)
        && (!dateFilter?.value || row.match_date === dateFilter.value)
        && (!sportFilter?.value || row.sport_id === sportFilter.value)
        && (!statusFilter?.value || row.status === statusFilter.value);
    });
    count.textContent = `${visible.length} ${matches ? 'match' : 'record'}${visible.length === 1 ? '' : matches ? 'es' : 's'}`;
    groups.replaceChildren();
    if (!visible.length) {
      const message = rows.length ? 'No records match these filters.'
        : current === 'results' ? 'Add a fixture before entering a result.' : 'No records yet.';
      groups.append(element('p', 'empty-list', message));
      return;
    }

    const dates = new Map();
    for (const row of visible) {
      const day = matches ? row.match_date : null;
      if (!dates.has(day)) dates.set(day, []);
      dates.get(day).push(row);
    }
    for (const [date, group] of dates) {
      const list = element('ul', 'record-list');
      if (matches) groups.append(element('h3', 'fixture-date', dayName(date)));
      for (const row of group) {
        const item = element('li');
        const link = button('', () => setArea(current, { id: row.id }));
        link.className = 'record-link';
        const title = element('span', 'record-title', matches ? row.code : titleFor(current, row));
        if (matches) {
          const sport = lookup.sports.get(row.sport_id);
          const meta = [sport?.name, row.session_label || row.starts_at?.slice(0, 5), row.stage_label || row.stage].filter(Boolean);
          title.append(element('small', 'record-meta', meta.join(' · ')));
          const sides = (lookup.slots.get(row.id) || []).map(lookup.slotName);
          title.append(element('span', 'record-participants', row.fixture_note || sides.join(' vs ')));
          link.dataset.sport = sport?.code || '';
          const state = element('span', 'record-status', statusLabel[row.status]);
          state.dataset.status = row.status;
          link.append(title, state);
        } else {
          link.append(title, element('span', 'record-status', 'Edit'));
        }
        const arrow = element('span', 'record-arrow', '→');
        arrow.setAttribute('aria-hidden', 'true');
        link.append(arrow);
        item.append(link);
        list.append(item);
      }
      groups.append(list);
    }
  }
  search.addEventListener('input', displayRows);
  for (const input of inputs.slice(1)) input.addEventListener('change', displayRows);
  displayRows();
}

function renderEditor() {
  editor.replaceChildren();
  const navigation = get('admin-nav');
  navigation.hidden = !data;
  for (const item of navigation.querySelectorAll('[data-entity]')) {
    if (item.dataset.entity === current) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  if (!data) {
    editor.append(heading('No season available'), element('p', '', 'Contact the tournament organizer to load a season.'));
    return;
  }
  if (current === 'overview') {
    renderOverview();
    return;
  }
  if (current === 'audit' || current === 'seasons') {
    editor.append(heading(actions[current]));
    if (current === 'audit') renderAudit();
    else editor.append(manage(current, data.season));
    return;
  }
  const matches = current === 'matches' || current === 'results';
  const rows = (current === 'results'
    ? data.matches.filter(row => ['scheduled', 'in_progress', 'completed'].includes(row.status))
    : data[current]).toSorted(matches ? fixtureOrder : (a, b) => titleFor(current, a).localeCompare(titleFor(current, b)));
  const row = rows.find(row => row.id === selectedId);
  if (row || adding) {
    const back = button(`← Back to ${actions[current].toLowerCase()}`, () => setArea(current));
    back.className = 'text-button back-to-list';
    editor.append(back, heading(row ? titleFor(current, row) : `New ${recordNames[current]}`));
    if (row && current === 'matches' && ['scheduled', 'in_progress', 'completed'].includes(row.status)) {
      const score = button(row.status === 'completed' ? 'View result' : 'Enter result', () => setArea('results', { id: row.id }));
      score.className = 'text-button';
      editor.append(score);
    }
    editor.append(current === 'results' ? renderResult(row) : manage(current, row));
    return;
  }
  const top = element('div', 'section-heading');
  top.append(heading(actions[current]));
  if (current !== 'results') {
    const add = button(`Add ${recordNames[current]}`, () => setArea(current, { create: true }));
    add.classList.add('primary-button');
    top.append(add);
  }
  editor.append(top);
  if (sectionHelp[current]) editor.append(element('p', 'section-help', sectionHelp[current]));
  renderRecords(rows, matches);
}

async function load() {
  const seasons = await read(client.from('seasons').select('id,name,published').order('starts_on', { ascending: false }));
  const old = seasonSelect.value;
  seasonSelect.replaceChildren(...seasons.map(row => new Option(`${row.name}${row.published ? '' : ' · draft'}`, row.id)));
  if (seasons.some(row => row.id === old)) seasonSelect.value = old;
  const id = seasonSelect.value;
  const single = get('season-name');
  const chooseSeason = seasons.length > 1;
  seasonSelect.hidden = !chooseSeason;
  get('season-label').hidden = !chooseSeason;
  single.hidden = chooseSeason || !seasons.length;
  single.replaceChildren();
  data = id ? await read(client.rpc('mpl_snapshot', { p_season: id })) : null;
  lookup = data ? describe(data) : null;
  if (data) {
    const badge = element('span', 'season-status', data.season.published ? 'Published' : 'Draft');
    badge.dataset.state = data.season.published ? 'published' : 'draft';
    single.append(element('strong', '', data.season.name), badge);
  }
  renderEditor();
}

function mutation(name, args) {
  return read(client.rpc(name, { p_season: data.season.id, p_revision: data.season.revision, ...args }));
}

async function run(fn, success = '') {
  if (busy) return;
  busy = true;
  showStatus('Working…');
  try {
    await fn();
    if (success) showStatus(success, 'success');
    else if (status.textContent === 'Working…') showStatus('');
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    busy = false;
  }
}

async function initialize() {
  client = await connect({ admin: true });
  if (!(await read(client.auth.getSession())).session) {
    location.replace('./');
    return;
  }
  if (!await read(client.rpc('mpl_is_admin'))) {
    await client.auth.signOut({ scope: 'local' });
    location.replace('./');
    return;
  }
  client.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') location.replace('./');
  });
  get('logout').hidden = false;
  get('logout').addEventListener('click', () => run(async () => {
    await read(client.auth.signOut({ scope: 'local' }));
    location.replace('./');
  }));
  const nav = get('admin-nav');
  const more = element('details', 'more-actions');
  const moreItems = element('div', 'more-items');
  more.append(element('summary', '', 'More tools'), moreItems);
  for (const [name, label] of Object.entries(actions)) {
    const navButton = button(label, () => {
      if (busy) return;
      showStatus('');
      more.open = false;
      setArea(name);
    });
    navButton.dataset.entity = name;
    (primarySections.includes(name) ? nav : moreItems).append(navButton);
  }
  nav.append(more);
  document.addEventListener('click', event => {
    if (more.open && !more.contains(event.target)) more.open = false;
  });
  seasonSelect.addEventListener('change', () => run(async () => {
    selectedId = null;
    adding = false;
    sectionFilters.clear();
    await load();
  }));
  get('admin-refresh').addEventListener('click', () => run(load, 'Tournament refreshed.'));
  get('dashboard').hidden = false;
  await run(load);
}

initialize().catch(error => { showStatus(error.message, 'error'); });
