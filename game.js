import { GameState, Battle, OrderValidator, actions } from './src/state.js';
import { AIService } from './src/ai.js';
import { MAX_ROUNDS, scene, key, fieldReports, routes } from './src/campaign.js';
import { prologue, stops, stopKinds, availableStops, travelTimeLabel } from './src/journey.js';
import { Atlas } from './src/atlas.js';

const game = new GameState();
const ai = new AIService();
const byId = id => document.getElementById(id);
const panel = byId('panel');
const dialog = byId('dialog');
const labels = { N: 'Численность', F: 'Припасы', G: 'Казна', M: 'Мораль' };
let renderer;
let selected = null;
let council = null;
let encounterTimer;
let question = null;
let introStep = null;
const atlas = new Atlas(byId('atlas'), openStop);

const officerQuestions = {
  gromov: [
    ['Как сберечь людей?', 'У вымотанных людей каждый переход на счету. Не тратьте их силы на завал, если его можно обойти.'],
    ['Зачем тратить казну?', 'Каждый полный раунд съест часть запасов. Если кошель пуст, лучше дать людям перед дорогой согреться.']
  ],
  volkov: [
    ['Что важнее имущества?', 'У выхода я смогу собрать людей и сверить ведомость. Два отряда должны оказаться там до конца шестого раунда.'],
    ['Где искать выход?', 'На карте три отметки. Выбирайте выходы по положению отрядов и не сводите всех на одну дорогу.']
  ]
};

function painting(name, description, variant = '') {
  const art = element('div', undefined, 'painting art-' + name + ' ' + variant);
  art.setAttribute('role', 'img');
  art.setAttribute('aria-label', description);
  return art;
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(label, click, variant = 'outline') {
  const control = element('button', label, variant);
  control.type = 'button';
  control.addEventListener('click', click);
  return control;
}

function transition(didChange) {
  if (didChange) render();
}

function clearAttempt(action) {
  if (!action()) return;
  ai.cancel();
  selected = null;
  council = null;
  question = null;
  introStep = null;
  render();
}

function startWithPrologue() {
  if (!game.start()) return;
  ai.cancel();
  selected = null;
  council = null;
  question = null;
  introStep = 0;
  atlas.frame(false);
  render();
}

function controls(...buttons) {
  const row = element('div', undefined, 'controls');
  row.append(...buttons);
  return row;
}

function showDialog(title, body) {
  if (dialog.open) dialog.close();
  const heading = element('h2', title);
  heading.id = 'dialog-title';
  dialog.replaceChildren(heading, ...body);
  dialog.showModal();
}

function help() {
  const steps = element('ol');
  for (const line of [
    'Проверьте состояние полка. В лагере откройте совет, выберите решение, изучите его последствия и подтвердите приказ.',
    'На карте Балтики приблизьте дороги Нарвы. Выберите место на карте или в списке. Прочтите донесение и решите, как поступить.',
    'Каждый переход расходует снабжение. Проведите полк к месту сбора за шесть раундов.',
    'Если выбрали тактическую сцену, двигайте отряды по соседним клеткам. Соседняя зелёная клетка стоит 1 ОД, столкновение стоит 2 ОД. Два отряда должны дойти до выходов ↑.',
    'Колесо мыши изменяет масштаб. H открывает справку, Esc ставит игру на паузу или возобновляет её, R предлагает повтор главы.'
  ]) steps.append(element('li', line));
  showDialog('Полевое наставление', [steps, button('Закрыть', () => dialog.close(), 'primary')]);
}

function restart() {
  if (game.snapshot().phase === 'MENU') return;
  showDialog('Повторить Нарву?', [
    element('p', 'Полк, ресурсы и журнал вернутся к состоянию на начало главы.'),
    controls(button('Повторить главу', () => {
      dialog.close();
      clearAttempt(() => game.restart());
    }, 'primary'), button('Отмена', () => dialog.close()))
  ]);
}

function select(id) {
  selected = selected === id ? null : id;
  render();
}

function act(x, y) {
  const s = game.snapshot();
  if (s.phase !== 'BATTLE' || dialog.open) return;
  const unit = s.units.find(item => item.n && !item.exited && item.x === x && item.y === y);
  if (unit) {
    select(unit.id);
    return;
  }
  if (!selected || !game.act(selected, x, y)) return;
  const current = game.snapshot().units.find(item => item.id === selected);
  if (!current.n || current.exited) selected = null;
  render();
  const newState = game.snapshot();
  const latest = newState.journal[newState.journal.length - 1];
  if (newState.phase === 'BATTLE' && latest?.actionId === 'ENCOUNTER') {
    const indicator = byId('encounter-status');
    indicator.textContent = latest.outcome;
    indicator.hidden = false;
    clearTimeout(encounterTimer);
    encounterTimer = setTimeout(() => { indicator.hidden = true; }, 3200);
  }
}

async function requestCouncil(retry = false) {
  const state = game.snapshot();
  if (state.phase !== 'COUNCIL' || council?.loading || (retry && council?.retried)) return;
  const request = { loading: true, retried: retry || !!council?.retried, result: null };
  council = request;
  const current = () => {
    const now = game.snapshot();
    return council === request && now.revision === state.revision && now.runId === state.runId && now.phase === 'COUNCIL';
  };
  render();
  const result = await ai.council(state, current);
  if (result && current()) {
    request.loading = false;
    request.result = result;
    render(true);
  }
}

function useFallback(reason) {
  ai.cancel();
  council = { loading: false, retried: !!council?.retried, result: ai.fallback(game.snapshot(), reason) };
}

function pause() {
  if (introStep !== null) return;
  if (!game.pause()) return;
  if (dialog.open && dialog.classList.contains('event-dialog')) dialog.close();
  ai.cancel();
  render();
}

function renderPrologue() {
  const slide = prologue[introStep];
  panel.append(painting(slide.art, slide.title + ', живопись на холсте', 'wide-painting'));
  const copy = element('div', undefined, 'prologue-copy');
  const timeline = element('ol', undefined, 'timeline');
  for (const [index, chapter] of prologue.entries()) {
    const item = element('li', chapter.date);
    if (introStep === index) item.setAttribute('aria-current', 'step');
    timeline.append(item);
  }
  const heading = element('h1', slide.title);
  heading.id = 'screen-title';
  const jump = step => { introStep = step; render(true); };
  const finish = () => jump(null);
  const row = controls(
    button('Назад', () => jump(introStep - 1)),
    introStep === prologue.length - 1 ? button('Войти в лагерь', finish, 'primary') :
      button('Далее', () => jump(introStep + 1), 'primary'),
    button('Пропустить пролог', finish)
  );
  row.firstElementChild.disabled = introStep === 0;
  copy.append(timeline, heading, element('p', slide.text), row);
  panel.append(copy);
}

function openStop(id) {
  const s = game.snapshot();
  if (s.phase !== 'BATTLE' || s.mode === 'tactical' || !availableStops(s.journey).includes(id)) return;
  const stop = stops[id];
  const choices = element('div', undefined, 'event-choices');
  for (const choice of stop.choices) {
    const option = button('', () => {
      if (!game.visit(id, choice.id, s.revision)) return;
      dialog.close();
      render();
    }, 'outline event-choice');
    const cost = choice.order ? OrderValidator.effect(s, choice.order) : null;
    const unit = s.units.find(item => item.id === 'line' && item.n > 0);
    const forecast = choice.encounter && unit ? Battle.encounter(unit, s.resources.M, choice.encounter) : null;
    option.disabled = !!((choice.order && !cost) || (choice.encounter && !unit));
    const numbers = cost ? Object.entries(cost).filter(([key]) => key !== 'ration')
      .map(([key, value]) => (labels[key] || 'Доверие Громова') + ' ' + (value > 0 ? '+' : '') + value).join(' · ') : '';
    option.append(element('strong', choice.title), element('small', choice.note));
    if (numbers || choice.supply) option.append(element('small', numbers || 'Припасы +' + choice.supply));
    if (forecast) option.append(element('small', 'Потери ' + forecast.loss +
      (forecast.success ? ' · путь будет открыт' : ' · путь останется перекрыт')));
    if (option.disabled) option.append(element('small', 'Условия для решения не выполнены.'));
    choices.append(option);
  }
  const body = [painting(stop.art, stop.name + ', живопись на холсте', 'wide-painting'), element('p', stop.text)];
  if (s.journey.at === 'depot' && id === 'post') {
    body.push(element('p', 'Дорога от склада к посту идёт в обход берега. Переход займёт два раунда.'));
  }
  if (id === 'muster') {
    const { decisions } = s.journey;
    const tookTime = decisions.some(item => item.choiceId === 'bypass');
    const cleared = decisions.some(item => item.choiceId === 'clear');
    const helped = decisions.some(item => item.stopId === 'patrol' && item.choiceId === 'rest');
    if (tookTime) body.push(element('blockquote', 'Громов снял рукавицы. «Руки отогреются. Хорошо, что не погнали людей по тому настилу».'));
    else if (cleared) body.push(element('blockquote', 'Волков открыл ведомость. «Прежде всего впишем тех, кого вынесли от настила».'));
    if (helped) body.push(element('p', 'Один из согретых на привале дозорных помогает писарю разобрать имена.'));
  }
  body.push(choices, button('Вернуться к карте', () => dialog.close()));
  showDialog(stop.name, body);
  dialog.classList.add('event-dialog');
}

function renderJourney(s) {
  const tools = byId('atlas-tools');
  tools.hidden = false;
  tools.replaceChildren(button('Обзор Балтики', () => atlas.frame(false), 'quiet'),
    button('Дороги Нарвы', () => atlas.frame(true), 'quiet'),
    button('−', () => atlas.scale(.8), 'quiet'), button('+', () => atlas.scale(1.25), 'quiet'));
  atlas.update(s);
  const side = byId('objectives');
  side.replaceChildren(element('h2', 'Дорога к Яму'));
  const status = element('article', undefined, 'card');
  status.append(element('h3', stops[s.journey.at].name),
    element('p', 'Раунд ' + s.round + ' / ' + MAX_ROUNDS),
    element('small', 'Каждый переход расходует снабжение. Места событий и путь полка вымышлены.'));
  side.append(status, element('h2', 'Куда идти'));
  for (const id of availableStops(s.journey)) {
    const item = button(stops[id].name, () => openStop(id), 'quiet field-report');
    item.append(element('small', stopKinds[id][1] + ' · ' + travelTimeLabel(s.journey.at, id), 'route-kind'));
    item.addEventListener('pointerenter', () => atlas.preview(id));
    item.addEventListener('pointerleave', () => atlas.preview(null));
    item.addEventListener('focus', () => atlas.preview(id));
    item.addEventListener('blur', () => atlas.preview(null));
    side.append(item);
  }
  const { at, scouted, rested } = s.journey;
  const operations = [];
  if (at === 'depot' && !scouted.includes(at)) operations.push(['scout', 'Разведать путь к Яму', '1 раунд · откроет прямую дорогу']);
  if (['narva', 'barn', 'post'].includes(at) && !rested.includes(at)) {
    operations.push(['rest', 'Устроить привал', '1 раунд · припасы −2 · мораль до +8']);
  }
  for (const [id, name, description] of operations) {
    const operation = button('', () => transition(game.prepareRoute(id, s.revision)), 'quiet atlas-operation');
    operation.append(element('strong', name), element('small', description, 'route-kind'));
    operation.disabled = s.round >= MAX_ROUNDS || (id === 'rest' && s.resources.F < 2);
    tools.append(operation);
  }
  if (!s.mode) side.append(button('Тактическая сцена', () => transition(game.chooseTactical()), 'quiet'));
  const legend = element('ul', undefined, 'road-legend');
  for (const [tone, label] of [['open', 'Можно пройти'], ['traveled', 'Пройдено'], ['blocked', 'Нужна разведка']]) {
    legend.append(element('li', label, tone));
  }
  side.append(legend, element('p', 'Границы владений на обзоре показаны приблизительно.', 'atlas-note'));
  if (s.journal.length) {
    const log = element('details');
    log.append(element('summary', 'Походный журнал'));
    const rows = element('ol', undefined, 'journal');
    for (const item of s.journal.slice().reverse()) rows.append(element('li', item.outcome));
    log.append(rows);
    side.append(log);
  }
}

function resume() {
  if (!game.resume()) return;
  if (game.snapshot().phase === 'COUNCIL' && council?.loading) useFallback('paused');
  render();
}

function summary(state) {
  const fragment = document.createDocumentFragment();
  for (const [id, label] of Object.entries(labels)) {
    const block = element('div', undefined, 'resource');
    const value = element('strong', String(state.resources[id]));
    value.dataset.resource = id;
    block.append(element('span', label), value);
    fragment.append(block);
  }
  return fragment;
}

function renderSides(state) {
  const regiment = byId('regiment');
  const objectives = byId('objectives');
  const battle = state.phase === 'BATTLE';
  const oldJournal = objectives.querySelector('details');
  const journalOpen = oldJournal ? oldJournal.open : true;
  regiment.replaceChildren(element('h2', 'Отряды'));
  for (const unit of state.units) {
    const control = button('', () => select(unit.id), 'card unit');
    control.dataset.unit = unit.id;
    control.disabled = !battle || !unit.n || !!unit.exited;
    control.setAttribute('aria-pressed', String(selected === unit.id && battle));
    control.append(element('b', unit.symbol), element('strong', unit.name), element('small',
      unit.n + ' бойцов · ' + (unit.exited ? 'у выхода' : unit.n ? unit.ap + ' ОД' : 'выбыл')));
    regiment.append(control);
  }
  const officers = element('details');
  officers.open = regiment.dataset.officers !== 'closed';
  officers.addEventListener('toggle', () => { regiment.dataset.officers = officers.open ? 'open' : 'closed'; });
  officers.append(element('summary', 'Советники'));
  for (const officer of state.officers) {
    const card = element('article', undefined, 'card');
    const attitude = officer.trust < 25 ? 'конфликт' : officer.trust < 60 ? 'настороженность' : 'поддержка';
    card.append(element('h3', officer.name), element('small', officer.role + ' · ' + (officer.alive ? 'в строю' : 'погиб')),
      element('small', officer.character), element('small', 'Цель — ' + officer.goal.toLowerCase()),
      element('small', 'Доверие ' + officer.trust + ' · ' + attitude));
    const memory = state.journal.filter(event => event.actorIds.includes(officer.id));
    if (memory.length) card.append(element('small', 'Записей памяти — ' + memory.length));
    officers.append(card);
  }
  regiment.append(officers);
  objectives.replaceChildren(element('h2', 'Задача главы'));
  const task = element('article', undefined, 'card');
  task.append(element('h3', 'Вывести полк'), element('p', 'Выведите два отряда к клеткам ↑ за шесть раундов.'),
    element('small', 'У выхода: ' + state.units.filter(item => item.exited).length + ' из 2'));
  objectives.append(task);
  if (battle) {
    const route = routes.find(item => item.id === state.route);
    if (route) {
      const note = element('article', undefined, 'card route-note');
      note.append(element('h3', route.name), element('p', route.description));
      objectives.append(note);
    }
    for (const report of fieldReports.filter(item => item.round <= state.round && !state.readReports.includes(item.id))) {
      objectives.append(button(report.title, () => openReport(report), 'quiet field-report'));
    }
  }
  const journal = element('details');
  journal.open = journalOpen;
  journal.append(element('summary', 'Журнал'));
  if (!state.journal.length) journal.append(element('p', 'Полк ещё в лагере.'));
  else {
    const list = element('ol', undefined, 'journal');
    for (const item of state.journal.slice().reverse()) list.append(element('li', item.outcome));
    journal.append(list);
  }
  if (battle) {
    const options = Battle.options(state, selected);
    const mapActions = element('section');
    mapActions.append(element('h2', 'Действия отряда'));
    if (!options.length) mapActions.append(element('p', selected ? 'Нет доступных действий.' : 'Выберите отряд.'));
    for (const { x, y, type } of options) {
      const title = type === 'MOVE' ? 'Перейти' : 'Столкновение';
      const click = button(title + ' · ' + (x + 1) + ' / ' + (y + 1) + (type === 'MOVE' ? ' · 1 ОД' : ' · 2 ОД'), () => act(x, y), 'quiet map-action');
      click.setAttribute('data-cell', key(x, y));
      if (type === 'ENCOUNTER') {
        const opponent = state.obstacles[key(x, y)];
        const unit = state.units.find(item => item.id === selected);
        const forecast = Battle.encounter(unit, state.resources.M, opponent.q);
        click.append(element('small', opponent.name + ' · потери ' + forecast.loss +
          (forecast.success ? ' · снимет препятствие' : ' · препятствие останется'), 'action-forecast'));
      }
      mapActions.append(click);
    }
    objectives.append(mapActions);
  }
  objectives.append(journal);
}

function openReport(report) {
  const resolve = route => {
    dialog.close();
    transition(game.readReport(report.id, route));
  };
  const choices = routes.map(route => button('Отметить: ' + route.name, () => resolve(route.id)));
  showDialog(report.title, [
    painting(report.art, 'Зимний пейзаж под Нарвой, масло на холсте', 'scene-art'),
    element('p', report.text),
    element('p', 'Отметка выделит выход на карте и добавит подсказку к задаче.'),
    controls(...choices, button('Продолжить без отметки', () => resolve(null)))
  ]);
}

function title(text, kicker) {
  const heading = element('h1', text);
  heading.id = 'screen-title';
  panel.append(element('div', kicker, 'eyebrow'), heading);
}

function renderCouncil(state) {
  title('Военный совет', 'Лагерь под Нарвой');
  if (council?.loading) {
    const status = element('p', 'Ожидаем ответ языковой модели…', 'status');
    status.setAttribute('role', 'status');
    panel.append(status, button('Перейти к резервному совету', () => {
      useFallback('manual');
      render();
    }));
    return;
  }
  if (council?.result) {
    const { mode, replies } = council.result;
    const status = element('p', mode === 'live' ? 'Реплики языковой модели' :
      mode === 'empty' ? 'Советников нет. Выберите приказ самостоятельно.' : 'ИИ недоступен — резервный режим', 'status');
    status.setAttribute('role', 'status');
    panel.append(status);
    const list = element('div', undefined, 'replies');
    for (const reply of replies) {
      const speaker = state.officers.find(person => person.id === reply.speakerId);
      const article = element('article', undefined, 'reply');
      article.dataset.speaker = reply.speakerId;
      const speech = element('div');
      speech.append(element('strong', speaker.name), element('p', reply.text, 'council-line'));
      const followups = controls(...officerQuestions[speaker.id].map(([label, text]) =>
        button(label, () => {
          question = { speakerId: speaker.id, text };
          const answer = article.querySelector('.followup');
          answer.textContent = text;
          answer.hidden = false;
        }, 'outline question')));
      const answer = element('p', question?.speakerId === speaker.id ? question.text : '', 'followup');
      answer.hidden = !answer.textContent;
      answer.setAttribute('aria-live', 'polite');
      speech.append(followups, answer);
      if (reply.actionId !== 'NONE') {
        speech.append(button('Обдумать: ' + actions[reply.actionId].name.toLowerCase(),
          () => transition(game.review(reply.actionId)), 'outline suggestion'));
      }
      article.append(painting(speaker.id, speaker.name + ', портрет маслом'), speech);
      list.append(article);
    }
    panel.append(list);
    if (mode === 'fallback' && !council.retried) panel.append(button('Повторить запрос', () => requestCouncil(true)));
  }
  const choices = element('div', undefined, 'order');
  const allowed = OrderValidator.available(state);
  for (const [id, action] of Object.entries(actions)) {
    const pick = button(action.name, () => transition(game.review(id)));
    pick.dataset.action = id;
    pick.disabled = !allowed.includes(id);
    if (pick.disabled) pick.append(element('small', id === 'BUY' ? ' · недостаточно казны' : ' · недостаточно припасов'));
    choices.append(pick);
  }
  panel.append(choices);
}

function effects(order) {
  const names = { F: 'Припасы', G: 'Казна', M: 'Мораль', trust: 'Доверие Громова' };
  const list = element('ul');
  for (const [id, label] of Object.entries(names)) {
    if (order.effect[id] !== undefined) {
      const delta = order.effect[id];
      list.append(element('li', label + ' ' + (delta > 0 ? '+' : '') + delta));
    }
  }
  if (order.effect.ration) list.append(element('li', 'Расход первого раунда −1, минимум 1.'));
  if (!list.childElementCount) list.append(element('li', 'Ресурсы и доверие без изменений.'));
  return list;
}

function render(keepFocus = false) {
  const s = game.snapshot();
  const previous = document.body.dataset.phase;
  const focus = document.activeElement;
  const phase = introStep === null ? s.phase : 'INTRO';
  const journeyView = s.phase === 'BATTLE' && s.mode !== 'tactical';
  const tacticalView = s.phase === 'BATTLE' && s.mode === 'tactical';
  document.body.dataset.phase = phase;
  document.body.classList.toggle('journey-view', journeyView);
  byId('atlas').hidden = !journeyView;
  byId('atlas-tools').hidden = !journeyView;
  byId('map').hidden = !tacticalView;
  byId('map-error').hidden = !tacticalView || !byId('map-error').textContent;
  renderer?.renderState(s, selected);
  const inCampaign = !['MENU', 'INTRO', 'END'].includes(phase);
  for (const id of ['regiment', 'objectives', 'resources']) byId(id).hidden = !inCampaign;
  const resources = byId('resources');
  resources.replaceChildren();
  if (inCampaign) {
    const chapter = element('div', undefined, 'resource');
    chapter.append(element('span', 'Глава'), element('strong', '1 · Нарва'));
    resources.append(chapter, summary(s));
    if (journeyView) renderJourney(s);
    else renderSides(s);
  }
  const battleTools = byId('battle-tools');
  if (s.phase !== 'BATTLE') byId('encounter-status').hidden = true;
  battleTools.hidden = s.phase !== 'BATTLE' || journeyView;
  battleTools.replaceChildren();
  panel.hidden = s.phase === 'BATTLE';
  panel.replaceChildren();
  if (phase === 'INTRO') {
    renderPrologue();
  } else if (s.phase === 'MENU') {
    title('Эхо павших', 'Северная война · 1700');
    panel.append(element('p', 'Государев приказ', 'subtitle'),
      element('p', 'После поражения под Нарвой младшему офицеру предстоит вывести остатки полка.'),
      element('p', 'Ваши приказы обрабатываются языковой моделью. Не вводите личные данные', 'notice'),
      controls(button('Новая игра', startWithPrologue, 'primary'), button('Обучение', help)));
  } else if (s.phase === 'CAMP') {
    title('После Нарвы', 'Глава 1 · лагерь');
    panel.append(painting('landscape', 'Крепость и река под снегом, масло на холсте', 'scene-art'));
    panel.append(element('p', 'Люди собрались у погасших костров. Из трёх отрядов предстоит вывести хотя бы два. Громов и Волков ждут вашего решения.'),
      element('p', 'Вымышленный полк', 'eyebrow'));
    const historical = element('section', undefined, 'historical');
    const source = element('a', 'Royal Collection Trust');
    source.href = scene.source;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    historical.append(element('strong', 'Историческая справка'), element('p', scene.history), source);
    panel.append(historical, controls(button('Созвать совет', () => {
      if (game.council()) requestCouncil();
    }, 'primary'), button('Как играть', help)));
  } else if (s.phase === 'COUNCIL') {
    renderCouncil(s);
  } else if (s.phase === 'ORDER_REVIEW') {
    const order = s.order;
    title(actions[order.actionId].name, 'Подтверждение приказа');
    panel.append(painting(order.actionId === 'DECLINE' ? 'volkov' : 'gromov', 'Лагерь перед выступлением', 'scene-art'),
      element('p', actions[order.actionId].hint), effects(order),
      controls(button('Подтвердить приказ', () => transition(game.confirm(order.id)), 'primary'),
        button('Отмена', () => transition(game.cancel()))));
  } else if (s.phase === 'BATTLE' && !journeyView) {
    const round = element('strong', 'Раунд ' + s.round + ' / ' + MAX_ROUNDS);
    round.id = 'round';
    battleTools.append(round, button('Завершить раунд', () => transition(game.endRound(s.revision)), 'primary'));
  } else if (s.phase === 'PAUSED') {
    title('Пауза', 'Нарва');
    panel.append(element('p', 'Возобновите игру, когда будете готовы.'),
      controls(button('Возобновить', resume, 'primary'), button('Повторить главу', restart)));
  } else if (s.phase === 'RESULT') {
    title(s.result.success ? 'Полк вышел из-под Нарвы' : 'Выход не удержали', 'Итоги главы');
    panel.append(painting('crossing', 'Переход через зимнюю низину, масло на холсте', 'scene-art'));
    const outcome = s.mode === 'journey'
      ? (s.result.success ? 'Полк дошёл до места сбора у Яма. Связной передал приказ командира. Награда — 30 казны и 4 припаса.' :
        'Полк не дошёл до места сбора в срок. Выживший связной доставил первый приказ.')
      : (s.result.success ? 'Два отряда достигли выхода. У дороги нашли приказ командира. Награда — 30 казны и 4 припаса.' :
        'К сроку у выхода было меньше двух отрядов. Выживший связной доставил первый приказ.');
    panel.append(element('p', outcome),
      element('p', 'Выжившие — ' + s.resources.N + ' · мораль — ' + s.resources.M + ' · опыт — ' + s.xp),
      element('p', s.officers.map(person => person.name + ' · доверие ' + person.trust).join(' / ')),
      element('h2', 'Первый приказ'), element('blockquote', s.result.evidence),
      controls(button('Завершить главу', () => transition(game.end()), 'primary'), button('Повторить главу', restart)));
    if (s.mode === 'journey') {
      const route = s.journey.visited.map(id => stops[id].name).join(' → ');
      panel.insertBefore(element('p', 'Маршрут полка — ' + route), panel.querySelector('h2'));
    }
  } else if (s.phase === 'END') {
    title(s.resources.N ? 'Глава завершена' : 'Полк выбыл', 'Нарва · 1700');
    panel.append(painting('crossing', 'Переход через зимнюю низину, масло на холсте', 'scene-art'));
    panel.append(element('p', s.resources.N ? 'Здесь заканчивается первая итерация. Первый приказ сохранён в итогах главы до нового прохождения.' :
      'Кампания завершилась поражением.'));
    if (s.result.evidence) panel.append(element('blockquote', s.result.evidence));
    panel.append(controls(button('Новая игра', startWithPrologue, 'primary')));
  }
  if (previous !== phase || (keepFocus && focus && !focus.isConnected)) {
    const target = panel.hidden ? (journeyView ? byId('objectives').querySelector('button') : battleTools.querySelector('button')) : panel.querySelector('h1');
    if (target) {
      if (target.tagName === 'H1') target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  }
}

byId('help').addEventListener('click', help);
dialog.addEventListener('close', () => dialog.classList.remove('event-dialog'));
document.addEventListener('keydown', event => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
      event.target.matches?.('input, textarea, select, [contenteditable]') || dialog.open) return;
  const code = event.code;
  if (introStep !== null) {
    if (code === 'ArrowLeft' && introStep > 0) { introStep--; render(true); }
    if (code === 'ArrowRight') {
      introStep = introStep < prologue.length - 1 ? introStep + 1 : null;
      render(true);
    }
    if (code === 'KeyH') help();
    return;
  }
  if (code === 'Escape') game.snapshot().phase === 'PAUSED' ? resume() : pause();
  if (code === 'KeyH') help();
  if (code === 'KeyR') restart();
});
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

render();
import('./src/renderer.js').then(({ Renderer }) => {
  renderer = new Renderer(byId('map'), act, game.snapshot());
  renderer.renderState(game.snapshot(), selected);
}).catch(() => {
  const message = byId('map-error');
  message.textContent = 'Карта не загрузилась. Проверьте WebGL 2.0 и доступ к CDN. Управление доступно через карточки и список действий.';
  message.hidden = byId('map').hidden;
});
