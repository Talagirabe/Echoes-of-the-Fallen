// Each record describes a distinct authored composition. Sheet and cell identify its provenance.
import {events} from './content.js';
import {paintedSheets,actionArt} from './card-art.js';
const catalog = [
  ['witness-orders','choice','Два приказа разложены перед свидетелями','orders-tableau',1],
  ['hidden-order','choice','Лист скрывают за кожаной подкладкой','orders-tableau',2],
  ['clerks-receipt','choice','Писарь принимает командирскую сумку','orders-tableau',3],
  ['six-hats','choice','Солдатские шапки и хлебная корка','orders-tableau',4],
  ['shared-loaf','choice','Руки делят хлеб у огня','orders-tableau',5],
  ['silver-pay','choice','Серебро на шерстяной рукавице','orders-tableau',6],
  ['lit-seal','choice','Отблеск огня на сургуче','orders-tableau',7],
  ['linen-seam','choice','Стежок на полотняном шве','orders-tableau',8],
  ['stable-light','choice','Свет за дверью конюшни','orders-tableau',9],
  ['title', 'scene', 'Трое солдат с дорожным узлом у костра напротив Нарвской крепости', 'title', 1],
  ['narva-cover', 'scene', 'Офицер с двумя приказами и отряд у зимней дороги на фоне Нарвы', 'narva-cover', 1],
  ['campaign-battle','scene','Наступающая пехота под Нарвой, кавалерия и артиллерия на поле Полтавы и обоз у Лесной','campaign-battle',1],
  ['noteburg-shore','scene','Крепость Орешек на острове у истока Невы и лодки у берега','noteburg-shore',1],
  ['noteburg-gate','scene','Стол с ключом в воротах Орешка над Невой','noteburg-gate',1],
  ['noteburg-ferry','scene','Носильщики встречают лодку у причала Нотебурга','noteburg-ferry',1],
  ['noteburg-atlas','scene','Атласный рисунок истока Невы, Ладоги и островной крепости Орешек','noteburg-atlas',1],
  ['lesnaya-wagons','scene','Лошади и оставленные повозки на размокшей осенней дороге','lesnaya-wagons',1],
  ['lesnaya-yard','scene','Полотняные повязки и опись при свече в деревянном дворе у переправы','lesnaya-yard',1],
  ['lesnaya-atlas','scene','Осенняя походная карта с лесными дворами, обозом и переправой','lesnaya-atlas',1],
  ['poltava-ridge','scene','Летняя долина Ворсклы и дозор на краю оврага','poltava-ridge',1],
  ['poltava-yard','scene','Книга и холст под навесом у берега Ворсклы','poltava-yard',1],
  ['poltava-path','scene','Семьи с дорожными узлами идут мимо подводы и сломанной изгороди','poltava-path',1],
  ['poltava-atlas','scene','Летняя полевая карта оврагов, лазарета и пристани на Ворскле','poltava-atlas',1],
  ['nystad-harbor','scene','Причалы Ништадта, деревянные дома и парусники на серой воде','nystad-harbor',1],
  ['nystad-room','scene','Два листа при свече в береговой писчей комнате','nystad-room',1],
  ['nystad-farewell','scene','Офицер с письмом смотрит с причала на уходящую лодку','nystad-farewell',1],
  ['nystad-atlas','scene','Походная карта Ништадтской гавани с пристанями, складом и писчим двором','nystad-atlas',1],
  ['winter-camp-ui', 'scene', 'Зимний лагерь, фонарь под елью и далёкая крепость над Наровой', 'winter-camp-ui', 1],
  ['fortress', 'scene', 'Силуэт крепости над зимней рекой', 'narva-paintings', 1],
  ['soldiers', 'scene', 'Пожилой солдат у огня', 'narva-paintings', 2],
  ['council', 'scene', 'Офицер при свече в полевой палатке', 'narva-paintings', 3],
  ['council-winter', 'scene', 'Три собеседника у свечи за столом в зимней избе', 'council-winter', 1],
  ['ending', 'scene', 'Отряд на зимнем мосту, записка на снегу', 'narva-paintings', 4],
  ['chart', 'scene', 'Свеча, морская карта и корабли на Балтике', 'prologue', 1],
  ['siege', 'scene', 'Крепость и осадный лагерь под дождём', 'prologue', 2],
  ['battle', 'scene', 'Знамёна в снежной мгле под Нарвой', 'prologue', 3],
  ['camp', 'scene', 'Люди выносят пожитки из остывшего лагеря', 'prologue', 4],
  ['satchel-prologue', 'scene', 'Подводчик передаёт кожаную сумку при свете фонаря', 'satchel-prologue', 1],
  ['field-atlas', 'scene', 'Атласный рисунок зимней долины Наровы и деревянной переправы', 'field-atlas', 1],
  ['narva-atlas', 'scene', 'Нарва и Ивангород по обе стороны Наровы, бивуаки и мельничная переправа', 'narva-atlas', 1],
  ['narva-atlas-snow', 'scene', 'Нарва и Ивангород после снегопада, лагеря и переправа на Нарове', 'narva-atlas', 2],
  ['supply', 'scene', 'Торг за мешки муки у амбара', 'journey-events', 1],
  ['negotiation', 'scene', 'Встреча двух групп в туманном ельнике', 'journey-events', 2],
  ['crossing', 'scene', 'Повреждённый деревянный настил над болотом', 'journey-events', 3],
  ['letter', 'scene', 'Передача штабного пакета при свече', 'journey-events', 4],
  ['infirmary', 'scene', 'Полковой лазарет в тёмном амбаре', 's1', 1],
  ['trial', 'scene', 'Солдат перед столом военного аудитора', 's1', 2],
  ['market', 'scene', 'Зимний рынок под бордовым пологом', 's1', 3],
  ['chapel', 'scene', 'Часовня у дороги, свет в деревянной двери', 's1', 4],
  ['archive', 'scene', 'Перевязанные шнуром архивные книги', 's2', 1],
  ['depot', 'scene', 'Запасы шерсти и муки на полковом складе', 's2', 2],
  ['river', 'scene', 'Льдистая вода между речных берегов', 's2', 3],
  ['stables', 'scene', 'Конюший стоит рядом с лошадью в стойле', 's2', 4],
  ['watch', 'scene', 'Двое на ночной вахте у жаровни', 's3', 1],
  ['prison', 'scene', 'Арестант у высокого окна', 's3', 2],
  ['hearth', 'scene', 'Пар над кухонным котлом', 's3', 3],
  ['boat', 'scene', 'Речная лодка у камышового берега', 's3', 4],
  ['smithy', 'scene', 'Кузнец и подмастерье у горна', 's4', 1],
  ['loom', 'scene', 'Прачки чинят полотняные рубахи', 's4', 2],
  ['fog', 'scene', 'Люди на дороге в снежном тумане', 's4', 3],
  ['ferry', 'scene', 'Паром у берега перед рассветом', 's4', 4],
  ['granary', 'scene', 'Весы и пустая миска в зернохранилище', 's5', 1],
  ['mill', 'scene', 'Деревянная мельница над тёмной водой', 's5', 2],
  ['ford', 'scene', 'Серый лёд над бродом', 's5', 3],
  ['road', 'scene', 'Возчик с телегой на дороге между берёз', 's5', 4],
  ['talk', 'choice', 'Двое беседуют у светильника', 'c1', 1],
  ['investigate', 'choice', 'Изучение следов на ткани и сургуче', 'c1', 2],
  ['order', 'choice', 'Офицер поднимает сложенный приказ', 'c1', 3],
  ['refuse', 'choice', 'Отказ принять протянутый кошель', 'c1', 4],
  ['aid', 'choice', 'Солдат укрывает замёрзшего человека', 'c1', 5],
  ['appoint', 'choice', 'Передача перевязи в знак назначения', 'c1', 6],
  ['trade', 'choice', 'Серебро на торговом лотке', 'c2', 1],
  ['travel', 'choice', 'Путник выходит на зимнюю дорогу', 'c2', 2],
  ['write', 'choice', 'Писарь выводит строку пером', 'c2', 3],
  ['hide', 'choice', 'Сложенная бумага между переплётами', 'c2', 4],
  ['reveal', 'choice', 'Сорванная печать перед свидетелями', 'c2', 5],
  ['rest', 'choice', 'Солдаты дают ногам отдых у жаровни', 'c2', 6],
  ['listen', 'choice', 'Слушатель наклоняется к собеседнику', 'c3', 1],
  ['promise', 'choice', 'Человек даёт слово, приложив ладонь к груди', 'c3', 2],
  ['treat', 'choice', 'Лекарь готовит чистое полотно', 'c3', 3],
  ['guard', 'choice', 'Часовой у фонаря', 'c3', 4],
  ['recruit', 'choice', 'Писарь вносит новобранца в список', 'c3', 5],
  ['dismiss', 'choice', 'Снятая перевязь на столе', 'c3', 6],
  ['share', 'choice', 'Двое делят круглую буханку', 'c4', 1],
  ['verify', 'choice', 'Аудитор сравнивает края двух бумаг', 'c4', 2],
  ['smuggle', 'choice', 'Корзина под дорожным плащом', 'c4', 3],
  ['wait', 'choice', 'Путник ждёт у двери', 'c4', 4],
  ['appeal', 'choice', 'Проситель подаёт сложенную бумагу', 'c4', 5],
  ['return', 'choice', 'Возвращение дорожного кошеля', 'c4', 6],
  ['gromov', 'portrait', 'Громов, широкое лицо и седые усы', 'p1', 1],
  ['volkov', 'portrait', 'Волков, молодой офицер с рыжеватыми кудрями', 'p1', 2],
  ['orlov', 'portrait', 'Орлов, круглолицый интендант', 'p1', 3],
  ['varvara', 'portrait', 'Варвара, лекарка в светлом полотняном чепце', 'p1', 4],
  ['lukin', 'portrait', 'Лукин, молодой писарь с угловатым лицом', 'p1', 5],
  ['eva', 'portrait', 'Ева, белокурая переводчица в синей шали', 'p1', 6],
  ['lindholm', 'portrait', 'Линдхольм, светловолосый шведский прапорщик', 'p2', 1],
  ['savva', 'portrait', 'Савва, пожилой бородатый возчик', 'p2', 2],
  ['greta', 'portrait', 'Грета, мельничиха с тёмной косой', 'p2', 3],
  ['belov', 'portrait', 'Белов, молодой солдат с веснушками', 'p2', 4],
  ['rudnev', 'portrait', 'Руднев, пожилой аудитор с седыми бровями', 'p2', 5],
  ['agafya', 'portrait', 'Агафья, прачка в рыжем платке', 'p2', 6],
  ['otto', 'portrait', 'Отто, рыжебородый купец в шерстяной шапке', 'p3', 1],
  ['inventory', 'scene', 'Личные вещи офицера на столе', 'p3', 2],
  ['death', 'scene', 'Пустая лежанка и погасший фонарь у дерева', 'p3', 3],
  ['courier', 'scene', 'Курьер кладёт почтовую суму на скамью', 'p3', 4],
];

for(const [i,event] of events.filter(e=>e.id.startsWith('case_')).entries())
  catalog.push([event.art,'scene',event.title,event.id==='case_public_hearing'?'casebook-public-hearing':'casebook-scenes',
    event.id==='case_public_hearing'?1:i+1]);
const labels=new Map(events.flatMap(e=>e.choices.map(c=>[c.id,e.title+' · '+c.label])));
paintedSheets.forEach((ids,sheet)=>ids.forEach((id,index)=>{
  catalog.push([actionArt(id),'choice',labels.get(id),'decisions-'+(sheet+1),index+1]);
}));
const embeddedArt = globalThis.document?.getElementById('chapter-art');
const pictures = embeddedArt ? JSON.parse(embeddedArt.textContent) : {};
export const artManifest = Object.freeze(Object.fromEntries(catalog.map(([key, category, description, sheet, cell]) => [
  key, Object.freeze({
    key, category, src: pictures[key] || './assets/v8/' + key + '.jpg', alt: description, description, sheet, cell,
    source: 'Оригинальная иллюстрация для «Эха павших», OpenAI ImageGen',
    rights: 'Оригинальный материал проекта. Подготовлен для локального показа в игре.'
  })
])));

const aliases = Object.freeze({
  ice: 'ford', bridge: 'crossing', archives: 'archive', village: 'hearth', stable: 'stables',
  boats: 'boat', diplomat: 'negotiation', soldier: 'soldiers'
});

export function artwork(key) {
  if (Object.hasOwn(artManifest, key)) return artManifest[key];
  if (Object.hasOwn(aliases, key)) return artManifest[aliases[key]];
  return artManifest.camp;
}
