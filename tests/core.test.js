import test from 'node:test';
import assert from 'node:assert/strict';
import { GameState, OrderValidator, Battle, Economy } from '../src/state.js';
import { scene } from '../src/campaign.js';
import { AIService, WebSimAdapter, councilContext, validateCouncil } from '../src/ai.js';

function council() {
  const game = new GameState();
  assert.ok(game.start());
  assert.ok(game.council());
  return game;
}

function phaseBattle(action = 'DECLINE') {
  const game = council();
  assert.ok(game.review(action));
  assert.ok(game.confirm(game.snapshot().order.id));
  return game;
}

function responses(context) {
  return { replies: context.advisors.map(person => ({ speakerId: person.id,
    text: person.goal, actionId: 'NONE', memoryRefs: [] })) };
}

test('ПИ-01: начальная фаза, три отряда и четыре ресурса', () => {
  const game = new GameState();
  assert.equal(game.snapshot().phase, 'MENU');
  game.start();
  const state = game.snapshot();
  assert.equal(state.phase, 'CAMP');
  assert.deepEqual(state.resources, { N: 120, F: 12, G: 100, M: 70 });
  assert.deepEqual(state.units.map(unit => [unit.n, unit.k, unit.ap]), [[40, 1, 2], [40, .9, 2], [40, .8, 2]]);
});

test('ПИ-02: доступная, дальняя, диагональная, занятая, препятствие и отсутствие очков', () => {
  const game = phaseBattle();
  const before = game.snapshot();
  assert.equal(game.act('line', 3, 3), false);
  assert.equal(game.act('line', 11, 2), false);
  assert.deepEqual(game.snapshot(), before);
  assert.ok(game.act('line', 3, 2));
  const { x, y, ap } = game.snapshot().units[0];
  assert.deepEqual([x, y, ap], [3, 2, 1]);
  assert.equal(game.act('line', 4, 2), false);
  assert.ok(game.act('line', 3, 3));
  assert.equal(game.act('line', 4, 3), false);
  assert.ok(game.act('reserve', 2, 4));
  assert.ok(game.act('reserve', 2, 3));
  const ready = game.snapshot();
  assert.ok(game.endRound(ready.revision));
  assert.equal(game.act('line', 2, 3), false);
});

test('ПИ-03 и ПИ-07: предварительный просмотр, точная покупка, повтор и устаревший ID', () => {
  const game = council();
  assert.ok(game.review('BUY'));
  const before = game.snapshot();
  assert.deepEqual(before.order.effect, { F: 6, G: -20, trust: 5 });
  assert.ok(game.cancel());
  assert.deepEqual(game.snapshot().resources, before.resources);
  assert.ok(game.review('BUY'));
  assert.equal(game.confirm(before.order.id), false);
  const orderId = game.snapshot().order.id;
  assert.ok(game.confirm(orderId));
  const after = game.snapshot();
  assert.deepEqual(after.resources, { N: 120, F: 18, G: 80, M: 70 });
  assert.equal(game.confirm(orderId), false);
  assert.equal(after.officers[0].trust, 90);
  assert.deepEqual(game.snapshot(), after);
});

test('ПИ-04: при G=19 покупка недоступна и эффекты отсутствуют', () => {
  const state = council().snapshot();
  state.resources.G = 19;
  assert.equal(OrderValidator.effect(state, 'BUY'), null);
  assert.ok(!OrderValidator.available(state).includes('BUY'));
  assert.deepEqual(state.resources, { N: 120, F: 12, G: 19, M: 70 });
  state.resources.G = 20;
  assert.equal(OrderValidator.effect(state, 'BUY').G, -20);
});

test('ПИ-05: 2, 1 и 0 советников через тестовый транспорт и резерв', async () => {
  const state = council().snapshot();
  let calls = 0;
  const ai = new AIService({ available: () => true, request: async ctx => { calls++; return JSON.stringify(responses(ctx)); } });
  const live = await ai.council(state, () => true);
  assert.deepEqual(live.replies.map(reply => reply.speakerId), ['gromov', 'volkov']);
  assert.match(live.replies[0].text, /Сохранить людей/);
  assert.match(live.replies[1].text, /Выполнить задачу/);
  assert.equal(ai.fallback(state).replies.length, 2);
  state.officers[0].alive = false;
  assert.deepEqual((await ai.council(state, () => true)).replies.map(reply => reply.speakerId), ['volkov']);
  assert.equal(ai.fallback(state).replies.length, 1);
  state.officers[1].alive = false;
  assert.equal((await ai.council(state, () => true)).mode, 'empty');
  assert.ok(OrderValidator.available(state).includes('DECLINE'));
  assert.equal(calls, 2);
});

test('ПИ-06: битый JSON, тайм-аут и поздний ответ', async () => {
  const game = council();
  const state = game.snapshot();
  const invalid = new AIService({ available: () => true, request: async () => '{"x":' });
  assert.equal((await invalid.council(state, () => true)).mode, 'fallback');
  const timeout = new AIService({ available: () => true, request: () => new Promise(() => {}) }, 12);
  assert.equal((await timeout.council(state, () => true)).reason, 'timeout');
  assert.deepEqual(game.snapshot(), state);
});

test('ПИ-08: адаптер пропускает обращение при отключении сети', async () => {
  let calls = 0;
  const host = { navigator: { onLine: false }, websim: { chat: { completions: { create: () => { calls++; } } } } };
  const game = council();
  const state = game.snapshot();
  const result = await new AIService(new WebSimAdapter(host)).council(state, () => true);
  assert.equal(result.mode, 'fallback');
  assert.equal(calls, 0);
  assert.deepEqual(game.snapshot(), state);
  assert.ok(game.review(result.replies[0].actionId));
  assert.ok(game.confirm(game.snapshot().order.id));
});

test('ПИ-09—ПИ-11: контрольный расчёт силы и двух столкновений', () => {
  const unit = { n: 40, k: 1 };
  assert.equal(Battle.strength(unit, 70), 34);
  assert.deepEqual(Battle.encounter(unit, 70, 30), { loss: 4, success: true });
  assert.deepEqual(Battle.encounter(unit, 70, 50), { loss: 7, success: false });
  assert.deepEqual(Battle.encounter({ n: 24, k: 1 }, 75, 25), { loss: 3, success: false });
  const game = phaseBattle();
  game.act('line', 3, 2);
  const revision = game.snapshot().revision;
  game.endRound(revision);
  assert.ok(game.act('line', 4, 2));
  const state = game.snapshot();
  assert.equal(state.resources.N, 116);
  assert.equal(state.resources.M, 73);
  assert.equal(state.obstacles['4,2'], undefined);
});

test('ПИ-12: пустой склад, сокращённый паёк и нулевая численность', () => {
  const state = phaseBattle().snapshot();
  state.resources.F = 0;
  assert.deepEqual(Economy.consume(state), { cost: 3, shortage: true });
  assert.deepEqual(state.resources, { N: 120, F: 0, G: 100, M: 60 });
  state.ration = 1;
  assert.equal(Economy.consume(state).cost, 2);
  assert.equal(state.ration, 0);
  state.resources.N = 0;
  assert.equal(Economy.consume(state).cost, 0);
});

test('ПИ-13: доверие 98 при покупке ограничено 100', () => {
  const state = council().snapshot();
  state.officers[0].trust = 98;
  assert.equal(state.officers[0].trust + OrderValidator.effect(state, 'BUY').trust, 100);
});

test('ПИ-14: пауза блокирует раунд и поздний ответ, ручное возобновление', async () => {
  const game = council();
  const state = game.snapshot();
  let finish;
  const pending = new AIService({ available: () => true, request: () => new Promise(resolve => { finish = resolve; }) });
  const request = pending.council(state, () => game.snapshot().revision === state.revision);
  await Promise.resolve();
  assert.ok(game.pause());
  assert.equal(game.review('BUY'), false);
  assert.equal(game.endRound(game.snapshot().revision), false);
  finish('{"replies":[]}');
  assert.equal(await request, null);
  assert.deepEqual(game.snapshot().resources, state.resources);
  assert.equal(game.snapshot().round, state.round);
  assert.ok(game.resume());
  assert.equal(game.snapshot().phase, 'COUNCIL');
});

test('Строгий JSON: лишние поля, ID, дубли, ссылки и превышение длины', () => {
  const context = councilContext(council().snapshot(), 'case');
  for (const mutate of [
    r => { r.resources = {}; },
    r => { r.replies[0].trust = 100; },
    r => { r.replies[0].actionId = 'unknown'; },
    r => { r.replies[0].speakerId = 'unknown'; },
    r => { r.replies[1].speakerId = r.replies[0].speakerId; },
    r => { r.replies[0].memoryRefs = ['fake']; },
    r => { r.replies[0].text = 'я'.repeat(501); }
  ]) {
    const data = responses(context);
    mutate(data);
    assert.throws(() => validateCouncil(JSON.stringify(data), context));
  }
});

test('Провал через шесть раундов, истощение, первый приказ, повтор и защита раунда', () => {
  const game = phaseBattle();
  for (let round = 1; round <= 6; round++) {
    const { revision } = game.snapshot();
    assert.ok(game.endRound(revision));
    assert.equal(game.endRound(revision), false);
  }
  const ended = game.snapshot();
  assert.equal(ended.phase, 'RESULT');
  assert.equal(ended.xp, 5);
  assert.deepEqual(ended.resources, { N: 120, F: 0, G: 100, M: 50 });
  assert.equal(ended.result.evidence, scene.evidence);
  assert.ok(game.restart());
  const fresh = game.snapshot();
  assert.equal(fresh.phase, 'CAMP');
  assert.equal(fresh.seed, ended.seed);
  assert.notEqual(fresh.runId, ended.runId);
  assert.deepEqual(fresh.journal, []);
});

test('Полевые донесения открываются по раундам, отмечают маршрут и записываются один раз', () => {
  const game = phaseBattle();
  assert.equal(game.readReport('scout', 'north'), false);
  assert.ok(game.endRound(game.snapshot().revision));
  const before = game.snapshot();
  assert.equal(game.readReport('scout', 'unknown'), false);
  assert.equal(game.readReport('runner', 'north'), false);
  assert.ok(game.readReport('scout', 'south'));
  const after = game.snapshot();
  assert.equal(after.route, 'south');
  assert.deepEqual(after.resources, before.resources);
  assert.equal(after.journal[after.journal.length - 1].actionId, 'FIELD_REPORT');
  assert.equal(game.readReport('scout', 'north'), false);
  assert.ok(game.restart());
  assert.deepEqual(game.snapshot().readReports, []);
});

test('Поход по атласу проверяет связи, цены и повтор подтверждения', () => {
  const game = phaseBattle();
  const first = game.snapshot();
  assert.equal(game.visit('muster', 'rally', first.revision), false);
  assert.equal(game.visit('barn', 'invalid', first.revision), false);
  assert.deepEqual(game.snapshot(), first);
  assert.ok(game.visit('barn', 'buy', first.revision));
  assert.equal(game.visit('barn', 'buy', first.revision), false);
  const after = game.snapshot();
  assert.deepEqual(after.resources, { N: 120, F: 15, G: 80, M: 70 });
  assert.equal(after.journey.at, 'barn');
  assert.equal(game.chooseTactical(), false);
  assert.equal(game.endRound(after.revision), false);
  assert.ok(game.visit('ford', 'bypass', after.revision));
  assert.equal(game.snapshot().round, 4);
  assert.ok(game.visit('muster', 'rally', game.snapshot().revision));
  const result = game.snapshot();
  assert.equal(result.phase, 'RESULT');
  assert.equal(result.result.success, true);
  assert.deepEqual(result.resources, { N: 120, F: 10, G: 110, M: 70 });
});

test('Завал обходится ценой раунда или открывается с потерями по формуле', () => {
  const game = phaseBattle();
  assert.ok(game.visit('patrol', 'talk', game.snapshot().revision));
  assert.ok(game.visit('ford', 'clear', game.snapshot().revision));
  const after = game.snapshot();
  assert.equal(after.round, 3);
  assert.equal(after.resources.N, 116);
  assert.equal(after.resources.M, 73);
  assert.equal(after.journey.at, 'ford');
});

test('Привал и разведка списывают снабжение, разведанная тропа открывается один раз', () => {
  const game = phaseBattle();
  const revision = () => game.snapshot().revision;
  assert.ok(game.prepareRoute('rest', revision()));
  assert.equal(game.snapshot().resources.M, 78);
  assert.equal(game.snapshot().resources.F, 7);
  assert.equal(game.prepareRoute('rest', revision()), false);
  assert.ok(game.visit('barn', 'buy', revision()));
  assert.ok(game.visit('depot', 'salvage', revision()));
  assert.equal(game.visit('muster', 'rally', revision()), false);
  assert.ok(game.prepareRoute('scout', revision()));
  assert.equal(game.snapshot().round, 5);
  assert.equal(game.prepareRoute('scout', revision()), false);
  assert.ok(game.visit('muster', 'rally', revision()));
  assert.equal(game.snapshot().result.success, true);
  assert.equal(game.snapshot().resources.F, 9);
});

test('Обход от склада через пост на раунд длиннее разведанного пути', () => {
  const game = phaseBattle();
  const visit = (stop, choice) => game.visit(stop, choice, game.snapshot().revision);
  assert.ok(visit('barn', 'leave'));
  assert.ok(visit('depot', 'salvage'));
  assert.ok(visit('post', 'continue'));
  assert.equal(game.snapshot().round, 5);
  assert.ok(visit('muster', 'rally'));
  assert.equal(game.snapshot().result.success, true);
  assert.equal(game.snapshot().resources.F, 5);
});
