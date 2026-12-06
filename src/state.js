import { SIZE, MAX_ROUNDS, exits, key, scene, units, officers, routes, fieldReports } from './campaign.js';
import { stops, availableStops, travelRounds } from './journey.js';

const copy = value => JSON.parse(JSON.stringify(value));
const clamp = (value, max = 100) => Math.min(max, Math.max(0, value));
const active = new Set(['CAMP', 'COUNCIL', 'ORDER_REVIEW', 'BATTLE', 'RESULT']);
const inside = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < SIZE && y < SIZE;
const POWER_SCALE = 2000;

function scaledPower(unit, morale) {
  // Table 5 coefficients are in tenths and the morale factor is (100 + M) / 200.
  return unit.n * Math.round(unit.k * 10) * (100 + morale);
}

export const actions = {
  BUY: { name: 'Купить припасы', hint: 'У подрядчика есть мешки муки и крупы.' },
  RATION: { name: 'Сократить паёк', hint: 'На первый раунд расход меньше на 1, но не ниже 1.' },
  REST: { name: 'Дать людям отдохнуть', hint: 'Перед выходом отряды согреются у костров.' },
  DECLINE: { name: 'Выступить без подготовки', hint: 'Полк сразу отправится к выходам.' }
};

export class Economy {
  static consume(state) {
    const { resources, ration } = state;
    const cost = resources.N > 0 ? Math.max(1, Math.ceil(resources.N / 40) - ration) : 0;
    const shortage = resources.F < cost;
    resources.F = Math.max(0, resources.F - cost);
    if (shortage) resources.M = clamp(resources.M - 10);
    state.ration = 0;
    return { cost, shortage };
  }
}

export class Battle {
  static strength(unit, morale) {
    return scaledPower(unit, morale) / POWER_SCALE;
  }

  static encounter(unit, morale, q) {
    const difference = q * POWER_SCALE - scaledPower(unit, morale);
    // Calculate 0.1n + 0.15max(0, Q−P) over a common denominator before rounding up.
    const numerator = 2 * POWER_SCALE * unit.n + 3 * Math.max(0, difference);
    return { loss: Math.min(unit.n, Math.ceil(numerator / (20 * POWER_SCALE))), success: difference <= 0 };
  }

  static options(state, id) {
    const unit = state.units.find(item => item.id === id && item.n > 0 && !item.exited);
    if (state.phase !== 'BATTLE' || !unit || unit.ap === 0) return [];
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([dx, dy]) => {
      const x = unit.x + dx;
      const y = unit.y + dy;
      if (!inside(x, y) || state.units.some(other => other.n && !other.exited && other.x === x && other.y === y)) return [];
      const obstacle = state.obstacles[key(x, y)];
      if (!obstacle) return [{ x, y, type: 'MOVE' }];
      return obstacle.q && unit.ap >= 2 ? [{ x, y, type: 'ENCOUNTER' }] : [];
    });
  }
}

export class OrderValidator {
  static effect(state, id) {
    const { F, G, M } = state.resources;
    const gromov = state.officers.find(officer => officer.id === 'gromov' && officer.alive);
    switch (id) {
      case 'BUY': return G >= 20 ? { F: Math.min(6, 99 - F), G: -20, trust: gromov ? Math.min(5, 100 - gromov.trust) : 0 } : null;
      case 'RATION': return { M: -Math.min(5, M), ration: 1 };
      case 'REST': return F >= 2 ? { F: -2, M: Math.min(8, 100 - M) } : null;
      case 'DECLINE': return {};
      default: return null;
    }
  }

  static available(state) {
    return Object.keys(actions).filter(id => OrderValidator.effect(state, id) !== null);
  }
}

function initial(runId) {
  return {
    phase: 'CAMP', previousPhase: null, chapterId: scene.chapterId, seed: scene.seed, runId, revision: 0,
    round: 1, resources: { N: 120, F: 12, G: 100, M: 70 }, xp: 0, ration: 0,
    units: copy(units), officers: copy(officers), obstacles: copy(scene.obstacles),
    journal: [], applied: [], order: null, result: null, route: null, readReports: [],
    mode: null, journey: { at: 'narva', visited: ['narva'], decisions: [], scouted: [], rested: [] }
  };
}

function record(state, actionId, outcome, before = state.resources, actorIds = [], topic = 'tactics') {
  const eventId = state.runId + ':event:' + (state.journal.length + 1);
  const resourceDelta = Object.fromEntries(Object.keys(before).map(id => [id, state.resources[id] - before[id]]));
  state.journal.push({ eventId, chapterId: state.chapterId, turn: state.round, actionId, actorIds, resourceDelta, outcome, topic });
}

function finish(state, success) {
  const before = { ...state.resources };
  state.xp += success ? 20 : 5;
  if (success) {
    state.resources.F = clamp(state.resources.F + 4, 99);
    state.resources.G = clamp(state.resources.G + 30, 999);
  }
  state.result = { success, evidenceId: 'narva-order-1', evidence: scene.evidence };
  state.phase = state.resources.N === 0 ? 'END' : 'RESULT';
  record(state, 'RESULT', success ? 'Задача выполнена. Приказ найден у выхода.' :
    'Задача не выполнена. Выживший связной доставил приказ.', before);
}

const sessions = new WeakMap();

export class GameState {
  constructor() {
    sessions.set(this, { state: { ...initial(0), phase: 'MENU' }, runId: 0, orderId: 0, start: null });
  }

  snapshot() {
    return copy(sessions.get(this).state);
  }

  start() {
    const session = sessions.get(this);
    if (!['MENU', 'END'].includes(session.state.phase)) return false;
    session.state = initial(++session.runId);
    session.start = copy(session.state);
    return true;
  }

  restart() {
    const session = sessions.get(this);
    if (!session.start || session.state.phase === 'MENU') return false;
    session.state = { ...copy(session.start), runId: ++session.runId };
    return true;
  }

  council() {
    return change(this, s => {
      if (s.phase !== 'CAMP') return false;
      s.phase = 'COUNCIL';
      return true;
    });
  }

  review(actionId) {
    return change(this, s => {
      const effect = OrderValidator.effect(s, actionId);
      if (s.phase !== 'COUNCIL' || effect === null) return false;
      s.order = { id: s.runId + ':order:' + ++sessions.get(this).orderId, actionId, effect };
      s.phase = 'ORDER_REVIEW';
      return true;
    });
  }

  cancel() {
    return change(this, s => {
      if (s.phase !== 'ORDER_REVIEW') return false;
      s.order = null;
      s.phase = 'COUNCIL';
      return true;
    });
  }

  confirm(orderId) {
    return change(this, s => {
      if (s.phase !== 'ORDER_REVIEW' || s.order.id !== orderId || s.applied.includes(orderId)) return false;
      const { actionId } = s.order;
      const effect = OrderValidator.effect(s, actionId);
      if (!effect) return false;
      const before = { ...s.resources };
      applyEffect(s, effect);
      s.applied.push(orderId);
      s.phase = 'BATTLE';
      s.order = null;
      record(s, actionId, actions[actionId].name, before, s.officers.filter(p => p.alive).map(p => p.id), 'supply');
      return true;
    });
  }

  act(id, x, y) {
    return change(this, s => {
      if (s.mode === 'journey') return false;
      const option = Battle.options(s, id).find(item => item.x === x && item.y === y);
      if (!option) return false;
      s.mode = 'tactical';
      const unit = s.units.find(item => item.id === id);
      const before = { ...s.resources };
      const actors = s.officers.filter(p => p.unitId === id).map(p => p.id);
      if (option.type === 'MOVE') {
        Object.assign(unit, { x, y, ap: unit.ap - 1, exited: exits.includes(key(x, y)) });
        record(s, 'MOVE', unit.name + (unit.exited ? ' · достиг выхода' : ' · переход'), before, actors);
      } else {
        const obstacle = s.obstacles[key(x, y)];
        const result = Battle.encounter(unit, s.resources.M, obstacle.q);
        unit.ap -= 2;
        applyEncounter(s, unit, result);
        if (result.success) delete s.obstacles[key(x, y)];
        record(s, 'ENCOUNTER', obstacle.name + (result.success ? ' · снято' : ' · осталось') + ' · потери ' + result.loss, before, actors);
      }
      if (s.resources.N === 0) {
        s.result = { success: false, evidence: null };
        s.phase = 'END';
        record(s, 'DEFEAT', 'Полк выбыл полностью.');
      } else if (s.units.filter(item => item.exited).length >= 2) {
        closeRound(s);
        finish(s, true);
      }
      return true;
    });
  }

  endRound(expectedRevision) {
    return change(this, s => {
      if (s.phase !== 'BATTLE' || s.mode === 'journey' || s.revision !== expectedRevision) return false;
      s.mode = 'tactical';
      closeRound(s);
      if (s.round === MAX_ROUNDS) finish(s, false);
      else {
        s.round++;
        for (const unit of s.units) unit.ap = unit.n > 0 && !unit.exited ? 2 : 0;
      }
      return true;
    });
  }

  chooseTactical() {
    return change(this, s => {
      if (s.phase !== 'BATTLE' || s.mode) return false;
      s.mode = 'tactical';
      return true;
    });
  }

  visit(stopId, choiceId, revision) {
    return change(this, s => {
      if (s.phase !== 'BATTLE' || s.mode === 'tactical' || s.revision !== revision ||
          !availableStops(s.journey).includes(stopId)) return false;
      const stop = stops[stopId];
      const choice = stop.choices.find(item => item.id === choiceId);
      if (!choice) return false;
      const effect = choice.order ? OrderValidator.effect(s, choice.order) : null;
      const unit = s.units.find(item => item.id === 'line' && item.n > 0);
      if ((choice.order && !effect) || (choice.encounter && !unit)) return false;
      const rounds = travelRounds(s.journey.at, stopId, choice);
      const before = { ...s.resources };
      s.mode = 'journey';
      if (effect) applyEffect(s, effect);
      if (choice.supply) s.resources.F = clamp(s.resources.F + choice.supply, 99);
      const encounter = choice.encounter ? Battle.encounter(unit, s.resources.M, choice.encounter) : null;
      if (encounter) applyEncounter(s, unit, encounter);
      const arrived = !encounter || encounter.success;
      if (arrived) {
        s.journey.at = stopId;
        s.journey.visited.push(stopId);
      }
      s.journey.decisions.push({ stopId, choiceId });
      record(s, 'JOURNEY', stop.name + ' · ' + choice.title +
        (encounter ? ' · потери ' + encounter.loss + (arrived ? ' · путь открыт' : ' · путь перекрыт') : ''), before,
      s.officers.filter(person => person.alive).map(person => person.id));
      for (let i = 0; i < rounds; i++) {
        closeRound(s);
        if (s.resources.N === 0 || stopId === 'muster' || s.round === MAX_ROUNDS) {
          const survivors = s.units.filter(item => item.n > 0);
          const success = stopId === 'muster' && survivors.length >= 2;
          if (success) for (const item of survivors) item.exited = true;
          finish(s, success);
          break;
        }
        s.round++;
      }
      return true;
    });
  }

  prepareRoute(operation, revision) {
    return change(this, s => {
      if (s.phase !== 'BATTLE' || s.mode === 'tactical' || s.revision !== revision || s.round >= MAX_ROUNDS) return false;
      const { at, scouted, rested } = s.journey;
      const scout = operation === 'scout' && at === 'depot' && !scouted.includes(at);
      const rest = operation === 'rest' && ['narva', 'barn', 'post'].includes(at) && !rested.includes(at);
      const effect = rest ? OrderValidator.effect(s, 'REST') : null;
      if (!scout && !effect) return false;
      s.mode = 'journey';
      const before = { ...s.resources };
      if (scout) scouted.push(at);
      else {
        rested.push(at);
        applyEffect(s, effect);
      }
      record(s, scout ? 'SCOUT' : 'REST', scout ? 'Разведан прямой путь от склада к Яму.' :
        'Привал · ' + stops[at].name, before);
      closeRound(s);
      s.round++;
      return true;
    });
  }

  readReport(reportId, routeId) {
    return change(this, state => {
      const report = fieldReports.find(item => item.id === reportId);
      const route = routes.find(item => item.id === routeId);
      if (state.phase !== 'BATTLE' || state.mode === 'journey' || !report || report.round > state.round ||
          state.readReports.includes(reportId) || (routeId !== null && !route)) return false;
      state.readReports.push(reportId);
      if (route) state.route = route.id;
      record(state, 'FIELD_REPORT', report.title + (route ? ' · отмечен выход «' + route.name + '»' : ' · записано без отметки'));
      return true;
    });
  }

  pause() {
    return change(this, s => {
      if (!active.has(s.phase)) return false;
      s.previousPhase = s.phase;
      s.phase = 'PAUSED';
      return true;
    });
  }

  resume() {
    return change(this, s => {
      if (s.phase !== 'PAUSED') return false;
      s.phase = s.previousPhase;
      s.previousPhase = null;
      return true;
    });
  }

  end() {
    return change(this, s => {
      if (s.phase !== 'RESULT') return false;
      s.phase = 'END';
      return true;
    });
  }
}

function change(game, transition) {
  const draft = game.snapshot();
  if (!transition(draft)) return false;
  draft.revision++;
  sessions.get(game).state = draft;
  return true;
}

function applyEffect(state, effect) {
  for (const id of ['F', 'G', 'M']) state.resources[id] += effect[id] || 0;
  if (effect.ration) state.ration = effect.ration;
  if (effect.trust) state.officers.find(person => person.id === 'gromov').trust += effect.trust;
}

function applyEncounter(state, unit, result) {
  unit.n -= result.loss;
  state.resources.N = state.units.reduce((sum, item) => sum + item.n, 0);
  state.resources.M = clamp(state.resources.M + (result.success ? 3 : -5));
  if (!unit.n) for (const officer of state.officers) {
    if (officer.unitId === unit.id) officer.alive = false;
  }
}

function closeRound(state) {
  const before = { ...state.resources };
  const { cost, shortage } = Economy.consume(state);
  record(state, 'END_ROUND', 'Раунд ' + state.round + ' завершён · расход ' + cost + (shortage ? ' · нехватка припасов' : ''),
    before, state.officers.filter(person => person.alive).map(person => person.id), 'supply');
}
