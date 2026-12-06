import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const api = process.env.ECHOES_PLAYWRIGHT
  ? await import(pathToFileURL(process.env.ECHOES_PLAYWRIGHT).href)
  : await import('playwright');
const engine = process.env.ECHOES_ENGINE || 'chromium';
const launch = { headless: process.env.ECHOES_HEADED !== '1' };
if (process.env.ECHOES_CHANNEL) launch.channel = process.env.ECHOES_CHANNEL;
if (process.env.ECHOES_BROWSER) launch.executablePath = process.env.ECHOES_BROWSER;
if (engine === 'chromium') launch.args = ['--enable-webgl', '--enable-unsafe-swiftshader'];
const browser = await api[engine].launch(launch);
const origin = process.env.ECHOES_URL || 'http://127.0.0.1:8080/';
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const phase = (value, timeout = 5000) => page.waitForFunction(phaseName => document.body.dataset.phase === phaseName, value, { timeout });
const control = name => page.getByRole('button', { name, exact: true });
const reading = id => page.locator('[data-resource="' + id + '"]').textContent();
const status = phrase => page.getByText(phrase, { exact: true }).waitFor();
const browserLabel = launch.channel || (launch.executablePath ? 'chrome' : engine);
const shot = name => page.screenshot({ path: join(tmpdir(), 'echoes-' + browserLabel + '-' + name + '.png') });

async function boardClick(x, z, elevation = 0.01) {
  const rect = await page.locator('#map').boundingBox();
  const aspect = rect.width / rect.height;
  const halfHeight = Math.max(7.35, 9.05 / aspect);
  const screenX = (x - z) / Math.SQRT2;
  const screenY = elevation / Math.SQRT2 - (x + z - 11) / 2;
  await page.mouse.click(rect.x + rect.width / 2 + screenX * rect.height / (2 * halfHeight),
    rect.y + rect.height / 2 - screenY * rect.height / (2 * halfHeight));
}

async function checkLayout() {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  for (const button of await page.locator('button:visible').all()) {
    const box = await button.boundingBox();
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1281 && box.y + box.height <= 721,
      'button outside 1280 × 720: ' + await button.textContent());
  }
}

try {
  await page.addInitScript(() => {
    window.callsToTestTransport = 0;
    window.websim = { chat: { completions: { create: async ({ messages }) => {
      window.callsToTestTransport++;
      const context = JSON.parse(messages[1].content);
      if (window.fakeDelay) await new Promise(resolve => setTimeout(resolve, window.fakeDelay));
      if (window.fakeTimeout) return new Promise(() => {});
      if (window.fakeInvalid) return { content: '{invalid' };
      return { content: JSON.stringify({ replies: context.advisors.map(person => ({ speakerId: person.id,
        text: person.id === 'gromov' ? '<img src=x onerror=alert(1)> Сбережём людей.' : 'Выведем отряды и сохраним имущество.',
        actionId: person.id === 'gromov' ? 'BUY' : 'DECLINE', memoryRefs: [] })) }) };
    } } } };
  });
  await page.goto(origin);
  await page.locator('#map canvas').waitFor({ state: 'attached' });
  assert.equal(await page.locator('#map').isVisible(), false);
  await phase('MENU');
  await checkLayout();
  await shot('menu');
  await control('Обучение').click();
  await page.getByRole('dialog').waitFor();
  await control('Закрыть').click();
  await control('Новая игра').click();
  await phase('INTRO');
  await status('1700. Северная война');
  await shot('prologue');
  await control('Далее').click();
  await status('У стен Нарвы');
  await control('Далее').click();
  await status('Поражение');
  await control('Далее').click();
  await status('Утро после Нарвы');
  await control('Войти в лагерь').click();
  await phase('CAMP');
  assert.equal(await page.locator('#map').isVisible(), false);
  assert.deepEqual(await Promise.all(['N', 'F', 'G', 'M'].map(reading)), ['120', '12', '100', '70']);
  assert.equal(await page.getByText('Историческая справка').count(), 1);
  const calculations = await page.evaluate(async () => {
    const { GameState, OrderValidator, Battle } = await import('/src/state.js');
    const repo = new GameState();
    repo.start();
    repo.council();
    const state = repo.snapshot();
    const unit = state.units[0];
    state.resources.G = 19;
    const purchaseBlocked = OrderValidator.effect(state, 'BUY') === null;
    state.resources.G = 20;
    state.officers[0].trust = 98;
    return { purchaseBlocked, power: Battle.strength(unit, 70),
      blockedEncounter: Battle.encounter(unit, 70, 50),
      trust: state.officers[0].trust + OrderValidator.effect(state, 'BUY').trust };
  });
  assert.deepEqual(calculations, { purchaseBlocked: true, power: 34, blockedEncounter: { loss: 7, success: false }, trust: 100 });
  await checkLayout();
  if (engine === 'chromium') {
    await page.bringToFront();
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  }
  await page.evaluate(() => { window.fakeDelay = 3500; });
  await control('Созвать совет').click();
  await status('Ожидаем ответ языковой модели…');

  const otherTab = await context.newPage();
  await otherTab.bringToFront();
  const tabPause = await phase('PAUSED', 750).then(() => true, () => false);
  if (!tabPause) {
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  }
  await phase('PAUSED');
  await page.bringToFront();
  await otherTab.close();
  await page.waitForTimeout(3600);
  assert.equal(await page.locator('[data-speaker]').count(), 0);
  assert.deepEqual(await Promise.all(['N', 'F', 'G', 'M'].map(reading)), ['120', '12', '100', '70']);
  await page.keyboard.press('Escape');
  await phase('COUNCIL');
  await status('ИИ недоступен — резервный режим');
  assert.equal(await page.locator('[data-speaker]').count(), 2);
  await page.evaluate(() => { window.fakeDelay = 0; });
  await control('Повторить запрос').click();
  await status('Реплики языковой модели');
  assert.equal(await page.locator('#map').isVisible(), false);
  assert.equal(await page.locator('[data-speaker="gromov"] .council-line').textContent(), '<img src=x onerror=alert(1)> Сбережём людей.');
  const art = await page.request.get(new URL('assets/narva-paintings.png', origin).href);
  assert.ok(art.ok());
  assert.equal(art.headers()['content-type'], 'image/png');
  assert.equal(await page.locator('.replies img').count(), 0);
  await control('Как сберечь людей?').click();
  assert.match(await page.locator('[data-speaker="gromov"] .followup').textContent(), /завал/);
  assert.equal(await page.evaluate(() => window.callsToTestTransport), 2);
  await checkLayout();
  await shot('council');
  await control('Купить припасы').click();
  await phase('ORDER_REVIEW');
  await control('Отмена').click();
  await phase('COUNCIL');
  assert.equal(await reading('F'), '12');
  await control('Купить припасы').click();
  await control('Подтвердить приказ').evaluate(node => { node.click(); node.click(); });
  await phase('BATTLE');
  await control('Тактическая сцена').click();
  await page.locator('#map canvas').waitFor();
  assert.equal(await reading('F'), '18');
  assert.equal(await reading('G'), '80');
  await checkLayout();
  await boardClick(2, 2);
  assert.equal(await page.locator('[data-unit="line"]').getAttribute('aria-pressed'), 'true');
  await boardClick(3, 3);
  assert.equal(await page.locator('[data-unit="line"] small').textContent(), '40 бойцов · 2 ОД');
  await boardClick(3, 2);
  assert.equal(await page.locator('[data-unit="line"] small').textContent(), '40 бойцов · 1 ОД');
  const endRound = () => control('Завершить раунд').click();
  const step = cell => page.locator('[data-cell="' + cell + '"]').click();
  const select = id => page.locator('[data-unit="' + id + '"]').click();
  await step('3,3');
  await select('reserve');
  await step('3,5');
  await step('4,5');
  await page.keyboard.press('Escape');
  await phase('PAUSED');
  assert.equal(await reading('F'), '18');
  await page.keyboard.press('Escape');
  await phase('BATTLE');
  assert.equal(await page.locator('#round').textContent(), 'Раунд 1 / 6');
  await endRound();
  await control('Дозорный вернулся').click();
  await control('Отметить: Лесная тропа').click();
  await page.locator('.route-note').waitFor();
  await step('4,6');
  await step('5,6');
  await select('line');
  await step('4,3');
  await step('5,3');
  await endRound();
  await step('5,2');
  await step('6,2');
  await select('reserve');
  await step('6,6');
  await step('6,5');
  await endRound();
  await step('7,5');
  await step('8,5');
  await select('line');
  await step('7,2');
  await step('8,2');
  await control('Связной у реки').click();
  await control('Отметить: Старая дорога').click();
  assert.equal(await page.locator('.route-note h3').textContent(), 'Старая дорога');
  await checkLayout();
  await shot('battle');
  const timing = await page.evaluate(async () => {
    const start = performance.now();
    let frames = 0;
    await new Promise(resolve => {
      const sample = time => { frames++; if (time - start >= 1300) resolve(); else requestAnimationFrame(sample); };
      requestAnimationFrame(sample);
    });
    const gl = document.querySelector('#map canvas').getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return { fps: Math.round(1000 * frames / (performance.now() - start)),
      renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) };
  });
  await endRound();
  await step('9,2');
  await select('reserve');
  await step('9,5');
  await phase('RESULT');
  await status('Первый приказ');
  assert.equal(await reading('F'), '7');
  assert.equal(await reading('G'), '110');
  await shot('result');
  await control('Завершить главу').click();
  await phase('END');

  await control('Новая игра').click();
  await control('Пропустить пролог').click();
  await context.setOffline(true);
  await control('Созвать совет').click();
  await status('ИИ недоступен — резервный режим');
  assert.equal(await page.evaluate(() => window.callsToTestTransport), 2);
  assert.equal(await reading('F'), '12');
  await control('Выступить без подготовки').click();
  await control('Подтвердить приказ').click();
  await control('Тактическая сцена').click();
  await endRound();
  assert.equal(await reading('F'), '9');
  await context.setOffline(false);

  await page.keyboard.press('KeyR');
  await control('Повторить главу').click();
  await phase('CAMP');
  await page.evaluate(() => { window.fakeInvalid = true; });
  await control('Созвать совет').click();
  await status('ИИ недоступен — резервный режим');
  assert.equal(await reading('F'), '12');
  await page.evaluate(() => { window.fakeTimeout = true; });
  const before = Date.now();
  await control('Повторить запрос').click();
  await page.getByText('ИИ недоступен — резервный режим', { exact: true }).waitFor({ timeout: 19000 });
  const elapsed = Date.now() - before;
  assert.ok(elapsed >= 14900 && elapsed < 19000);
  assert.equal(await control('Повторить запрос').count(), 0);
  assert.equal(await reading('F'), '12');
  await page.keyboard.press('KeyR');
  await control('Повторить главу').click();
  await phase('CAMP');
  await page.evaluate(() => { delete window.websim; });
  await control('Созвать совет').click();
  await status('ИИ недоступен — резервный режим');
  await control('Выступить без подготовки').click();
  await control('Подтвердить приказ').click();
  await control('Тактическая сцена').click();
  await select('line');
  await step('3,2');
  await endRound();
  await step('4,2');
  await page.locator('#encounter-status').waitFor();
  assert.match(await page.locator('#encounter-status').textContent(), /снято · потери 4/);
  assert.equal(await reading('N'), '116');
  assert.equal(await reading('M'), '73');
  for (let round = 2; round <= 6; round++) await endRound();
  await phase('RESULT');
  await status('Первый приказ');
  assert.equal(await reading('F'), '0');
  assert.equal(await reading('M'), '53');
  assert.match(await page.locator('#panel').textContent(), /Выживший связной доставил первый приказ/);

  await control('Завершить главу').click();
  await control('Новая игра').click();
  await control('Пропустить пролог').click();
  await control('Созвать совет').click();
  await status('ИИ недоступен — резервный режим');
  await control('Выступить без подготовки').click();
  await control('Подтвердить приказ').click();
  await page.locator('#atlas canvas').waitFor();
  assert.equal(await page.locator('#map').isVisible(), false);
  await shot('atlas');
  await control('Приблизить дороги Нарвы').click();
  const onMap = name => page.locator('#atlas').getByRole('button', { name, exact: true });
  assert.equal(await onMap('Амбар у дороги').locator('.marker-duration').textContent(), '1 раунд');
  await onMap('Амбар у дороги').hover();
  assert.equal(await onMap('Амбар у дороги').isVisible(), true);
  await onMap('Амбар у дороги').click();
  await shot('journey-event');
  await page.getByRole('dialog').getByRole('button', { name: /^Купить мешки муки/ }).click();
  assert.equal(await reading('G'), '80');
  assert.equal(await reading('F'), '15');
  assert.equal(await onMap('Старый настил').locator('.marker-duration').textContent(), '1–2 раунда');
  await onMap('Старый настил').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Обойти настил/ }).click();
  assert.equal(await reading('F'), '9');
  await onMap('Место сбора у Яма').click();
  await status('Громов снял рукавицы. «Руки отогреются. Хорошо, что не погнали людей по тому настилу».');
  await page.getByRole('dialog').getByRole('button', { name: /^Собрать полк/ }).click();
  await phase('RESULT');
  assert.equal(await reading('G'), '110');
  assert.equal(await reading('N'), '120');
  await page.getByText(/Маршрут полка —.*Старый настил/).waitFor();
  await control('Завершить главу').click();
  await control('Новая игра').click();
  await control('Пропустить пролог').click();
  await control('Созвать совет').click();
  await status('ИИ недоступен — резервный режим');
  await control('Выступить без подготовки').click();
  await control('Подтвердить приказ').click();
  await control('Приблизить дороги Нарвы').click();
  await page.getByRole('button', { name: /^Устроить привал/ }).click();
  assert.equal(await reading('M'), '78');
  await onMap('Амбар у дороги').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Купить мешки муки/ }).click();
  await onMap('Береговой склад').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Забрать уцелевшие мешки/ }).click();
  assert.equal(await onMap('Место сбора у Яма').count(), 0);
  await page.getByRole('button', { name: /^Разведать путь к Яму/ }).click();
  await shot('atlas-roads');
  await onMap('Место сбора у Яма').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Собрать полк/ }).click();
  await phase('RESULT');
  assert.equal(await reading('F'), '9');
  for (const path of ['assets/prologue.png', 'assets/journey-events.png']) {
    assert.ok((await page.request.get(new URL(path, origin).href)).ok());
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ engine, browser: browser.version(), viewport: '1280×720',
    timeoutMs: elapsed, ...timing, focusLoss: tabPause ? 'tab switch' : 'synthetic blur', result: 'PASS', realWebSimCalls: 0 }));
} catch (error) {
  await shot('failure').catch(() => {});
  throw error;
} finally {
  await browser.close();
}
