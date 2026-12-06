import test from 'node:test';
import assert from 'node:assert/strict';
import { StoryGame } from '../v8/engine.js';
import { StoryModel, NarvaProvider, contextFor, parseModelReply } from '../v8/model.js';
import { events } from '../v8/content.js';
import { Battle } from '../src/state.js';

const ids = list => list.map(entry => entry.id);
const storageKey = 'echoes.narva.v8.1.manual';
function memoryStorage() {
  const data = new Map();
  return { getItem:key => data.get(key), setItem:(key,value) => data.set(key,value) };
}
function decide(game,id) {
  const card = game.availableChoices().find(c => c.id === id);
  assert.ok(card, 'Недоступная карта ' + id);
  assert.equal(game.choose(card.id,game.snapshot().version),true,game.lastError);
}
function visit(game,scene,num = 1) {
  assert.ok(game.select(scene),'Недоступная сцена ' + scene);
  decide(game,scene + '.' + num);
}
function fixture(edit) {
  const storage = memoryStorage();
  const initial = new StoryGame({storage});
  initial.save();
  const saved = JSON.parse(storage.getItem(storageKey));
  edit(saved);
  storage.setItem(storageKey,JSON.stringify(saved));
  const restored = new StoryGame({storage});
  assert.equal(restored.load(),true,'Не удалось загрузить тестовую позицию');
  return restored;
}
test('Чистый холст открывает решение у лекарки и закрывает его после перевязки', () => {
  const game=fixture(s => {
    s.act=3; s.phase='scene'; s.sceneId='skyhook'; s.hp=3;
    s.inventory=['linen']; s.itemOrigins.linen={owner:'player',eventId:'blanket',time:0};
  });
  assert.ok(game.availableChoices().some(c=>c.id==='skyhook.1'));
  assert.ok(game.heal(game.snapshot().version,'linen'));
  assert.equal(game.snapshot().sceneId,'skyhook');
  assert.ok(!game.availableChoices().some(c=>c.id==='skyhook.1'));
});
function reply(c,overrides = {}) {
  return { requestId:c.requestId, stateVersion:c.stateVersion, npcId:c.npcId, dialogue:'Бумагу вижу. Ждать ли писаря?',
    intent:c.cards[0].id, event:null, memoryRef:null, ...overrides };
}
const provider = handler => ({available:()=>true,request:async (c,s) => ({
  raw:JSON.stringify(await handler(c,s)),usage:{total_tokens:19,unknown_field:'private'}
})});

test('Пролог, раскрытие и сокрытие листа меняют доступные встречи и знания', () => {
  const publicGame = new StoryGame();
  const privateGame = new StoryGame();
  decide(publicGame,'satchel.1');
  decide(privateGame,'satchel.2');
  assert.ok(ids(publicGame.availableEvents()).includes('wax'));
  assert.ok(!ids(privateGame.availableEvents()).includes('wax'));
  assert.ok(ids(privateGame.availableEvents()).includes('seam'));
  const secret = privateGame.snapshot();
  assert.deepEqual(secret.advisors.volkov.knowledge,['hold_order']);
  assert.ok(!secret.advisors.volkov.memory.some(m => /подкладк|второй лист/i.test(m.text)));
  assert.ok(!secret.advisors.agafya.knowledge.includes('hidden_order'));
  visit(privateGame,'seam');
  assert.ok(privateGame.snapshot().advisors.agafya.knowledge.includes('hidden_order'));
  assert.ok(!privateGame.snapshot().advisors.volkov.knowledge.includes('hidden_order'));
});

test('Обещание вспоминают только через три завершённые встречи', () => {
  const game = new StoryGame();
  decide(game,'satchel.1');
  visit(game,'loaf');
  visit(game,'lantern');
  visit(game,'stables');
  assert.equal(game.snapshot().promises.bread.recalled,false);
  const trust = game.snapshot().advisors.belov.trust;
  visit(game,'pay');
  assert.equal(game.snapshot().promises.bread.recalled,true);
  assert.equal(game.snapshot().advisors.belov.trust,trust - 4);
  assert.equal(game.snapshot().journal.filter(j => j.kind === 'promise').length,1);
  visit(game,'blanket');
  assert.equal(game.snapshot().journal.filter(j => j.kind === 'promise').length,1);
});

test('Совет: должности, автономная работа, конфликт, выбор решения и увольнение', () => {
  const game = new StoryGame();
  const command = (op,id,office=null) => game.advisor(op,id,office,game.snapshot().version);
  assert.equal(command('hire','orlov'),false);
  assert.equal(command('hire','gromov'),true);
  assert.equal(command('hire','volkov'),true);
  assert.equal(command('appoint','gromov','Секретарь'),false);
  assert.equal(command('appoint','volkov','Адъютант'),true);
  decide(game,'satchel.1');
  visit(game,'loaf',2);
  const state = game.snapshot();
  assert.deepEqual(ids(state.conflict.sides).sort(),['gromov','volkov']);
  assert.ok(state.flags.includes('duty:volkov:1'));
  assert.equal(game.settleConflict('lukin',state.version),false);
  assert.equal(game.settleConflict('gromov',state.version),true);
  assert.equal(game.settleConflict('gromov',state.version),false);
  assert.equal(game.snapshot().advisors.volkov.trust,state.advisors.volkov.trust - 4);
  assert.equal(command('hire','belov'),true);
  assert.equal(command('appoint','belov','Адъютант'),false);
  assert.equal(command('dismiss','volkov'),true);
  assert.equal(command('appoint','belov','Адъютант'),true);
  assert.equal(game.snapshot().conflict,null);
});

test('Ранение, гибель, восстановление из слота до выбора и лечение', () => {
  const game = fixture(s => {s.act=3; s.sceneId='icehole'; s.hp=1; s.time=22;});
  const before = game.snapshot();
  decide(game,'icehole.1');
  assert.equal(game.snapshot().phase,'death');
  assert.equal(game.snapshot().hp,0);
  assert.equal(game.heal(game.snapshot().version),false);
  assert.ok(game.load('auto'));
  const loaded = game.snapshot();
  assert.equal(loaded.hp,1);
  assert.equal(loaded.time,22);
  assert.deepEqual(loaded.journal,before.journal);
  assert.deepEqual(loaded.advisors,before.advisors);
  assert.ok(!game.choose('icehole.1',before.version));
  assert.ok(game.heal(loaded.version));
  assert.equal(game.snapshot().hp,2);
  assert.equal(game.snapshot().treasury,before.treasury-12);
  assert.equal(game.snapshot().time,24);
  const healthy = new StoryGame();
  assert.ok(!healthy.heal(healthy.snapshot().version));
});

test('Снабжение, казна, потраченный предмет и истекший срок', () => {
  const empty = fixture(s => {s.act=1; s.sceneId='blanket'; s.treasury=0; s.supplies=0;});
  assert.ok(!ids(empty.availableChoices()).includes('blanket.2'));
  const initial = empty.snapshot();
  decide(empty,'blanket.1');
  const after = empty.snapshot();
  assert.equal(after.supplies,0);
  assert.equal(after.hp,initial.hp);
  assert.ok(after.flags.includes('supply_crisis'));
  const full = fixture(s => {s.act=3; s.sceneId='seedbin'; s.supplies=99; s.inventory=['key'];
    s.itemOrigins.key={owner:'player',eventId:'millstone',time:0};});
  decide(full,'seedbin.2');
  assert.equal(full.snapshot().supplies,100);
  assert.ok(!full.snapshot().inventory.includes('key'));
  assert.ok(!Object.hasOwn(full.snapshot().itemOrigins,'key'));
  const timed = fixture(s => {s.act=4;s.sceneId='truce';s.time=149;s.hp=4;});
  assert.ok(timed.heal(timed.snapshot().version));
  assert.equal(timed.snapshot().phase,'events');
  assert.ok(!ids(timed.availableEvents()).includes('truce'));
  assert.ok(timed.hasSave('current'));
});

test('Слоты изолированы, испорченные данные отклоняются; пауза и недоступность хранилища', () => {
  const storage = memoryStorage();
  const game = new StoryGame({storage});
  game.save();
  decide(game,'satchel.2');
  assert.ok(game.pause());
  assert.deepEqual(game.availableChoices(),[]);
  assert.deepEqual(game.availableEvents(),[]);
  assert.ok(!game.select('loaf'));
  assert.ok(game.resume());
  const reloaded = new StoryGame({storage});
  assert.ok(reloaded.load('current'));
  assert.ok(reloaded.snapshot().flags.includes('conceal'));
  for (const bad of ['{broken', JSON.stringify({...game.snapshot(),hp:6})]) {
    storage.setItem(storageKey,bad);
    const broken = new StoryGame({storage});
    const before = broken.snapshot();
    assert.ok(!broken.load());
    assert.deepEqual(broken.snapshot(),before);
  }
  const denied = new StoryGame({storage:{setItem(){throw new Error('quota');},getItem(){throw new Error('unavailable');}}});
  assert.ok(denied.save());
  assert.ok(denied.hasSave('manual'));
  assert.ok(denied.storageWarning);
});

test('Резервный ввод, неясная просьба, тайм-аут, сбой JSON и строгая схема', async () => {
  const game = new StoryGame();
  const fallback = new StoryModel(new NarvaProvider({}));
  const before = game.snapshot();
  const exact = await fallback.respond(game,game.availableChoices()[1].label);
  assert.equal(exact.mode,'fallback');
  assert.equal(exact.choiceId,'satchel.2');
  assert.equal((await fallback.respond(game,'Что теперь?')).choiceId,null);
  const malformed = new StoryModel({available:()=>true,request:async()=>({raw:'{}'})});
  assert.equal((await malformed.respond(game,'Писарь')).reason,'invalid-or-network');
  const timeout = new StoryModel({available:()=>true,request:()=>new Promise(()=>{})},5);
  assert.equal((await timeout.respond(game,'Писарь')).reason,'timeout');
  const ctx = contextFor(game,'Тест','id');
  for (const bad of [{hp:5},{npcId:'other'},{intent:'cheat'},{event:{id:'wax',hook:'Тайник'}},{memoryRef:'unknown'},
    {voices:[{id:'otto',text:'Нет.'}]},{dispatch:{letter:'Без бумаги.'},intent:'satchel.2'}])
    assert.throws(()=>parseModelReply(JSON.stringify(reply(ctx,bad)),ctx));
  assert.deepEqual(game.snapshot(),before);
  assert.ok(game.choose(exact.choiceId,exact.version,exact));
});

test('Устаревшая вкладка перечитывает актуальный слот до нового решения', () => {
  const storage = memoryStorage();
  const first = new StoryGame({storage});
  const second = new StoryGame({storage});
  decide(first,'satchel.2');
  assert.equal(second.choose('satchel.1',second.snapshot().version),false);
  assert.equal(second.snapshot().visited.length,0);
  assert.equal(second.load('current'),true);
  assert.deepEqual(second.snapshot().flags,['conceal']);
  assert.equal(second.select('seam'),true);
});

test('Перевязка своим холстом расходует предмет и время', () => {
  const game = fixture(s => {s.hp = 4; s.inventory = ['linen']; s.itemOrigins.linen = {owner:'player',eventId:'blanket',time:0};});
  const before = game.snapshot();
  assert.equal(game.heal(before.version,'salve'),false);
  assert.equal(game.heal(before.version,'linen'),true);
  const after = game.snapshot();
  assert.equal(after.hp,5);
  assert.equal(after.treasury,before.treasury);
  assert.equal(after.time,before.time + 2);
  assert.deepEqual(after.inventory,[]);
});

test('Mock-провайдер: совместный ответ, запись, выбор режиссёра и идемпотентность подтверждения', async () => {
  const game = new StoryGame();
  const multiple = new StoryModel(provider(c => reply(c,{intent:'satchel.3',dispatch:{letter:'Приняты две бумаги при свидетелях.'},
    voices:[{id:'lukin',text:'Обе подписи вижу.'}]})));
  const one = await multiple.respond(game,'Запиши под расписку');
  assert.equal(one.mode,'live');
  assert.equal(game.snapshot().documents.length,0);
  assert.ok(game.choose(one.choiceId,one.version,one));
  assert.ok(!game.choose(one.choiceId,one.version,one));
  assert.ok(game.snapshot().documents.some(d => d.author === 'Иван Громов' && d.reliability === 'Личное свидетельство'));
  assert.ok(game.snapshot().advisors.lukin.memory.some(m => m.text === 'Обе подписи вижу.'));
  assert.deepEqual(multiple.metrics[0].usage,{total_tokens:19});
  assert.ok(game.select('loaf'));
  const director = new StoryModel(provider(c => reply(c,{event:{id:'blanket',hook:'Из лазарета зовут за вторым одеялом.'}})));
  const next = await director.respond(game,'Отправь хлеб раненым');
  const before = game.snapshot();
  assert.ok(!game.choose(next.choiceId,next.version,{...next,eventId:'unknown'}));
  assert.deepEqual(game.snapshot(),before);
  assert.ok(game.choose(next.choiceId,next.version,next));
  assert.equal(game.snapshot().suggestedEvent.id,'blanket');
  assert.ok(game.select('blanket'));
  assert.equal(game.snapshot().sceneHook,next.hook);
  decide(game,'blanket.1');
  assert.equal(game.snapshot().suggestedEvent,null);
});

test('Отмена и устаревший сетевой ответ не переживают паузу/загрузку', async () => {
  const game = new StoryGame();
  let deliver;
  const slow = new StoryModel(provider(c => new Promise(resolve => {deliver = () => resolve(reply(c));})));
  const a = slow.respond(game,'Прочесть');
  await new Promise(resolve => setImmediate(resolve));
  game.pause();
  deliver();
  assert.equal(await a,null);
  game.resume();
  const b = slow.respond(game,'Прочесть');
  await new Promise(resolve => setImmediate(resolve));
  slow.cancel();
  assert.equal(await b,null);
  assert.equal(game.snapshot().visited.length,0);
});

test('Бой: приказ, отдельный ограниченный контекст противника, старый расчёт и донесение', async () => {
  const event = events.find(e => e.choices.some(c => c.effects.battle));
  assert.ok(event,'В главе есть бой под Нарвой');
  const choice = event.choices.find(c => c.effects.battle && !c.requires.flags);
  const game = new StoryGame();
  decide(game,'satchel.1');
  for (let turn = 1; !game.availableEvents().some(e => e.id === event.id); turn++) {
    assert.ok(turn <= events.length,'Реальный маршрут добирается до переправы');
    const candidates = game.availableEvents();
    const enter = candidates.find(e => e.choices.some(c => c.effects.advance)) || candidates[0];
    assert.ok(enter && game.select(enter.id));
    const card = game.availableChoices().find(c => (c.effects.hp || 0) >= 0);
    decide(game,card.id);
  }
  assert.ok(game.select(event.id));
  const enemy = provider(c => reply(c,{intent:choice.id}));
  enemy.opponent = async visible => {
    assert.deepEqual(Object.keys(visible).sort(),['observation','orders','requestId','scene']);
    return {raw:JSON.stringify({requestId:visible.requestId,order:visible.orders[1]})};
  };
  const model = new StoryModel(enemy);
  const before = game.snapshot();
  const r = await model.respond(game,'Передать распоряжение обозу');
  assert.equal(r.mode,'live');
  assert.equal(before.battle,null);
  assert.ok(game.choose(choice.id,r.version,r),game.lastError);
  const after = game.snapshot();
  const morale = Math.min(100,Math.max(0,before.morale + (choice.effects.morale || 0)));
  const men = before.men + (choice.effects.people || 0);
  const expected = Battle.encounter({n:Math.min(40,men),k:1},morale,after.battle.obstacle);
  assert.equal(after.battle.loss,expected.loss);
  assert.equal(after.battle.success,expected.success);
  assert.equal(after.battle.enemyOrder,r.dispatch.enemyOrder);
  assert.ok(after.documents.some(d=>d.id === 'report:' + event.id));
  assert.ok(after.battle.positions.length >= 2);
});
