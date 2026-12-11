import { connect, read } from '../js/supabase-client.js';
import { describe, element, scoreLabel, statusLabel } from '../js/tournament.js';

const get = id => document.getElementById(id);
const status = get('dashboard-status');
const editor = get('admin-editor');
const seasonSelect = get('admin-season');
const stages = ['pool', 'league', 'winners', 'losers', 'quarter-final', 'semi-final', 'third-place', 'final'];
const sportCodes = { carrom: 'Carrom', tt: 'Table tennis', chess: 'Chess', cricket: 'Cricket' };
const actions = {
  matches: 'Fixtures', results: 'Results', entries: 'Sport entries', teams: 'Teams', players: 'Players',
  team_members: 'Team assignments', pools: 'Pools', pool_entries: 'Pool assignments', schedule_sessions: 'Sessions',
  scoring_rules: 'Scoring rules', point_adjustments: 'Points adjustments', sports: 'Sports', seasons: 'Season settings', audit: 'Audit history'
};

let client;
let data;
let lookup;
let current = 'matches';
let selectedId;
let busy = false;

const field = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
const number = (key, label, min, extra = {}) => field(key, label, 'number', { min, ...extra });
const pick = (key, label, options, optional = false) => field(key, label, 'select', { options, optional });
const choices = values => values.map(value => [value, value]);
const records = (table, name = row => row.name) => (data?.[table] || []).map(row => [row.id, name(row)]);
const sportName = id => lookup.sports.get(id)?.name;
const teamName = id => lookup.teams.get(id)?.name;
const reason = (label = 'Reason') => field('audit_reason', label, 'textarea', { optional: true });

function button(label, click, type = 'button') {
  const node = element('button', '', label);
  node.type = type;
  if (click) node.addEventListener('click', click);
  return node;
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
      pick('session_id', 'Session', records('schedule_sessions', item => `${item.session_date} · ${item.name}`), true),
      pick('status', 'Status', Object.entries(statusLabel).filter(([key]) => key !== 'completed')),
      reason('Reason for any manual slot assignment')];
    case 'scoring_rules': return [sport, pick('stage', 'Stage', choices(['all', ...stages])),
      ...['pool', 'team'].flatMap(group => ['win', 'draw', 'loss'].map(outcome =>
        number(`${group}_${outcome}`, group === 'team' && outcome === 'draw'
          ? 'Overall draw points (0.5 for Chess league, 0 otherwise)'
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
  form.append(grid);
  for (const spec of entityFields(entity, row)) {
    let value = row?.[spec.key];
    if (spec.key === 'tiebreakers') value = value?.join(', ');
    if (spec.key === 'status' && !row) value = 'scheduled';
    if (spec.type === 'time' && value) value = value.slice(0, 5);
    addField(grid, spec, value);
  }
  if (entity === 'entries') renderEntryMembers(form, row, grid);
  if (entity === 'matches') renderSlots(form, row, grid);
  if (entity === 'scoring_rules') renderRuleOptions(form, row, grid);
  if (entity === 'matches' && ['completed', 'in_progress'].includes(row?.status)) {
    for (const input of form.elements) input.disabled = true;
    editor.append(element('p', '', 'Use Results to record or correct a score, or reopen this match before editing it.'));
    return form;
  }
  const controls = element('div', 'tournament-controls');
  controls.append(button('Save', null, 'submit'));
  if (row && entity !== 'seasons') {
    controls.append(button('Delete', () => {
      if (!window.confirm(`Delete ${titleFor(entity, row)}?`)) return;
      run(async () => {
        const why = form.elements.audit_reason?.value || null;
        await mutation('mpl_save', { p_entity: entity, p_id: row.id, p_values: {}, p_reason: entity === 'point_adjustments' ? form.elements.reason.value : why, p_delete: true });
        selectedId = null;
        await load();
      }, 'Record deleted.');
    }));
  }
  form.append(controls);
  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const { values, why } = readEntityForm(entity, form, row);
      selectedId = await mutation('mpl_save', { p_entity: entity, p_id: row?.id || null, p_values: values, p_reason: why });
      await load();
    }, 'Saved.');
  });
  return form;
}

function renderResult(row) {
  if (!row) return element('p', '', 'Select a scheduled, started or completed match.');
  const existing = data.match_results.find(result => result.match_id === row.id);
  const code = lookup.sports.get(row.sport_id).code;
  const names = (lookup.slots.get(row.id) || []).map(lookup.slotName);
  const form = element('form', 'admin-form');
  const grid = element('div', 'admin-fields');
  const preview = element('p');
  preview.setAttribute('aria-live', 'polite');
  form.append(element('p', '', `A · ${names[0] || 'TBD'} / B · ${names[1] || 'TBD'}`), grid);
  let games;
  if (code === 'chess') {
    addField(grid, pick('outcome', 'Chess outcome', [['side_a', 'Side A wins'], ['side_b', 'Side B wins'],
      ...(['pool', 'league'].includes(row.stage) ? [['draw', 'Draw']] : [])]), existing?.details.outcome);
  }
  if (code === 'carrom') {
    for (const side of ['a', 'b']) addField(grid, number(side, `Side ${side.toUpperCase()} coins`, 0), existing?.details[side]);
    addField(grid, number('minutes', 'Duration in minutes', 1, { max: 15 }), existing?.details.minutes);
  }
  if (code === 'tt') {
    games = element('div', 'admin-fields');
    const addGame = (score = {}) => {
      const group = element('fieldset');
      group.append(element('legend', '', 'Game'));
      addField(group, number('a', 'Side A points', 0), score.a);
      addField(group, number('b', 'Side B points', 0), score.b);
      group.append(button('Remove game', () => {
        if (games.children.length > 1) group.remove();
      }));
      games.append(group);
    };
    grid.append(games, button('Add game', () => addGame()));
    for (const game of existing?.details.games || [{}]) addGame(game);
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
    addField(grid, pick('outcome', 'Official result override', [['side_a', 'Side A wins'], ['side_b', 'Side B wins'], ['draw', 'Draw']], true),
      existing?.details.outcome);
    addField(grid, field('note', 'Official result explanation', 'textarea', { optional: true }), existing?.details.note);
  }
  if (code !== 'tt') addField(grid, pick('advancement', 'Advancement side for a drawn match', [['1', 'Side A'], ['2', 'Side B']], true),
    existing?.winner_side === null ? existing.advancement_side : null);
  addField(grid, reason('Audit reason for a correction or manual advancement'));
  const confirm = button(existing ? 'Publish correction' : 'Confirm and publish', null, 'submit');
  confirm.disabled = true;
  let reviewed = null;

  function payload() {
    const input = valuesOf(form);
    let details;
    if (code === 'chess') details = { outcome: input.outcome };
    if (code === 'carrom') details = { a: input.a, b: input.b, minutes: input.minutes };
    if (code === 'tt') details = { games: [...games.children].map(valuesOf) };
    if (code === 'cricket') {
      details = Object.fromEntries(['a', 'b'].map(side => [side, Object.fromEntries(['runs', 'wickets', 'overs', 'balls']
        .map(key => [key, input[`${side}_${key}`]]))]));
      if (input.outcome) Object.assign(details, { method: 'official', outcome: input.outcome, note: input.note });
    }
    return { p_match: row.id, p_details: details, p_advancement: input.advancement ? Number(input.advancement) : null };
  }

  const controls = element('div', 'tournament-controls');
  controls.append(button('Preview result', () => {
    if (!form.reportValidity()) return;
    run(async () => {
      const candidate = payload();
      const outcome = await read(client.rpc('mpl_preview_result', { p_season: data.season.id, ...candidate }));
      reviewed = JSON.stringify(candidate);
      const winner = outcome.winner_side;
      preview.textContent = `${winner ? `${names[winner - 1]} wins` : 'Draw'} · ${scoreLabel(code, outcome, 'a')} / ${scoreLabel(code, outcome, 'b')}`;
      confirm.disabled = JSON.stringify(payload()) !== reviewed;
    });
  }), confirm);
  if (['in_progress', 'completed'].includes(row.status)) {
    controls.append(button('Reopen match', () => run(async () => {
      const why = form.elements.audit_reason.value.trim();
      if (!why) throw new Error('Enter an audit reason before reopening this match.');
      if (!window.confirm(`Reopen ${row.code} and withdraw its result, if present?`)) return;
      await mutation('mpl_reopen_match', { p_match: row.id, p_reason: why });
      await load();
      status.textContent = 'Match reopened.';
    })));
  }
  form.append(preview, controls);
  form.addEventListener('input', event => {
    if (event.target.name !== 'audit_reason') {
      confirm.disabled = true;
      preview.textContent = '';
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const candidate = payload();
      if (JSON.stringify(candidate) !== reviewed) throw new Error('Preview the current scores before publishing.');
      await mutation('mpl_confirm_result', { ...candidate, p_reason: form.elements.audit_reason.value || null });
      await load();
    }, 'Result published.');
  });
  return form;
}

function renderOverview() {
  const overview = get('admin-overview');
  overview.replaceChildren();
  if (!data) return;
  const cards = element('div', 'admin-stats');
  for (const [label, count] of [
    ['Teams', data.teams.length], ['Players', data.players.length], ['Matches', data.matches.length],
    ['Completed', data.match_results.length], ['Upcoming', data.matches.filter(row => row.status === 'scheduled').length]
  ]) {
    const card = element('p', '', label);
    card.append(element('strong', '', count));
    cards.append(card);
  }
  const leaders = element('details');
  leaders.append(element('summary', '', 'Overall standings and points breakdown'));
  for (const row of data.mpl_leaderboard.toSorted((a, b) => b.total - a.total)) {
    const summary = [teamName(row.team_id), row.rank === null ? 'Awaiting points' : `#${row.rank} · ${row.total} pts`];
    for (const [sport, points] of Object.entries(row.by_sport)) summary.push(`${sportName(sport)} ${points}`);
    if (row.adjustments) summary.push(`Adjustments ${row.adjustments}`);
    leaders.append(element('p', '', summary.join(' · ')));
  }
  overview.append(cards, leaders);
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

function renderEditor() {
  editor.replaceChildren();
  get('admin-nav').hidden = !data;
  if (!data) {
    editor.append(element('p', '', 'Create a season to start adding teams and fixtures.'));
    return;
  }
  for (const link of get('admin-nav').children) link.setAttribute('aria-pressed', String(link.dataset.entity === current));
  editor.append(element('h2', '', actions[current]));
  if (current === 'audit') {
    renderAudit();
    return;
  }
  if (current === 'seasons') {
    editor.append(manage(current, data.season));
    return;
  }
  const rows = (current === 'results'
    ? data.matches.filter(row => ['scheduled', 'in_progress', 'completed'].includes(row.status))
    : data[current]).toSorted((a, b) => titleFor(current, a).localeCompare(titleFor(current, b)));
  const chooser = element('div', 'tournament-controls');
  addField(chooser, pick('record', current === 'results' ? 'Select a match' : 'Edit a record',
    rows.map(row => [row.id, titleFor(current, row)]), true), selectedId)
    .addEventListener('change', event => {
      selectedId = event.target.value || null;
      renderEditor();
    });
  if (current !== 'results') chooser.append(button('Add new', () => {
    selectedId = null;
    renderEditor();
  }));
  editor.append(chooser);
  const row = rows.find(row => row.id === selectedId);
  editor.append(current === 'results' ? renderResult(row) : manage(current, row));
}

async function load() {
  const seasons = await read(client.from('seasons').select('id,name,published').order('starts_on', { ascending: false }));
  const old = seasonSelect.value;
  seasonSelect.replaceChildren(...seasons.map(row => new Option(`${row.name}${row.published ? '' : ' · draft'}`, row.id)));
  if (seasons.some(row => row.id === old)) seasonSelect.value = old;
  const id = seasonSelect.value;
  data = id ? await read(client.rpc('mpl_snapshot', { p_season: id })) : null;
  lookup = data ? describe(data) : null;
  renderOverview();
  renderEditor();
}

function mutation(name, args) {
  return read(client.rpc(name, { p_season: data.season.id, p_revision: data.season.revision, ...args }));
}

async function run(fn, success = '') {
  if (busy) return;
  busy = true;
  status.textContent = '';
  try {
    await fn();
    if (success) status.textContent = success;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = false;
  }
}

function newSeason() {
  editor.replaceChildren(element('h2', '', 'New season'));
  const form = element('form', 'admin-form');
  const fields = element('div', 'admin-fields');
  for (const spec of seasonFields()) addField(fields, spec);
  form.append(fields, button('Create draft season', null, 'submit'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const input = valuesOf(form);
      const id = await read(client.rpc('mpl_create_season', {
        p_slug: input.slug, p_name: input.name, p_start: input.starts_on, p_end: input.ends_on, p_time_zone: input.time_zone
      }));
      seasonSelect.append(new Option(input.name, id));
      seasonSelect.value = id;
      current = 'seasons';
      selectedId = null;
      await load();
    }, 'Draft season created.');
  });
  editor.append(form);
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
  for (const [name, label] of Object.entries(actions)) {
    const navButton = button(label, () => {
      if (busy) return;
      current = name;
      selectedId = null;
      renderEditor();
    });
    navButton.dataset.entity = name;
    get('admin-nav').append(navButton);
  }
  seasonSelect.addEventListener('change', () => run(async () => {
    selectedId = null;
    await load();
  }));
  get('admin-refresh').addEventListener('click', () => run(load, 'Tournament refreshed.'));
  get('new-season').addEventListener('click', () => { if (!busy) newSeason(); });
  get('dashboard').hidden = false;
  await run(load);
}

initialize().catch(error => { status.textContent = error.message; });
