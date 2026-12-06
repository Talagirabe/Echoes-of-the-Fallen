export const SIZE = 12;
export const MAX_ROUNDS = 6;
export const exits = ['9,2', '9,5', '9,8'];
export const routes = [
  { id: 'north', exit: '9,2', name: 'Лесная тропа', description: 'На лесной тропе лежит завал. С юга его можно обойти через четвёртый ряд.' },
  { id: 'center', exit: '9,5', name: 'Старая дорога', description: 'На старой дороге замечен дозор. Свободные клетки южнее дороги позволяют пройти мимо него.' },
  { id: 'south', exit: '9,8', name: 'Путь вдоль реки', description: 'Южную дорогу загородил обоз. Доступные соседние клетки покажут, где отряд может свернуть.' }
];
export const fieldReports = [
  { id: 'scout', round: 2, title: 'Дозорный вернулся', art: 'crossing', text: 'Он стряхнул снег с рукавов и начертил на доске три дороги. Какую отметить первой?' },
  { id: 'runner', round: 4, title: 'Связной у реки', art: 'landscape', text: 'Связной может указать место сбора. Покажите ему выход, к которому сейчас ведёте людей.' }
];
export const key = (x, y) => x + ',' + y;
export const scene = Object.freeze({
  chapterId: 1,
  year: 1700,
  seed: 1700,
  title: 'Нарва',
  history: '30 ноября 1700 года по новому стилю шведская армия Карла XII одержала победу над русскими войсками под Нарвой.',
  source: 'https://col-militarymaps-frontend.rct.uk/other-18th/19th-century-conflicts/plan-of-ivangorod-and-narva-1700-59deg2218n-28deg1259e-narva-ida-virumaa-0',
  evidence: 'Удерживать позицию до особого распоряжения. Людей с рубежа без приказа не снимать.',
  obstacles: {
    '4,2': { name: 'Завал у дороги', q: 30 },
    '5,5': { name: 'Условный шведский дозор', q: 50 },
    '5,8': { name: 'Брошенный обоз', q: 25 },
    '3,0': { name: 'Камни' }, '4,1': { name: 'Ельник' },
    '4,4': { name: 'Камни' }, '6,3': { name: 'Ельник' },
    '7,6': { name: 'Камни' }, '5,9': { name: 'Ельник' },
    '6,10': { name: 'Ельник' }, '8,7': { name: 'Камни' },
    '11,0': { name: 'Ельник' }, '10,11': { name: 'Камни' },
    '1,1': { name: 'Укрытие' }, '1,7': { name: 'Укрытие' },
    '2,0': { name: 'Ельник' }, '5,0': { name: 'Ельник' },
    '6,0': { name: 'Камни' }, '7,3': { name: 'Ельник' },
    '8,3': { name: 'Ельник' }, '10,6': { name: 'Ельник' },
    '6,7': { name: 'Камни' }, '4,10': { name: 'Ельник' },
    '7,8': { name: 'Сломанная ограда', q: 20 },
    '8,10': { name: 'Камни' }, '10,9': { name: 'Укрытие' }
  }
});
export const units = [
  { id: 'line', name: 'Линейный', symbol: '◆', n: 40, k: 1, x: 2, y: 2, ap: 2 },
  { id: 'reserve', name: 'Резервный', symbol: '▲', n: 40, k: 0.9, x: 2, y: 5, ap: 2 },
  { id: 'escort', name: 'Сопровождение', symbol: '■', n: 40, k: 0.8, x: 2, y: 8, ap: 2 }
];
export const officers = [
  { id: 'gromov', name: 'Иван Громов', role: 'Сержант', character: 'Прямой, бережёт людей', goal: 'Сохранить людей', trust: 85, alive: true, unitId: 'line' },
  { id: 'volkov', name: 'Алексей Волков', role: 'Поручик', character: 'Взыскательный, честолюбивый', goal: 'Выполнить задачу и сохранить имущество полка', trust: 42, alive: true, unitId: 'reserve' }
];
