import { Battle } from '../src/state.js';
import { caseRouteFor } from './casebook.js';
import { sceneObservations } from './observations.js';
import { sceneChoices } from './council-options.js';
import { campaignEvents,campaignEndings,chapterFor } from './chapters.js';
import { npcs, items } from './content.js';
import { papers } from './papers.js';
import { campPosts } from './camp.js';
import { councilReplyLimit,factions,makeCompany,nextEncounter,resolveCouncil,factionDemand,isCouncilMoment } from './company.js';

const eventById = new Map(campaignEvents.map(row => [row.id, row]));
const npcById = new Map(npcs.map(row => [row.id, row]));
const itemById = new Map(items.map(row => [row.id, row]));
const endingById = new Map(campaignEndings.map(row => [row.id, row]));
function validObservations(sceneId,indices) {
  const available=sceneObservations(sceneId);
  return Array.isArray(indices) && indices.length<=available.length && new Set(indices).size===indices.length &&
    [...indices].every(index=>Number.isInteger(index) && index>=0 && index<available.length);
}
const clone = value => JSON.parse(JSON.stringify(value));
const limit = (n, max) => Math.min(max, Math.max(0, n));
const unique = (list, values) => {
  for (const value of values || []) if (!list.includes(value)) list.push(value);
};
const resourceMap = {
  hp: ['hp', 5], supplies: ['supplies', 100], money: ['treasury', Number.MAX_SAFE_INTEGER],
  people: ['men', Number.MAX_SAFE_INTEGER], morale: ['morale', 100],
  reputation: ['reputation', 100], influence: ['influence', 100]
};
const storageKey = slot => 'echoes.narva.v8.1.' + slot;
const visibleLedger = s=>({hp:s.hp,supplies:s.supplies,treasury:s.treasury,men:s.men,morale:s.morale,influence:s.influence,
  time:s.time,inventory:[...s.inventory],documents:s.documents.map(doc=>doc.id)});
const ledgerResources=['hp','supplies','treasury','men','morale','influence'];
export function visibleResourceChanges(before,after){
  return ledgerResources.filter(key=>Number.isSafeInteger(before?.[key]) && before[key]!==after[key])
    .map(key=>({key,before:before[key],after:after[key]}));
}
const slots = new Set(['manual', 'auto', 'current']);
const playable = s => !s.paused && (s.phase === 'events' || s.phase === 'scene');
const officeNames = person => Array.isArray(person?.office) ? person.office : person?.office ? [person.office] : [];
// Ratings describe proficiency in the character's own occupation and loyalty at first meeting.
const profiles = {
  gromov:[84,77],volkov:[76,48],orlov:[82,63],varvara:[91,72],lukin:[88,68],eva:[83,51],
  lindholm:[78,38],savva:[79,56],greta:[86,44],belov:[61,74],rudnev:[87,50],agafya:[80,64],otto:[85,42]
};

export function satisfies(state, rules = {}) {
  return (!rules.caseRoute || caseRouteFor(state)?.id===rules.caseRoute) &&
    (rules.flags || []).every(flag => state.flags.includes(flag)) &&
    (rules.notFlags || []).every(flag => !state.flags.includes(flag)) &&
    (rules.items || []).every(item => state.inventory.includes(item)) &&
    (rules.seen || []).every(event => state.visited.includes(event)) &&
    (!rules.anySeen || rules.anySeen.some(event=>state.visited.includes(event))) &&
    (!rules.knows || state.advisors[rules.knows.npc]?.knowledge.includes(rules.knows.fact)) &&
    state.visited.length >= (rules.minSeen || 0) &&
    (!rules.minInfluence || state.influence >= rules.minInfluence) &&
    (!rules.minSupplies || state.supplies >= rules.minSupplies) &&
    (rules.beforeTime === undefined || state.time < rules.beforeTime);
}

function freshState(seed) {
  const state = {
    company:makeCompany(seed),schema: 1, chapter: 1, seed: seed >>> 0, version: 0, act: 0, phase: 'events',
    paused: false, sceneId: null, endingId: null, time: 0, hp: 5, supplies: 56, treasury: 100,
    morale: 63, reputation: 42, influence: 18, men: 120, inventory: [], flags: [],
    facts: [], rumors: [], itemOrigins: {}, visited: [], journal: [], advisors: {}, promises: {}, documents: [],
    battle: null, transfer: null, conflict: null, suggestedEvent: null, sceneHook: null,
    career: 'Младший офицер', faction: 'Русская служба', introFrame:0, introStarted:false, trail:[], onRoad:false, receiptCard:null
  };
  for (const person of npcs) {
    const [competence,loyalty] = profiles[person.id];
    state.advisors[person.id] = { met: false, hired: false, alive: true, office: null,
      trust: person.trust ?? 55, competence, loyalty, knowledge: [], memory: [] };
  }
  const opening = chapterFor(1).events.find(event => event.act === 0 && satisfies(state, event.requires));
  if (!opening) throw new Error('В главе отсутствует вступительная сцена');
  enterScene(state, opening);
  return state;
}

function participants(event) {
  return [...new Set([event.npc, ...(event.participants || [])].filter(id => npcById.has(id)))];
}

function enterScene(state, event) {
  if (state.trail.at(-1) !== event.id) state.trail.push(event.id);
  state.sceneId = event.id;
  state.phase = 'scene';
  state.sceneHook = state.suggestedEvent?.id === event.id ? state.suggestedEvent.hook : null;
  for (const id of participants(event)) state.advisors[id].met = true;
}

function eventOpen(s, event) {
  return (event.chapter ?? 1)===s.chapter && event.act === s.act && !s.visited.includes(event.id) && satisfies(s, event.requires) &&
    participants(event).every(id => s.advisors[id].alive);
}

function choiceOpen(s, choice) {
  const effect = choice.effects || {};
  return (!choice.allies || choice.allies.every(index=>s.company.heard[index])) &&
    satisfies(s, choice.requires) && s.treasury + (effect.money || 0) >= 0 &&
    (effect.removeItems || []).every(id => s.inventory.includes(id));
}

function journal(s, title, text, kind = 'decision', sceneId = s.sceneId) {
  const id = 'j' + (s.journal.length + 1);
  s.journal.push({ id, time: s.time, sceneId, kind, title, text });
  return id;
}

function remember(s, recipient, fact, summary, id) {
  const person = s.advisors[recipient];
  if (!person || !person.alive) return;
  if (fact) unique(person.knowledge, [fact]);
  person.memory.push({ id, fact: fact || null, time: s.time, text: summary });
}

const hearsay = fact => /rumor|hearsay/.test(fact);
const factGloss = {
  two_orders: 'В сумке лежали два разных приказа.', hold_order: 'Офицер прочёл приказ держать позицию.',
  hidden_order: 'Второй лист спрятан за подкладкой.', wounded_short: 'Порции раненых не доходили до обоза.',
  double_entry: 'В книге одна выдача проведена дважды.', zotov_rumor: 'В разговоре назвали имя Зотова. Имя ещё нужно проверить.',
  glove: 'Перчатка командира имеет восковой след.', seal_match: 'На воске заметен тот же скол.',
  runner_rumor: 'У печи, по рассказу возчика, видели писарские рукавицы.'
};

function nextRoll(s) {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
  return s.seed;
}

const orders = {
  escort: { name: 'Вывести обоз', enemy: ['Наблюдение', 'Помеха движению'], q: 30, x: 6, y: 8 },
  screen: { name: 'Прикрыть отход', enemy: ['Давление на заслон', 'Наблюдение'], q: 38, x: 7, y: 5 },
  withdraw: { name: 'Отозвать людей', enemy: ['Осторожное сближение', 'Ожидание'], q: 24, x: 3, y: 8 }
};

export function enemyOrders(order) { return Object.hasOwn(orders, order) ? [...orders[order].enemy] : []; }

function resolveBattle(s, order, suggestedOrder) {
  const plan = orders[order];
  if (!plan) throw new Error('Неизвестный приказ');
  const enemy = plan.enemy.includes(suggestedOrder) ? plan.enemy.indexOf(suggestedOrder) : nextRoll(s) % plan.enemy.length;
  const detachment = { n: Math.min(40, s.men), k: 1 };
  const hasOfficer = Object.values(s.advisors).some(p => p.alive && p.office === 'Военный советник');
  const obstacle = Math.min(50, plan.q + enemy * 3 - (hasOfficer ? 2 : 0));
  const strength = Battle.strength(detachment, s.morale);
  const result = Battle.encounter(detachment, s.morale, obstacle);
  s.men -= result.loss;
  s.morale = limit(s.morale + (result.success ? 3 : -5), 100);
  const description = plan.name + '. ' + (result.success ? 'Отрядам удалось выполнить приказ.' :
    'Движение задержалось, пришлось менять сборный пункт.') + ' Из строя выбыло ' + result.loss + '.';
  s.battle = { order, enemyOrder: plan.enemy[enemy], strength,
    obstacle, ...result, description, positions: [
      { name: 'Полк', side: 'regiment', x: plan.x, y: plan.y },
      { name: 'Обоз', side: 'regiment', x: order === 'escort' ? 7 : 3, y: 9 },
      { name: 'Дозор', side: 'opponent', x: enemy ? 8 : 9, y: 3 }
    ] };
  journal(s, 'Донесение с переправы', description, 'battle');
  s.documents.push({ id: 'report:' + s.sceneId, title: 'Донесение с переправы', author: 'Дежурный офицер',
    text: description, source: eventById.get(s.sceneId).title, time: s.time, reliability: 'Сверено по строевой ведомости' });
}

function accountPromises(s) {
  for (const promise of Object.values(s.promises)) {
    if (promise.recalled || s.visited.length - promise.givenAt < 3) continue;
    promise.recalled = true;
    const person = s.advisors[promise.npcId];
    const title = npcById.get(promise.npcId)?.name || 'Связной';
    const text = promise.kept ? 'Слово сдержано. У котла помнят, кому обязаны тёплым хлебом.' :
      'У котла по-прежнему ждут обещанного хлеба. При следующей раздаче люди спросят за ваше слово.';
    if (person) person.trust = limit(person.trust + (promise.kept ? 5 : -4), 100);
    remember(s, promise.npcId, null, text, journal(s, title, text, 'promise'));
  }
}

function entitlement(s, event, choice, entryId, proposal) {
  const effect = choice.effects || {};
  for (const [key, [field, maximum]] of Object.entries(resourceMap)) {
    if (effect[key]) s[field] = limit(s[field] + effect[key], maximum);
  }
  unique(s.flags, effect.flags);
  s.flags = s.flags.filter(flag => !(effect.removeFlags || []).includes(flag));
  unique(s.facts, ['resolved:' + event.id]);
  for (const id of effect.items || []) {
    if (!itemById.has(id)) throw new Error('Неизвестный предмет ' + id);
    unique(s.inventory, [id]);
    s.itemOrigins[id] = {owner: 'player', eventId: event.id, time: s.time};
    const item = itemById.get(id);
    if (papers[id] && !s.documents.some(doc => doc.id === id)) {
      s.documents.push({ id, ...papers[id], title: item.name, source: 'Получено в сцене «' + event.title + '»', time: s.time });
    }
  }
  s.inventory = s.inventory.filter(id => !(effect.removeItems || []).includes(id));
  for (const id of effect.removeItems || []) delete s.itemOrigins[id];
  if (effect.document && !s.documents.some(doc => doc.id === effect.document.id)) {
    s.documents.push({ ...effect.document, time: s.time, source: event.title });
  }
  for (const [id, delta] of Object.entries(effect.trust || {})) {
    const advisor = s.advisors[id];
    advisor.trust = limit(advisor.trust + delta, 100);
    advisor.loyalty = limit(advisor.loyalty + Math.trunc(delta / 3),100);
  }
  // Player narration may describe a hidden letter. Witnesses retain only the meeting and explicitly shared facts.
  for (const witness of participants(event)) {
    remember(s, witness, null, 'Присутствовал при разговоре «' + event.title + '».', entryId);
  }
  for (const [id, facts] of Object.entries(effect.learn || {})) {
    for (const fact of facts) {
      unique(hearsay(fact) ? s.rumors : s.facts, [fact]);
      remember(s, id, fact, factGloss[fact] || ('Получено свидетельство из сцены «' + event.title + '».'), entryId);
    }
  }
  if (effect.promise && !s.promises[effect.promise]) {
    s.promises[effect.promise] = { id: effect.promise, npcId: event.npc, givenAt: s.visited.length, kept: false, recalled: false };
  }
  if (effect.fulfill && s.promises[effect.fulfill]) s.promises[effect.fulfill].kept = true;
  if (effect.battle) resolveBattle(s, effect.battle, proposal?.dispatch?.enemyOrder);
}

function spendRations(s, cost, onDuty=true) {
  const shortage = Math.max(0, cost - s.supplies);
  s.supplies = Math.max(0, s.supplies - cost);
  if (s.supplies === 0 && onDuty) {
    s.morale = limit(s.morale - Math.max(1, shortage), 100);
    if (!s.flags.includes('supply_crisis')) {
      s.flags.push('supply_crisis');
      journal(s, 'Пустой обоз', 'Последний мешок опустел. Без пайка люди всё труднее переносят дорогу.', 'supply');
    }
  } else if (s.supplies > 0) s.flags = s.flags.filter(id => id !== 'supply_crisis');
}

function spendTime(s, duration) {
  s.time += duration;
  spendRations(s,Math.max(0,duration-1),duration>0);
}

export function travelRations(state) {
  const departure=eventById.get(state.visited.at(-1));
  return state.onRoad && state.phase==='scene' && departure &&
    (departure.chapter??1)===state.chapter && departure.act!==state.act?2:0;
}

const duties = {
  'Военный советник': { field: 'morale', text: 'Сверил поредевшие роты. Солдаты снова знают, чьей команды им держаться.',
    when: e => !!e.battle || e.people !== undefined },
  'Дипломат': { field: 'reputation', text: 'Переговоры со старостами окончены. У подвод теперь встречают полк без прежней опаски.',
    when: e => e.reputation !== undefined },
  'Интендант': { field: 'supplies', text: 'Перевесил остатки крупы. Нашёл и вернул в общий запас два пропущенных пайка.',
    when: e => e.supplies !== undefined || e.money !== undefined },
  'Разведчик': { field: 'influence', text: 'Показания двух возчиков совпали. В штаб ушло свидетельство с обратной дороги.',
    when: e => !!e.learn },
  'Секретарь': { field: 'influence', text: 'Подшил копию показания в книгу. Теперь в канцелярии придётся ответить на ваш запрос.',
    when: e => !!e.learn || !!e.document },
  'Адъютант': { field: 'morale', text: 'Нашёл родных нескольких пропавших и разнёс записки по ротам. В лагере стало тише.',
    when: e => e.morale !== undefined || e.people !== undefined }
};

function actOnDuties(s, event, effects) {
  for (const [id, p] of Object.entries(s.advisors)) {
    const duty = duties[p.office];
    const flag = (s.chapter===1?'duty:':'duty:'+s.chapter+':') + id + ':' + s.act;
    if (!p.hired || !p.alive || !duty || s.flags.includes(flag) || !duty.when(effects)) continue;
    s.flags.push(flag);
    s[duty.field] = limit(s[duty.field] + (p.competence >= 70 ? 2 : 1), 100);
    const note = journal(s, npcById.get(id).name, duty.text, 'advisor', event.id);
    remember(s, id, null, duty.text, note);
  }
  const sergeant = s.advisors.gromov;
  const officer = s.advisors.volkov;
  if (!s.conflict && !s.flags.includes('dispute:wagons') && sergeant?.hired && officer?.hired &&
    (s.supplies < 55 || effects.supplies !== undefined || effects.people !== undefined || effects.battle)) {
    s.flags.push('dispute:wagons');
    s.conflict = { id: 'wagons', title: 'Кому отдать подводы?', text:
      'Громов просит места для раненых. Волков опасается оставить пешими людей, которые несут полковые бумаги. Оба ждут вашего слова.',
      sides: [{ id: 'gromov', label: 'Уложить на подводы раненых' }, { id: 'volkov', label: 'Оставить место для строевых' }] };
    const note = journal(s, s.conflict.title, s.conflict.text, 'conflict', event.id);
    for (const id of ['gromov','volkov']) remember(s,id,null,s.conflict.text,note);
  }
}

function clearExpiredScene(s) {
  if (s.suggestedEvent && !eventOpen(s,eventById.get(s.suggestedEvent.id))) s.suggestedEvent = null;
  if (s.phase !== 'scene') return;
  const event = eventById.get(s.sceneId);
  if (eventOpen(s,event) && event.choices.some(c => choiceOpen(s,c))) return;
  journal(s, event.title, 'Пока шли другие дела, случай был упущен.', 'deadline');
  s.sceneId = null;
  s.sceneHook = null;
  s.phase = 'events';
}

function validProposal(s, event, choice, p) {
  const fields = ['mode','version','sceneId','speakerId','text','choiceId','eventId','hook','memoryRef','dispatch','voices','reason','usage'];
  if (!isObject(p) || Object.keys(p).some(key => !fields.includes(key)) || !['live','fallback'].includes(p.mode) || p.version !== s.version ||
    p.sceneId !== event.id || p.speakerId !== event.npc || p.choiceId !== choice.id || !shortText(p.text,550)) return false;
  if (p.memoryRef != null && !s.advisors[event.npc].memory.some(m => m.id === p.memoryRef)) return false;
  if (p.eventId != null) {
    const target = eventById.get(p.eventId);
    if (!target || target.id === event.id || target.secret || !eventOpen(s,target) ||
      !target.choices.some(c => choiceOpen(s,c)) || !shortText(p.hook,240)) return false;
  } else if (p.hook != null) return false;
  if (p.voices != null && (!Array.isArray(p.voices) || p.voices.length > participants(event).length - 1 ||
    !p.voices.every(v => isObject(v) && v.id !== event.npc && participants(event).includes(v.id) && shortText(v.text,250)) ||
    new Set(p.voices.map(v => v.id)).size !== p.voices.length)) return false;
  if (p.mode === 'fallback') return p.eventId == null && p.memoryRef == null && p.dispatch == null && !p.voices?.length;
  if (p.dispatch == null) return true;
  if (!isObject(p.dispatch) || Object.keys(p.dispatch).length !== 1) return false;
  if (p.dispatch.enemyOrder) return enemyOrders(choice.effects?.battle).includes(p.dispatch.enemyOrder);
  if (p.dispatch.letter) return canWriteDispatch(choice) && shortText(p.dispatch.letter,450);
  return false;
}

const shortText = (value, maximum) => typeof value === 'string' && value.trim().length > 0 && value.length <= maximum;
export const canWriteDispatch = choice => !!choice.effects?.document || ['write','share','reveal'].includes(choice.art);

function fileProposal(s, event, p) {
  if (p?.mode !== 'live') return;
  const speaker = npcById.get(event.npc);
  const entry = journal(s, speaker.name, p.text.trim(), 'dialogue', event.id);
  remember(s,event.npc,null,p.text.trim(),entry);
  for (const line of p.voices || []) {
    const note = journal(s, npcById.get(line.id).name,line.text.trim(),'dialogue',event.id);
    remember(s,line.id,null,line.text.trim(),note);
  }
  if (p.dispatch?.letter) {
    s.documents.push({ id: 'ai:' + event.id, author: speaker.name, title: 'Записка из сцены «' + event.title + '»',
      text: p.dispatch.letter.trim(), source: 'Записано со слов собеседника', reliability: 'Личное свидетельство', time: s.time });
  }
}

function endChapter(s, endingId) {
  const ending = endingById.get(endingId);
  if (!ending) throw new Error('Неизвестный исход ' + endingId);
  s.phase = 'ending';
  s.endingId = endingId;
  const careers = { promoted: 'Командир роты', indicted: 'Офицер под надзором', resigned: 'В отставке',
    crossed: 'Толмач при шведской канцелярии', captured: 'Поручитель в плену',
    corrected_order:'Офицер при канцелярии', joint_keys:'Хранитель полкового дела' };
  s.career = ending.career || careers[endingId] || s.career;
  if (endingId === 'crossed') s.faction = 'Шведская служба';
  if (endingId === 'resigned') s.faction = 'Без присяги';
  s.transfer = { chapter: s.chapter, endingId, career: s.career, faction: s.faction, survivors: s.men,company:clone(s.company),
    resources: { hp: s.hp, supplies: s.supplies, treasury: s.treasury, morale: s.morale, reputation: s.reputation, influence: s.influence },
    inventory: [...s.inventory], itemOrigins: clone(s.itemOrigins), flags: [...s.flags], facts: [...s.facts], rumors: [...s.rumors],
    time: s.time, trail:[...s.trail], documents: clone(s.documents), advisors: clone(s.advisors), promises: clone(s.promises) };
  if(chapterFor(s.chapter).closing.length)s.closingFrame=0;
  journal(s, ending.title, ending.text, 'ending');
}

const isObject = value => value !== null && !Array.isArray(value) && typeof value === 'object';
const integers = (number, maximum = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(number) && number >= 0 && number <= maximum;
const strings = list => Array.isArray(list) && list.every(id => typeof id === 'string');

function validSave(s) {
  const chapter=Number.isInteger(s?.chapter) && chapterFor(s.chapter);
  if(!chapter)return false;
  const co=s?.company;
  if(!co || !Array.isArray(co.roster) || co.roster.length!==3 || !co.roster.every((id,i)=>factions[i].pool.includes(id)) ||
    !Array.isArray(co.favor) || co.favor.length!==3 || !co.favor.every(n=>Number.isInteger(n)&&n>=-4&&n<=6) ||
    !isObject(co.heard) || !integers(co.silence,2) || typeof co.lastChoice!=='string' || !['live','author'].includes(co.source) ||
    !Object.entries(co.heard).every(([i,a])=>['0','1','2'].includes(i) && shortText(a?.text,councilReplyLimit) &&
      (a.argument===undefined || shortText(a.argument,400)) && sceneChoices(eventById.get(s.sceneId)).some(c=>c.id===a.card)))return false;
  if (!Array.isArray(s?.trail) || !s.trail.every(id=>eventById.has(id)) ||
      typeof s.onRoad !== 'boolean' || !(s.introFrame === null || integers(s.introFrame,chapter.prologue.length-1)) ||
      (s.introStarted!==undefined && typeof s.introStarted!=='boolean')) return false;
  if(s.receiptCard!=null && !sceneChoices(eventById.get(s.visited?.at(-1))).some(c=>c.id===s.receiptCard) &&
     !campPosts.some(p=>p.choices.some(c=>'camp:'+p.id+':'+c.id===s.receiptCard))) return false;
  if (!isObject(s) || s.schema !== 1 || !integers(s.act,chapter.stops.length-1) || !integers(s.version) ||
      !integers(s.time) || !integers(s.seed, 0xffffffff) || typeof s.paused !== 'boolean' ||
      !['scene','events','ending','death'].includes(s.phase) || typeof s.career !== 'string' || typeof s.faction !== 'string') return false;
  if (!Object.values(resourceMap).every(([field, maximum]) => integers(s[field], maximum))) return false;
  if (!['flags','facts','rumors','inventory','visited'].every(key => strings(s[key]) && new Set(s[key]).size === s[key].length) ||
      !s.inventory.every(id => itemById.has(id)) || !s.visited.every(id => eventById.has(id))) return false;
  if (!isObject(s.itemOrigins) || Object.keys(s.itemOrigins).length !== s.inventory.length || !s.inventory.every(id => {
    const origin = s.itemOrigins[id];
    return isObject(origin) && origin.owner === 'player' && eventById.has(origin.eventId) && integers(origin.time);
  })) return false;
  if (!isObject(s.advisors) || Object.keys(s.advisors).length !== npcs.length || !npcs.every(n => {
    const p = s.advisors[n.id];
    return isObject(p) && ['met','hired','alive'].every(k => typeof p[k] === 'boolean') && (!p.hired || (p.alive && p.met)) &&
      [p.trust,p.competence,p.loyalty].every(n => integers(n,100)) &&
      (p.office === null || (p.hired && officeNames(n).includes(p.office))) && strings(p.knowledge) &&
      Array.isArray(p.memory) && p.memory.every(m => isObject(m) && typeof m.text === 'string' && typeof m.id === 'string');
  })) return false;
  const offices = Object.values(s.advisors).map(p => p.office).filter(Boolean);
  if (new Set(offices).size !== offices.length) return false;
  if (!isObject(s.promises) || !Object.entries(s.promises).every(([id,p]) => isObject(p) && p.id === id &&
    typeof p.kept === 'boolean' && typeof p.recalled === 'boolean' && integers(p.givenAt) && npcById.has(p.npcId))) return false;
  if (!Array.isArray(s.documents) || !s.documents.every(d => isObject(d) && typeof d.title === 'string' && typeof d.text === 'string') ||
      !Array.isArray(s.journal) || !s.journal.every(j => isObject(j) && typeof j.id === 'string' && typeof j.title === 'string' &&
      typeof j.text === 'string' && integers(j.time) &&
      (j.resourceChanges===undefined || (Array.isArray(j.resourceChanges) && j.resourceChanges.length<=ledgerResources.length &&
        j.resourceChanges.every(change=>isObject(change) && ledgerResources.includes(change.key) &&
          integers(change.before) && integers(change.after) && change.before!==change.after))) &&
      (j.compactReceipt===undefined || typeof j.compactReceipt==='boolean') &&
      (j.supportedDecision===undefined || typeof j.supportedDecision==='boolean') &&
      (j.observations===undefined || (j.kind==='decision' && validObservations(j.sceneId,j.observations))))) return false;
  if (s.battle !== null && (!isObject(s.battle) || !Object.hasOwn(orders,s.battle.order) || !enemyOrders(s.battle.order).includes(s.battle.enemyOrder) ||
      !integers(s.battle.loss) || typeof s.battle.success !== 'boolean' || !shortText(s.battle.description,1000) || !Array.isArray(s.battle.positions) ||
      !s.battle.positions.every(p => isObject(p) && integers(p.x, 11) && integers(p.y, 11) && typeof p.name === 'string'))) return false;
  if (s.sceneHook != null && !shortText(s.sceneHook,240)) return false;
  if (s.suggestedEvent != null && (!isObject(s.suggestedEvent) || !eventById.has(s.suggestedEvent.id) ||
    !eventOpen(s,eventById.get(s.suggestedEvent.id)) || !shortText(s.suggestedEvent.hook,240))) return false;
  if (s.conflict != null && (!isObject(s.conflict) || s.conflict.id !== 'wagons' || !shortText(s.conflict.title,100) ||
      !shortText(s.conflict.text,500) || !Array.isArray(s.conflict.sides) || s.conflict.sides.length !== 2 ||
      !['volkov','gromov'].every(id => s.conflict.sides.some(side => isObject(side) && side.id === id && shortText(side.label,100))))) return false;
  if (s.phase === 'scene' ? !eventById.has(s.sceneId) || !eventOpen(s,eventById.get(s.sceneId)) : s.sceneId !== null) return false;
  if (s.phase === 'ending' ? !endingById.has(s.endingId) || (endingById.get(s.endingId).chapter??1)!==s.chapter ||
      !isObject(s.transfer) || s.endingId !== s.transfer.endingId || s.transfer.chapter!==s.chapter :
    s.endingId !== null || s.transfer !== null) return false;
  for(let number=2;number<=s.chapter;number++){
    const prior=chapterFor(number-1);
    const ending=endingById.get(s[chapterFor(number).previousEnding]);
    if(!ending || (ending.chapter??1)!==number-1 || !s.visited.includes(prior.events[0].id))return false;
  }
  if(s.chapter>1 && s.closingFrame!==null &&
    (s.phase!=='ending' || !integers(s.closingFrame,chapter.closing.length-1)))return false;
  return (s.phase === 'death') === (s.hp === 0);
}

const sessions = new WeakMap();

export class StoryGame {
  constructor({storage = null, seed = 1700, guided=false} = {}) {
    let currentRaw = null;
    try { currentRaw = storage?.getItem(storageKey('current')) ?? null; } catch {}
    sessions.set(this, {state: freshState(seed), seed, guided,storage, currentRaw, memorySlots: new Map(), volatile:new Set()});
    this.lastError = '';
    this.storageWarning = '';
  }

  snapshot() { return clone(sessions.get(this).state); }
  beginNextChapter() {
    const s=this.snapshot();
    const next=chapterFor(s.chapter+1);
    if(!next || s.phase!=='ending' || s.receiptCard || s.paused || s.closingFrame!=null)return false;
    return mutate(this,d=>{
      d[next.previousEnding]=d.endingId;
      d.chapter++;d.act=0;d.introFrame=0;d.closingFrame=null;
      d.endingId=null;d.transfer=null;d.battle=null;d.conflict=null;d.suggestedEvent=null;
      d.company.silence=0;d.company.heard={};d.onRoad=false;
      enterScene(d,next.events[0]);
    });
  }
  advanceEpilogue() {
    const s=this.snapshot();
    const closing=chapterFor(s.chapter).closing;
    if(s.phase!=='ending' || s.receiptCard || s.paused || s.closingFrame==null)return false;
    return mutate(this,d=>{d.closingFrame=s.closingFrame+1<closing.length?s.closingFrame+1:null;},false);
  }
  assemble(ids,version) {
    const s=this.snapshot();
    if(s.version!==version || s.visited.length || s.paused || s.introFrame==null || !Array.isArray(ids) || ids.length!==3 || !ids.every((id,i)=>factions[i].pool.includes(id)))return false;
    return mutate(this,d=>{d.company.roster=ids.slice();d.company.source='live';},false);
  }
  consult(i,answer,version,argument=''){
    const s=this.snapshot();
    if(typeof argument!=='string' || (argument!=='' && !shortText(argument,400)))return false;
    if(s.version!==version || s.paused || s.phase!=='scene' || s.onRoad || s.receiptCard || s.introFrame!=null || !factions[i] || (s.company.heard[i] && !argument) ||
      !answer || !shortText(answer.text,councilReplyLimit) || !this.availableChoices().some(c=>c.id===answer.card))return false;
    return mutate(this,d=>{
      d.company.heard[i]={card:answer.card,text:answer.text,source:answer.source==='live'?'live':'author'};
      if(argument)d.company.heard[i].argument=argument.trim();
    },false);
  }
  continueStory({compactTravel=false,carryReceipt=false}={}){
    const s=this.snapshot();
    if(s.paused || (!s.receiptCard && s.phase!=='events'))return false;
    const e=s.phase==='events'?nextEncounter(s,this.availableEvents(),compactTravel):null;
    if(s.phase==='events' && !e)return false;
    const previous=eventById.get(s.visited.at(-1));
    return mutate(this,d=>{
      d.receiptCard=null;delete d.receiptBefore;
      if(e){
        d.onRoad=!compactTravel || previous?.act!==e.act;
        if(carryReceipt && !d.onRoad && s.receiptBefore && !s.receiptCard?.startsWith('camp:')){
          const decision=d.journal.findLast(entry=>entry.kind==='decision');
          if(decision)decision.compactReceipt=true;
        }
        enterScene(d,e);
      }
    },false);
  }
  availableEvents() {
    const s = sessions.get(this).state;
    return playable(s) ? campaignEvents.filter(event => eventOpen(s, event) && event.choices.some(c => choiceOpen(s,c))) : [];
  }
  availableChoices() {
    const s = sessions.get(this).state;
    if (!playable(s) || s.phase !== 'scene' || !eventOpen(s,eventById.get(s.sceneId))) return [];
    return sceneChoices(eventById.get(s.sceneId)).filter(c => choiceOpen(s,c));
  }
  availableOffices(id) { return officeNames(npcById.get(id)).slice(); }
  setIntro(frame) {
    const s=sessions.get(this).state;
    if (s.paused || s.introFrame === null || (frame !== null && !integers(frame,chapterFor(s.chapter).prologue.length-1))) return false;
    return mutate(this,d=>{ d.introFrame=frame; d.introStarted=true; },false);
  }
  tendCamp(postId,choiceId,version) {
    const s=sessions.get(this).state, post=campPosts.find(p=>p.id===postId);
    const c=post?.choices.find(c=>c.id===choiceId);
    const flag='camp:'+s.act+':'+postId;
    if(!c || s.paused || s.phase!=='events' || s.receiptCard || s.version!==version || s.flags.includes(flag))
      return this.reject('Это дело сейчас недоступно.');
    if(s.treasury+(c.money||0)<0 || s.supplies+(c.supplies||0)<0) return this.reject('В обозе не хватает средств на это решение.');
    return mutate(this,d=>{
      d.receiptBefore=visibleLedger(d);
      d.treasury+=c.money||0;
      d.supplies=limit(d.supplies+(c.supplies||0),100);
      d.morale=limit(d.morale+(c.morale||0),100);
      d.reputation=limit(d.reputation+(c.reputation||0),100);
      d.flags.push(flag); spendTime(d,c.time||1);
      journal(d,c.label,c.result,'camp');
      d.receiptCard='camp:'+postId+':'+choiceId;
    });
  }
  arrive() {
    const s=sessions.get(this).state;
    if (!playable(s) || !s.onRoad) return false;
    return mutate(this,d=>{
      const cost=travelRations(d);
      if(cost)spendRations(d,cost);
      d.onRoad=false;
    },false);
  }
  turnPage() {
    const s=sessions.get(this).state;
    if (s.paused || !s.receiptCard) return false;
    return mutate(this,d=>{d.receiptCard=null;delete d.receiptBefore;},false);
  }
  select(id) {
    if(sessions.get(this).guided)return false;
    const scene = this.availableEvents().find(e => e.id === id);
    if (!scene) return this.reject('Событие сейчас недоступно.');
    return mutate(this, s => { s.onRoad=s.trail.at(-1)!==id; enterScene(s,scene); }, false);
  }
  openEvents() {
    if(sessions.get(this).guided)return false;
    const s = sessions.get(this).state;
    if (!playable(s)) return false;
    return mutate(this, d => { d.phase = 'events'; d.sceneId = null; d.sceneHook = null; d.onRoad=false; }, false);
  }
  choose(id, version, proposal = null, observations = []) {
    const state = sessions.get(this).state;
    if(sessions.get(this).guided && (state.introFrame!=null || state.receiptCard || state.onRoad))return false;
    const choice = this.availableChoices().find(c => c.id === id);
    if (!choice || version !== state.version) return this.reject('Решение устарело или недоступно.');
    if(!validObservations(state.sceneId,observations))return this.reject('Эта деталь не относится к текущей сцене.');
    if (proposal && !validProposal(state,eventById.get(state.sceneId),choice,proposal)) return this.reject('Ответ больше не подходит к этой сцене.');
    return mutate(this, s => {
      const event = eventById.get(s.sceneId);
      s.introFrame=null; s.onRoad=false;
      s.receiptCard=choice.id;
      s.receiptBefore=visibleLedger(s);
      fileProposal(s,event,proposal);
      const logId = journal(s, choice.label, choice.result, 'decision');
      const entry=s.journal.at(-1);
      if(observations.length)entry.observations=observations.slice();
      s.visited.push(event.id);
      entitlement(s,event,choice,logId,proposal);
      if(sessions.get(this).guided){
        const pivotal=isCouncilMoment(event.id);
        const consulted=Object.keys(s.company.heard).length>0;
        if(pivotal) factions.forEach((_,i)=>{
          s.company.heard[i] ||= factionDemand(state,event,this.availableChoices(),i);
        });
        if(choice.allies){
          for(const index of choice.allies)s.company.heard[index].card=choice.id;
          journal(s,'Договорённость совета',choice.terms,'council',event.id);
        }
        for(const [i,advice] of Object.entries(s.company.heard)){
          const companion=s.company.roster[i];
          s.advisors[companion].met=true;
          const followed=advice.card===choice.id;
          s.advisors[companion].trust=limit(s.advisors[companion].trust+(followed?3:-1),100);
          const proposed=sceneChoices(event).find(card=>card.id===advice.card)?.label;
          const note=(followed?'Вы прислушались к моему совету: ':'Вы выслушали меня и решили иначе: ')+choice.label+'.'+
            (!followed && proposed?' Я предлагал другой приказ: «'+proposed+'».':'')+
            (advice.argument?' Перед выбором вы сказали: «'+advice.argument+'»':'');
          remember(s,companion,null,note,logId);
        }
        const opinions=Object.entries(s.company.heard);
        const favor=s.company.favor.slice();
        const response=resolveCouncil(s,choice,pivotal,pivotal,consulted);
        for(const [i,advice] of opinions){
          const recommendation=sceneChoices(event).find(card=>card.id===advice.card);
          const change=s.company.favor[i]-favor[i];
          const position=advice.card===choice.id?'Поддержали решение.':'Остались при своём мнении.';
          journal(s,factions[i].name,'Предлагали «'+recommendation.label+'». '+position+
            ' Поддержка '+favor[i]+' → '+s.company.favor[i]+(change===0?' (без перемен).':'.'),'council-position',event.id);
          s.journal.at(-1).supportedDecision=advice.card===choice.id;
          const exchange=state.company.heard[i];
          if(exchange?.argument)s.journal.at(-1).text+=' Вы сказали: «'+exchange.argument+'».';
          if(exchange)s.journal.at(-1).text+=' Советник: «'+exchange.text+'»';
        }
        if(response)journal(s,'Голос полка',response,'council',event.id);
      }
      spendTime(s,choice.time ?? 1);
      accountPromises(s);
      if (s.hp) actOnDuties(s,event,choice.effects || {});
      s.phase = 'events';
      s.sceneId = null;
      s.sceneHook = null;
      if (s.hp === 0) {
        s.phase = 'death';
        journal(s, 'Последняя запись', choice.result, 'death', event.id);
      } else if (choice.effects?.ending) endChapter(s, choice.effects.ending);
      else if (choice.effects?.advance) s.act++;
      if (proposal?.eventId && s.phase === 'events' && eventOpen(s,eventById.get(proposal.eventId))) {
        s.suggestedEvent = {id:proposal.eventId,hook:proposal.hook.trim()};
      }
      entry.resourceChanges=visibleResourceChanges(s.receiptBefore,s);
      clearExpiredScene(s);
    });
  }
  advisor(op, id, office, version) {
    const s = sessions.get(this).state;
    const p = s.advisors[id];
    const profile = npcById.get(id);
    if (!playable(s) || s.version !== version || !p?.met || !p.alive || !profile.office) return this.reject('Советник сейчас недоступен.');
    if (op === 'hire') {
      if (p.hired || p.trust < 25) return this.reject('Советник не принимает предложение.');
    } else if (op === 'appoint') {
      if (!p.hired || !officeNames(profile).includes(office)) return this.reject('Советник не может занять эту должность.');
      if (Object.values(s.advisors).some(person => person.office === office)) return this.reject('Должность занята. Сначала освободите её.');
      if (p.trust < 35) return this.reject('Советник помнит прежние разногласия и отказывается от должности.');
    } else if (op !== 'dismiss' || !p.hired) return this.reject('Распоряжение недоступно.');
    return mutate(this, d => {
      const person = d.advisors[id];
      person.hired = op !== 'dismiss';
      person.office = op === 'appoint' ? office : null;
      if (op === 'dismiss') person.trust = limit(person.trust - 8,100);
      if (op === 'dismiss' && d.conflict?.sides.some(side => side.id === id)) {
        journal(d,d.conflict.title,'С уходом участника спор снят с совета.','conflict');
        d.conflict = null;
      }
      const detail = op === 'hire' ? 'Принял приглашение в совет.' : op === 'dismiss' ? 'Освобождён от обязанностей.' : 'Принял должность «' + office + '».';
      remember(d,id,null,detail,journal(d,profile.name,detail,'advisor'));
      spendTime(d,1);
      clearExpiredScene(d);
    });
  }
  heal(version, item = null) {
    const s = sessions.get(this).state;
    if (s.version !== version || !playable(s) || s.hp >= 5 ||
      (sessions.get(this).guided && (s.phase!=='scene' || s.introFrame!=null || s.onRoad || s.receiptCard)) ||
      (item === null ? s.treasury < 12 : !['linen','salve'].includes(item) || !s.inventory.includes(item))) {
      return this.reject('Лекарь сейчас не может помочь.');
    }
    return mutate(this, d => {
      d.hp++;
      if (item === null) d.treasury -= 12;
      else {
        d.inventory = d.inventory.filter(id => id !== item);
        delete d.itemOrigins[item];
      }
      spendTime(d,2);
      const note = item === null ? 'Лекарь взял плату за перевязку.' : 'На перевязку ушёл ваш запас: ' + itemById.get(item).name + '.';
      journal(d,'Перевязка',note + ' Теперь можно снова держаться в седле.','heal');
      clearExpiredScene(d);
    });
  }
  settleConflict(id, version) {
    const s = sessions.get(this).state;
    if (s.version !== version || !playable(s) || !s.conflict?.sides.some(side => side.id === id)) return this.reject('Совет уже распущен.');
    return mutate(this,d => {
      const loser = id === 'gromov' ? 'volkov' : 'gromov';
      const text = id === 'gromov' ? 'Громов укрывает раненых. Волков заворачивает бумаги в шинель и несёт их сам.' :
        'Волков собирает людей у подвод. Громов остаётся с теми, кого придётся вести пешком.';
      d.advisors[id].trust = limit(d.advisors[id].trust + 5,100);
      d.advisors[loser].trust = limit(d.advisors[loser].trust - 4,100);
      const entry = journal(d,d.conflict.title,text,'conflict');
      for (const side of d.conflict.sides) remember(d,side.id,null,text,entry);
      d.flags.push('wagons:' + id);
      d.conflict = null;
      spendTime(d,1);
      clearExpiredScene(d);
    });
  }
  pause() {
    if (!playable(sessions.get(this).state)) return false;
    return mutate(this,s => { s.paused = true; },false);
  }
  resume() {
    if (!sessions.get(this).state.paused) return false;
    return mutate(this,s => { s.paused = false; },false);
  }
  restart() {
    const session = sessions.get(this);
    const state = freshState(session.guided?crypto.getRandomValues(new Uint32Array(1))[0]:session.seed);
    state.version = session.state.version + 1;
    session.state = state;
    writeSlot(this,'current',state);
    writeSlot(this,'auto',state);
    return true;
  }
  save(slot = 'manual') {
    if (!slots.has(slot)) return false;
    return writeSlot(this,slot,sessions.get(this).state);
  }
  load(slot = 'manual') {
    const saved = readSlot(this,slot);
    if (!saved) return this.reject('Сохранение отсутствует или повреждено.');
    const session = sessions.get(this);
    saved.version = Math.max(session.state.version,saved.version) + 1;
    saved.paused = false;
    session.state = saved;
    writeSlot(this,'current',saved);
    return true;
  }
  hasSave(slot) { return readSlot(this,slot) !== null; }
  reject(message) { this.lastError = message; return false; }
}

function mutate(game, action, checkpoint = true) {
  const session = sessions.get(game);
  if (session.storage && !session.volatile.has('current')) {
    try {
      if ((session.storage.getItem(storageKey('current')) ?? null) !== session.currentRaw) {
        return game.reject('В другой вкладке есть более свежая запись. Перезагрузите страницу, чтобы продолжить с неё.');
      }
    } catch { /* A blocked storage still allows this session to continue in memory. */ }
  }
  const draft = clone(session.state);
  try {
    action(draft);
    draft.version++;
    if (!validSave(draft)) throw new Error();
  } catch {
    return game.reject('Распоряжение не удалось исполнить. Предыдущее состояние сохранено.');
  }
  if (checkpoint) writeSlot(game,'auto',session.state);
  session.state = draft;
  writeSlot(game,'current',draft);
  game.lastError = '';
  return true;
}

function writeSlot(game, slot, state) {
  const session = sessions.get(game);
  const raw = JSON.stringify(state);
  session.memorySlots.set(slot, raw);
  if (session.storage) {
    try {
      session.storage.setItem(storageKey(slot),raw);
      if (slot === 'current') session.currentRaw = raw;
      session.volatile.delete(slot);
      if (!session.volatile.size) game.storageWarning = '';
    } catch {
      session.volatile.add(slot);
      game.storageWarning = 'Хранилище недоступно. Сохранение действует до закрытия игры.';
    }
  }
  return true;
}

function readSlot(game, slot) {
  if (!slots.has(slot)) return null;
  const session = sessions.get(game);
  let raw;
  try {
    if (!session.volatile.has(slot)) {
      try { raw = session.storage?.getItem(storageKey(slot)); } catch {}
    }
    raw ??= session.memorySlots.get(slot);
    if (!raw || raw.length > 2000000) return null;
    const saved = JSON.parse(raw);
    if(saved && !saved.company)saved.company=makeCompany(saved.seed);
    if (saved && !Object.hasOwn(saved,'trail') && Array.isArray(saved.visited)) {
      saved.trail=[...saved.visited];
      if (saved.sceneId && saved.trail.at(-1)!==saved.sceneId) saved.trail.push(saved.sceneId);
      saved.introFrame=saved.sceneId==='satchel' && !saved.visited.length ? 0 : null;
      saved.onRoad=false;
    }
    return validSave(saved) ? saved : null;
  } catch { return null; }
}
