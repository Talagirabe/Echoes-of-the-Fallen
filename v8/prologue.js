import {balticLand,balticLakes} from './baltic-geography.js';
import {balticBorders} from './baltic-borders.js';
import {balticBorders1706} from './baltic-borders-1706.js';
import {balticBorders1721} from './baltic-borders-1721.js';

// Routes describe the scale of each campaign, with historical borders on the regional map.
export const prologue = [
  { art:'chart', date:'Балтийское море · 1700', title:'Море за шведскими крепостями', text:'Товары с востока Балтики шли на запад через гавани и проливы. Шведская корона удерживала Ригу, Ревель и Нарву. Пётр I искал прямой выход к морю, а его союзники рассчитывали ослабить Швецию каждый на своём рубеже.' },
  { art:'fortress', date:'Весна и лето · 1700', title:'Союз против Карла XII', text:'Август II двинул саксонские войска к Риге, а Дания напала на союзника Швеции — Гольштейн-Готторп. Карл XII высадился на Зеландии, и Дания вышла из войны. В августе в войну вступила Россия, и её армия направилась к Нарве.' },
  { art:'siege', date:'Осень · 1700', title:'Осада на Нарове', map:'siege', text:'Нарва и Ивангород стоят друг напротив друга, по обе стороны Наровы. Ниже по течению — Финский залив. Русские войска подошли с востока и осадили обе крепости. Почти два месяца спустя шведский гарнизон всё ещё держался.' },
  { art:'siege', date:'Октябрь и ноябрь · 1700', title:'Армия идёт на выручку', map:'relief', text:'Освободившись от войны с Данией, Карл XII перебросил войска через Балтику. Они высадились в Пернове, прошли через Ревель и в ноябре подошли к Нарве с запада.' },
  { art:'battle', date:'19 ноября по русскому календарю · 30 ноября по новому стилю', title:'Снег над Нарвой', text:'Во время атаки поднялась метель. Снег бил в лицо русским солдатам, и за снежной пеленой они поздно заметили наступающих. Шведы прорвали осадные позиции. Часть людей бросилась к переправе, а к ночи русское командование начало переговоры.' },
  { art:'camp', date:'Ночь после боя', title:'Кого удалось собрать', text:'После переговоров часть русских войск ушла от Нарвы. В темноте у костров пересчитывают людей: одни вернулись без оружия, других до сих пор ждут с переправы. Остатки вашего полка собираются у избы.' },
  { art:'satchel-prologue', date:'Глава I · Нарва', title:'Сумка покойного командира', text:'Командир погиб, и люди ждут приказа от вас. Подводчик приносит его сумку. Под клапаном лежат два листа с одной подписью. Прежде чем вывести людей, вам придётся решить, кому показать эти бумаги.' },
  { art:'council', briefing:'resources', date:'Памятка младшему офицеру', title:'На чём держится полк' },
  { art:'council-winter', briefing:'factions', date:'Памятка младшему офицеру', title:'Три голоса у одного стола' },
  { art:'write', briefing:'agreements', date:'Памятка младшему офицеру', title:'Когда одного голоса мало' }
];

export function campaignMap(kind) {
  if(kind==='poltava' || kind==='poltava-retreat')return poltavaMap(kind==='poltava-retreat');
  return kind==='noteburg'?noteburgMap():balticCampaignMap(kind);
}

const polityStyles={
  sweden:['Швеция','#d8c17c'],denmark:['Дания и Норвегия','#b9a6bd'],
  commonwealth:['Речь Посполитая','#aebc8b'],russia:['Русское царство','#c89e91'],
  prussia:['Бранденбург-Пруссия','#a3bbb5'],habsburg:['Владения Габсбургов','#d5b08e'],
  hre:['','#d8caac'],dutch:['','#c5c898'],bavaria:['','#c8b2a2'],lorraine:['','#b4b0a6'],
  spain:['','#cbb18b'],france:['','#b6becd'],sloboda:['','#bd9e82'],cossacks:['','#bba67a'],
  polishFaction:['Сторонники Лещинского','#c4ba8d'],hanover:['','#d1bca4']
};
const regionalCampaigns={
  siege:{year:1700,title:'Русские войска идут к Нарве и Ивангороду',routes:[['red','M535 158Q514 150 497 141L482 130']]},
  relief:{year:1700,title:'Карл XII перебрасывает войска через Балтику и идёт к Нарве',
    routes:[['blue','M185 250Q257 241 301 211Q343 191 386 167'],['blue','M396 158L401 132Q431 133 467 128']]},
  'baltic-fronts':{year:1702,title:'Шведский поход в Речь Посполитую и русское наступление в Лифляндии',
    routes:[['blue','M356 288Q350 337 326 371Q317 391 308 444'],['red','M471 188Q454 207 434 191']]},
  lesnaya:{year:1708,title:'Левенгаупт ведёт обоз из Лифляндии через Днепр к Лесной',
    routes:[['blue','M384.6 218.3Q405 239 435 257Q488 290 519.8 320.5Q523 338 534.5 344.8']]},
  'nystad-sea':{year:1720,title:'Морские походы к Гангуту и Гренгаму в 1714–1720 годах',
    routes:[['red','M513 111Q453 118 377 113L361 112'],['red','M354 129Q325 123 305 109']]},
  'nystad-peace':{year:1721,title:'Балтика после Ништадтского договора',routes:[]}
};
function balticCampaignMap(kind){
  const {year,title,routes}=regionalCampaigns[kind];
  const nystad=kind.startsWith('nystad-');
  const borders=year===1720?{}:year===1721?balticBorders1721:year===1708?balticBorders1706:balticBorders(year);
  const figure=document.createElement('figure');
  figure.className='campaign-plate baltic-chart';
  const commonCities=[[398.8,125.7,'Ревель',-13,-8],[384.6,218.3,'Рига',-22,16]];
  const cities=year===1720?[[300,105,'Гренгам',-69,24],[361,112,'Гангут',-10,28],[520,107,'Петербург',-15,30]]:
    year===1721?[...commonCities,[326,75,'Ништадт',-22,-10],[486,78,'Выборг',10,-7],[474,127,'Нарва',9,16]]:
    year===1708?[...commonCities,[519.8,320.5,'Шклов',11,-8],[534.5,346.5,'Лесная',11,9]]:
    year===1700?[...commonCities,[394,164,'Пернов',-36,17],[474,127,'Нарва',9,-8],[541,159,'Новгород',8,5]]:
    [...commonCities,[426.9,187.2,'Гуммельсгоф',-38,-12],[477.1,185.8,'Псков',11,5],[317.1,394.4,'Варшава',10,-5],[306.4,454.6,'Клишов',12,5]];
  const notes=Object.entries(polityStyles).filter(([key,style])=>style[0] && Object.hasOwn(borders,key));
  figure.innerHTML=`<svg viewBox="0 0 660 500" role="img" aria-labelledby="fronts-title">
    <title id="fronts-title">${title} · ${year}</title>
    <defs><clipPath id="baltic-shore"><path d="${balticLand}" clip-rule="evenodd"/></clipPath>
    <marker id="front-red" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" viewBox="0 0 5 5"><path d="M0 0L5 2.5 0 5 1.3 2.5Z" fill="#823a2d"/></marker>
    <marker id="front-blue" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" viewBox="0 0 5 5"><path d="M0 0L5 2.5 0 5 1.3 2.5Z" fill="#274f65"/></marker></defs>
    <rect width="660" height="500" fill="#a8b7b3"/>
    <path class="baltic-land" d="${balticLand}" fill="#e5d2aa" fill-rule="evenodd" stroke="#7f775e" stroke-width="1.1"/>
    <g class="baltic-polities" clip-path="url(#baltic-shore)">
      ${Object.entries(borders).map(([key,paths])=>`<path class="polity-border" data-polity="${key}"
        d="${paths.join('')}" fill="${polityStyles[key][1]}" fill-rule="evenodd"/>`).join('')}
    </g>
    <path d="${balticLakes}" fill="#a8b7b3" stroke="#7f8780" stroke-width=".65"/>
    <g class="map-water baltic-water"><text x="237" y="${nystad || year===1708?209:226}">Балтийское море</text><text x="${nystad?402:417}" y="${nystad?93:101}">Финский залив</text>
      <text x="${year===1721?551:537}" y="${year===1721?53:65}">Ладога</text></g>
    <g class="baltic-regions"><text x="188" y="77">Швеция</text><text x="${nystad?381:420}" y="48">Финляндия</text>
      <text x="31" y="241">Дания</text><text x="${nystad?387:380}" y="${nystad?178:151}">Лифляндия</text><text x="643" y="248" text-anchor="end">${nystad?'Россия':'Русское царство'}</text>
      <text x="370" y="365">Речь Посполитая</text></g>
    ${routes.map(([color,path],i)=>`<path class="campaign-route" style="--route-delay:${i*.58+.12}s"
      pathLength="1" d="${path}" stroke="${color==='blue'?'#274f65':'#823a2d'}" marker-end="url(#front-${color})"/>`).join('')}
    <g class="campaign-cities baltic-cities">${cities.map(([x,y,label,dx,dy])=>
      `<circle cx="${x}" cy="${y}" r="3.6"/><text x="${x+dx}" y="${y+dy}">${label}</text>`).join('')}</g>
    <rect x="8" y="8" width="644" height="484" fill="none" stroke="#66563b" opacity=".6"/>
  </svg><figcaption class="fronts-legend">${notes.length?`<div class="polity-legend">
    ${notes.map(([key,[label,color]])=>`<span data-polity="${key}" style="--swatch:${color}">${key==='russia' && nystad?'Россия':key==='prussia' && year===1721?'Пруссия':key==='prussia' && year===1702?'Бранденбург и Пруссия':label}</span>`).join('')}
    </div>`:''}${routes.length?`<div class="route-legend">${[...new Set(routes.map(([color])=>color))].map(color=>
      `<span class="route-${color}">${year===1720?'Русский флот':year===1708?'Обоз Левенгаупта':color==='blue'?'Шведские войска':'Русские войска'}</span>`).join('')}</div>`:''}
    <small>${year===1720?'Морские походы · 1714–1720':year===1721?'Границы после мира · 1721':year===1708?'Границы · 1706 / Маршрут · 1708':`Границы и маршруты · ${year}`}
    ${notes.length?'<a href="https://github.com/ucmerced-giscenter/cliopatria" target="_blank" rel="noopener">Cliopatria</a>':''}</small></figcaption>`;
  return figure;
}

function noteburgMap(){
  const figure=document.createElement('figure');
  figure.className='campaign-plate noteburg-chart';
  const label='Лодки у истока Невы';
  const routes=['M526 190Q481 154 399 164T349 187','M363 215Q299 232 233 238T100 282'];
  figure.innerHTML=`<svg viewBox="0 0 640 400" role="img" aria-labelledby="ladoga-title">
    <title id="ladoga-title">${label}</title>
    <defs><pattern id="ladoga-water" width="16" height="8" patternUnits="userSpaceOnUse"><path d="M2 3h9" stroke="#49686b" stroke-opacity=".27"/></pattern>
    <marker id="ladoga-arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" viewBox="0 0 5 5"><path d="M0 0L5 2.5 0 5 1.3 2.5Z" fill="#823a2d"/></marker></defs>
    <rect width="640" height="400" fill="#a1ada0"/><rect width="640" height="400" fill="url(#ladoga-water)"/>
    <g fill="#e1cfaa" stroke="#776747" stroke-width="2">
      <path d="M0 0H408L397 66 366 113 328 131 292 153 259 146 237 179 182 197 128 207 94 227 46 263 0 268Z"/>
      <path d="M0 334L62 323 116 286 157 269 215 259 277 236 323 209 370 231 413 222 453 251 503 273 542 272 590 288 640 300V400H0Z"/>
      <path d="M264 187L281 167 303 172 333 183 324 205 295 215 272 204Z"/>
    </g>
    <g class="map-water"><text x="457" y="130">Ладожское озеро</text><text x="49" y="300">Нева</text></g>
    <g class="map-compass" transform="translate(592 49)"><path d="M0 -17L6 9 0 5 -6 9Z" fill="#473b2c"/><text x="-6" y="-22">С</text></g>
    ${routes.map((d,index)=>`<path class="campaign-route" style="--route-delay:${index*.85+.15}s" pathLength="1" d="${d}" stroke="#823a2d" marker-end="url(#ladoga-arrow)"/>`).join('')}
    <g class="campaign-cities"><circle cx="298" cy="190" r="4.7"/><text x="229" y="166">Нотебург (Орешек)</text>
      <circle cx="333" cy="248" r="4.7"/><text x="327" y="280">Осадный берег</text></g>
    <rect x="8" y="8" width="624" height="384" fill="none" stroke="#66563b" opacity=".6"/>
  </svg><figcaption style="--route-color:#823a2d">${label}<small>Схема · осень 1702</small></figcaption>`;
  return figure;
}

function poltavaMap(retreat){
  const figure=document.createElement('figure');
  figure.className='campaign-plate noteburg-chart poltava-chart';
  const title=retreat?'От Полтавы к Днепру':'Полтава и позиции у Яковцев';
  const routes=retreat?[['blue','M359 154Q299 201 279 264T153 357']]:
    [['red','M563 92Q484 77 445 105L395 131'],['blue','M191 292Q222 255 264 238T319 195']];
  const colors={red:'#823a2d',blue:'#274f65'};
  figure.innerHTML=`<svg viewBox="0 0 640 400" role="img" aria-labelledby="poltava-map-title">
    <title id="poltava-map-title">${title}</title>
    <defs>
      <pattern id="poltava-terrain" width="14" height="12" patternUnits="userSpaceOnUse"><path d="M1 10l5 -2m4 -5l2 -1" stroke="#716444" stroke-opacity=".19"/></pattern>
      ${Object.entries(colors).map(([color,fill])=>`<marker id="poltava-${color}" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" viewBox="0 0 5 5"><path d="M0 0L5 2.5 0 5 1.3 2.5Z" fill="${fill}"/></marker>`).join('')}
    </defs>
    <rect width="640" height="400" fill="#e1cfaa"/><rect width="640" height="400" fill="url(#poltava-terrain)"/>
    <path d="M470 -10C483 57 526 51 510 104S486 165 515 209 551 269 514 311 507 375 485 411" fill="none" stroke="#697d77" stroke-width="18"/>
    <path d="M470 -10C483 57 526 51 510 104S486 165 515 209 551 269 514 311 507 375 485 411" fill="none" stroke="#a8b7b3" stroke-width="15"/>
    <g fill="#a2ad83" stroke="#7b805a" stroke-width="1.25">
      <path d="M44 122Q103 70 151 104L186 92 219 124 208 161 234 193 200 215 169 196 116 205 77 178Z"/>
      <path d="M368 184L405 158 456 176 468 207 450 220 480 257 452 281 422 256 394 266 368 233Z"/>
    </g>
    <g fill="#3f4b36" font-size="15" text-anchor="middle">
      <text x="140" y="148">Будищинский лес</text><text x="417" y="209">Яковецкий лес</text>
    </g>
    <g class="map-water"><text x="537" y="237">Ворскла</text></g>
    <g class="map-compass" transform="translate(593 52)"><path d="M0 -17L6 9 0 5 -6 9Z" fill="#473b2c"/><text x="-6" y="-22">С</text></g>
    ${retreat?'':`<g fill="#823a2d" stroke="#f0d9a9">
      ${[[264,170],[283,170],[302,170],[321,170],[340,170],[359,170],[312,186],[312,202],[312,218],[312,234]].map(([x,y])=>`<rect x="${x}" y="${y}" width="9" height="8"/>`).join('')}
    </g><text x="251" y="148" fill="#554333" font-size="16">Редуты</text>`}
    ${routes.map(([color,d],index)=>`<path class="campaign-route" style="--route-delay:${index*.7+.15}s" pathLength="1" d="${d}" stroke="${colors[color]}" marker-end="url(#poltava-${color})"/>`).join('')}
    <g class="campaign-cities"><circle cx="416" cy="309" r="4"/><text x="427" y="313">Полтава</text>
      <circle cx="410" cy="141" r="4"/><text x="422" y="144">Яковцы</text>
      ${retreat?'<text x="26" y="373">К Переволочне</text>':'<circle cx="512" cy="87" r="4"/><text x="422" y="75">Переправа</text>'}
    </g>
    <rect x="8" y="8" width="624" height="384" fill="none" stroke="#66563b" opacity=".6"/>
  </svg><figcaption class="fronts-legend"><div class="route-legend">
    ${retreat?'<span class="route-blue">Отход шведских войск</span>':
      '<span class="route-red">Подход русской армии</span><span class="route-blue">Начало шведского наступления</span>'}
  </div><small>Схема · июнь 1709</small></figcaption>`;
  return figure;
}
