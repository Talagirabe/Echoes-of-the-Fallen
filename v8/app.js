import { factions,factionDemand,isCouncilMoment,resolveCouncil } from './company.js';
import { castCompany,hearCompany } from './company-ai.js';
import { marchMap } from './march.js';
import { DecisionSound } from './decision-sound.js';
import { campPosts } from './camp.js';
import { sceneObservations } from './observations.js';
import { councilOption,sceneChoices } from './council-options.js';
import { npcs, items, actNames } from './content.js';
import { artwork } from './art.js';
import { actionArt } from './card-art.js';
import { StoryGame,satisfies,travelRations,visibleResourceChanges } from './engine.js';
import { StoryModel } from './model.js';
import { RecordingPlayer, recordings } from './recordings.js';
import { campaignMap } from './prologue.js';
import { campaignEvents,campaignEndings,chapterFor } from './chapters.js';
import { papers } from './papers.js';
import { caseRouteFor } from './casebook.js';
import { cardLight,liftChoice,markStage,motionAllowed } from './motion.js';

const byId = rows => new Map(rows.map(entry => [entry.id, entry]));
const gameTitle='Эхо павших: Государев приказ';
const scenes = byId(campaignEvents), people = byId(npcs), possessions = byId(items), outcomes = byId(campaignEndings);
const chapterName=number=>chapterFor(number).label;
const placeInChapter=(number,act)=>chapterFor(number).stops[act];
let storage;
try { storage = window.localStorage; } catch { storage = null; }
const game = new StoryGame({storage,guided:true,seed:crypto.getRandomValues(new Uint32Array(1))[0]});
if (game.hasSave('current')) game.load('current');
const model = new StoryModel();
const arrivalModel = new StoryModel();
let arrivalReply=null, lastSceneLine=null;
let castingSeed=null;
const $ = id => document.getElementById(id);
const page = $('page'), overlay = $('overlay');
const initial=game.snapshot();
let view = initial.chapter===1 && initial.introFrame===0 && !initial.introStarted?'cover':'story', reply = null, pending = 0, generation = 0, draft = '', draftScene = null;
let message = '', dialogType = null, dialogOpener=null, musicWanted = true;
let lastTrack;
try {
  musicWanted = storage?.getItem('narva.music') !== 'no';
  lastTrack = JSON.parse(storage?.getItem('narva.playlist') || 'null');
} catch {}
const recordPlayer = new RecordingPlayer(lastTrack);
const soundtrack = recordPlayer.audio;
soundtrack.volume=.14;
try {
  const savedVolume=storage?.getItem('narva.playlist-volume');
  if(savedVolume!=null && Number.isFinite(+savedVolume)) soundtrack.volume=Math.max(0,Math.min(1,+savedVolume));
} catch {}
let soundPanel = null;
let soundMessage = '';
let councilState = {scene:null,open:false,side:0};
let freeOpen = false;
let inspection = {scene:null,open:false,selected:null,seen:new Set()};
let resourceFocus = null;
let decisionFeedback = [];
let motionPlayed = null;
let effectsEnabled=true;
try { effectsEnabled=storage?.getItem('narva.effects')!=='no'; } catch {}
const decisionSound=new DecisionSound(effectsEnabled);
try { if(storage?.getItem('narva.motion')==='no') document.body.dataset.motion='off'; } catch {}
const localPurposes={
  'Два приказа':'След по делу о двух приказах.',
  'Спасение полка':'Нужно подготовить людей и обоз к дороге.',
  'Государева служба':'В штабе собирают документы и показания.',
  'Дорога к шведам':'Нужно узнать, что происходит у другого берега.',
  'Судьбы людей':'К вам обратились люди, которых затронул отход.'
};
const resources = [
  {key:'hp',name:'Здоровье',limit:5,low:2,description:'Силы офицера. Ранения и холод отнимают здоровье. При нуле прохождение заканчивается. Перевязка стоит 12 рублей или один медицинский предмет и расходует один паёк, если он есть.'},
  {key:'supplies',name:'Припасы',limit:100,low:15,description:'Запасы полка. На переход между стоянками уходят два пайка. Припасы также расходуются на долгие дела и помощь людям. Если обоз опустел, падает дух полка.'},
  {key:'treasury',name:'Казна',unit:' руб.',low:12,description:'Деньги на покупки, упряжь, постой и перевязку. Если не хватает денег, платное решение закрыто, а в сцене можно искать другой выход.'},
  {key:'influence',name:'Влияние',limit:100,low:17,description:'Вес вашего слова в полку и перед штабом. При низком влиянии закрываются решения, где нужно настоять на своём, например потребовать переправу или проверку казны.'},
  {key:'morale',name:'Дух полка',limit:100,low:40,description:'Способность людей держаться вместе. На дух влияют пайки, потери и ваши решения. Высокий дух повышает силу отряда при столкновениях.'}
];
const resourceNames={...Object.fromEntries(resources.map(({key,name})=>[key,name])),men:'В строю'};
const factionTerms=[
  'Солдаты требуют беречь раненых. Их поддержка поднимает дух полка. При открытом споре дух падает.',
  'Полковая служба требует порядка и свидетельств. Её поддержка укрепляет влияние. При открытом споре штаб меньше доверяет вашему слову.',
  'Обозные требуют считаться с возчиками. Их поддержка пополняет припасы. При открытом споре возчики могут удержать пайки.'
];
const roadConcerns=[
  'У солдатского круга накопились претензии. На ближайшем совете стоит выслушать его представителя.',
  'Полковая служба недовольна вашими решениями. Спросите её представителя, чего штаб ждёт от вас.',
  'Обозные люди недовольны вашими решениями. Расспросите их представителя на ближайшем совете.'
];
const itemArt={first:'witness-orders',second:'hidden-order',seal:'lit-seal',copy:'write',
  tally:'supply',ledger:'archive',pass:'order',linen:'linen-seam',salve:'treat',key:'depot',
  ribbon:'loom',token:'mill',note:'letter',receipt:'clerks-receipt',pencil:'write',bell:'road'};
const evidenceNotes={
  first:'Сличите с приказом об отходе. Подпись сама по себе не показывает, какой из листов пришёл позже.',
  second:'Бумагу можно сопоставить с первым приказом и проверить скол на воске.',
  seal:'Скол на ободе можно сопоставить со следом на воске.',
  copy:'Заверенную копию можно приложить к показаниям.',
  ledger:'Ищите повторяющиеся выдачи и сверяйте их с торговой распиской.',
  receipt:'Может подтвердить двойную выдачу по одному и тому же счёту.',
  linen:'При ранении холст можно использовать в окне «Здоровье».',
  salve:'При ранении мазь можно использовать в окне «Здоровье».'
};
const actBriefs=[
  '',
  'Доберитесь до крыши. Людям нужны тепло и хлеб, а оба приказа уже начинают жить своей жизнью.',
  'Установите, откуда взялись приказы. Скол на печати или подпись свидетеля могут оказаться важнее красивого рапорта.',
  'Мельница может накормить людей. От того, как вы договоритесь с хозяевами, зависит, что останется полку к переправе.',
  'На другом берегу у каждого своя причина помочь. Решите, кому можно поручить вести и раненых.',
  'У переправы сойдутся судьбы обоза и полковых бумаг. Приготовьтесь решить, что должно попасть на другой берег первым.',
  'Начинается разбор. Подлинники, расписки и люди, готовые говорить при аудиторе, обретают цену.',
  'Перед последней подписью решите, за кого вы готовы отвечать и чего добиваться для себя.'
];
const openingBriefs={
  wax:'Пока люди греются, покажите писарю сумку с приказами. Он знает, по каким следам можно узнать полковую печать.',
  seam:'В лагере можно обсушить людей и спрятать второй лист. Агафья взялась просушить ваш кафтан у огня.',
  tongs:'Людям нужна крыша, а полку нужно имя в донесении. Волков уже готовит бумагу о том, кто принял командование.'
};

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function group(cls, ...children) {
  const node = el('div',null,cls);
  node.append(...children.filter(Boolean));
  return node;
}
function btn(label, action, cls) {
  const node = el('button',label,cls);
  node.type = 'button';
  node.addEventListener('click',action);
  return node;
}
function img(key, cls) {
  const art = artwork(key);
  const image = el('img',null,cls);
  image.src = art.src;
  image.alt = art.alt;
  return image;
}
function notice(value) {
  message = value || '';
  $('notice').textContent = message || game.storageWarning || (!storage ? 'Сохранения доступны только в этой вкладке.' : '');
  $('notice').hidden = !$('notice').textContent;
}
function cancelReply(clear = false) {
  arrivalModel.cancel(); arrivalReply=null;
  model.cancel(); generation++; pending = 0; reply = null;
  if (clear) { draft = ''; draftScene = null; lastSceneLine=null; inspection.scene=null; councilState.scene=null; }
}

function commit(operation, next = view, clear = false) {
  if (!operation()) { notice(game.lastError); return false; }
  cancelReply(clear);
  view = next; message = ''; render();
  window.scrollTo(0,0);
  const title=page.querySelector('h1');
  if(title){title.tabIndex=-1;title.focus({preventScroll:true});}
  return true;
}
function choose(cardId, version, proposal) {
  const openingLine=arrivalReply?.version===version ? {...arrivalReply,choiceId:cardId} : null;
  const before=game.snapshot();
  return commit(() => {
    const findings=inspection.scene===before.sceneId?[...inspection.seen]:[];
    if(!game.choose(cardId,version,proposal || openingLine,findings)) return false;
    const s=game.snapshot(), decision=s.journal.findLast(entry=>entry.kind==='decision');
    const old=s.receiptBefore;
    decisionFeedback=collectFeedback(before,s);
    decisionSound.play(decisionFeedback);
    const followup=s.journal.slice(s.journal.indexOf(decision)+1);
    if(s.chapter<3 && old && s.phase==='events' && !isCouncilMoment(decision.sceneId) && !decision.sceneId.startsWith('case_') &&
      scenes.get(decision.sceneId).act===s.act &&
      old.hp===s.hp && old.men===s.men && old.inventory.length===s.inventory.length &&
      old.inventory.every(id=>s.inventory.includes(id)) && old.documents.length===s.documents.length &&
      Math.abs(s.supplies-old.supplies)<8 && Math.abs(s.morale-old.morale)<7 &&
      Math.abs(s.treasury-old.treasury)<12 && Math.abs(s.influence-old.influence)<5 &&
      !followup.some(entry=>['council','conflict','promise','supply','battle'].includes(entry.kind))) {
      game.continueStory({compactTravel:true,carryReceipt:true});
    }
    return true;
  }, 'story', true);
}
function collectFeedback(before,after) {
  const changes=['treasury','influence','hp','supplies','morale'].flatMap(key=>{
    const delta=after[key]-before[key];
    return delta?[{key,delta}]:[];
  });
  const reactions=after.company.favor.flatMap((value,i)=>{
    const delta=value-before.company.favor[i];
    return delta?[{key:'favor',name:factions[i].name,delta}]:[];
  });
  changes.splice(2,0,...reactions);
  return changes;
}
function frame(key, kicker, title, lead, extra, caption) {
  const figure = el('figure',null,'picture');
  figure.append(img(key));
  if (caption) figure.append(el('figcaption',caption,'plate-caption'));
  return group('hero', figure, group('scene-text', el('p',kicker,'kicker'),el('h1',title),
    el('p',lead,'lead'),extra));
}
function card(key, label, action, opts = {}) {
  const b = btn('',action,'painted-card');
  const foot = group('card-foot',el('strong',label));
  if (opts.sub) foot.append(el('small',opts.sub));
  const image = img(key);
  image.alt = '';
  b.append(image,foot);
  if (opts.id) b.dataset[opts.type] = opts.id;
  return b;
}
function heading(title, detail) {
  return group('subhead',el('h2',title),detail ? el('span',detail,'kicker') : null);
}
function receipt(logs) {
  if (!logs.length) return null;
  const box = group('receipt'); box.setAttribute('role','status');
  for (const entry of logs) box.append(el('strong',entry.title),el('p',entry.text));
  return box;
}
function decisions(s) {
  return s.journal.filter(entry=>entry.kind==='decision');
}
function outcomeResources(changes){
  if(!changes?.length)return null;
  const ledger=el('dl',null,'outcome-notes');
  for(const {key,before,after} of changes){
    const delta=after-before;
    const reading=el('dd',null,'outcome-reading');
    reading.append(el('span',before+' → '+after),el('strong',signed(delta)));
    ledger.append(group('outcome-note '+(delta>0?'gain':'loss'),el('dt',resourceNames[key]),reading));
  }
  return ledger;
}
function observationRecord(entry){
  if(!entry?.observations?.length)return null;
  const details=el('details',null,'observation-record');
  const observed=sceneObservations(entry.sceneId);
  details.append(el('summary','Что вы заметили'),...entry.observations.map(index=>{
    const detail=observed[index];
    return group('observation-record-line',el('strong',detail.label),el('p',detail.text));
  }));
  return details;
}
function councilProtocol(s,sceneId,opened=false) {
  const positions=s.journal.filter(entry=>entry.kind==='council-position' && entry.sceneId===sceneId);
  if(!positions.length)return null;
  const protocol=el('details',null,'council-protocol');
  protocol.open=opened;
  protocol.append(el('summary','Протокол совета'),group('protocol-sheets',...positions.map(position=>
    group('protocol-position',el('strong',position.title),el('p',position.text)))));
  const supporters=positions.filter(position=>position.supportedDecision).map(position=>position.title);
  if(positions.some(position=>typeof position.supportedDecision==='boolean')){
    const summary=supporters.length?'Поддержка · '+supporters.join(' · '):'Никто из выслушанных не рекомендовал этот приказ';
    protocol.querySelector('summary').append(el('span',summary,'council-backed'));
  }
  return protocol;
}
function journalPage(s) {
  const entries=decisions(s);
  if(!entries.length) return el('p','Первый приказ появится здесь, когда вы выберете карту и увидите её оборот.');
  const list=group('field-diary');
  const stops=new Set(s.trail.map(id=>{
    const scene=scenes.get(id);
    return (scene.chapter??1)+':'+scene.act;
  }));
  const chronicle=el('p','Приказов отдано: '+entries.length+' · Стоянок на маршруте: '+stops.size,'diary-index');
  list.append(chronicle);
  for (const [index,entry] of entries.slice().reverse().entries()) {
    const event=scenes.get(entry.sceneId);
    const choice=sceneChoices(event).find(candidate=>candidate.label===entry.title);
    const leaf=el('details',null,'diary-entry');
    leaf.open=index===0;
    const summary=el('summary');
    summary.append(el('span',placeInChapter(event?.chapter??1,event?.act)?.name || 'В пути','kicker'),el('strong',entry.title));
    const painting=event ? img(choice ? choiceArt(event,choice) : event.art) : null;
    if(painting) painting.loading='lazy';
    leaf.append(summary,group('diary-record',painting,group('',el('p',event?.title,'diary-scene'),el('p',entry.text),
      outcomeResources(entry.resourceChanges),observationRecord(entry),councilProtocol(s,entry.sceneId))));
    list.append(leaf);
  }
  return list;
}
function casebookPage(s) {
  const route=caseRouteFor(s);
  if(!route) return el('p','Дело откроется после первого приказа.');
  const current=el('div',null,'case-ledger');
  const cover=img(s.flags.includes(route.proof)?scenes.get(route.hearing).art:scenes.get(route.intake).art);
  current.append(group('case-cover',cover,group('',el('p','Первый приказ','stamp'),
    el('h3',route.title),el('p',route.opening))));
  const matches=decisions(s);
  const ledger=el('ol',null,'case-entries');
  for(const [id,label] of [[route.intake,'Первичная запись'],[route.hearing,'Проверка при аудиторе'],[route.final,'Оглашение']]) {
    const entry=matches.find(note=>note.sceneId===id);
    const node=el('li',null,entry?'filed':'pending');
    node.append(el('strong',label));
    if(entry)node.append(el('h4',entry.title),el('p',entry.text));
    else node.append(el('p',s.chapter>1 || s.act>scenes.get(id).act || ['ending','death'].includes(s.phase) ?
      'Запись по этой части дела не сделана.':'Записи пока нет.'));
    ledger.append(node);
  }
  current.append(ledger);
  if(s.flags.includes(route.proof))current.append(el('p',route.statement,'case-proof'));
  return current;
}
function cardItems(choice) {
  return [...new Set([...(choice.requires.items || []),...(choice.effects.removeItems || [])])];
}
function satchelPage(s) {
  const holding = s.inventory.map(id=>({id,item:possessions.get(id),held:true}));
  const notes = s.documents.filter(doc=>!s.inventory.includes(doc.id)).map(doc=>({id:doc.id,doc,held:false}));
  const records=[...holding,...notes];
  if (!records.length) return group('satchel-empty',img('satchel-prologue'),el('p','Сумка пуста. Здесь появятся предметы и записи, которые вы получите по ходу главы.'));

  const details=group('satchel-leaf');
  const list=group('satchel-list');
  const openScene=s.phase==='scene' && !s.onRoad ? scenes.get(s.sceneId) : null;
  const availableChoices=openScene?.choices.filter(c=>satisfies(s,c.requires) && !resourceLock(s,c) &&
    cardItems(c).every(id=>s.inventory.includes(id))) || [];
  function select(record) {
    for(const button of list.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.record===record.id));
    const paper=record.doc || s.documents.find(doc=>doc.id===record.id) || papers[record.id];
    const origin=scenes.get(s.itemOrigins[record.id]?.eventId);
    const uses=record.held?availableChoices.filter(c=>cardItems(c).includes(record.id)):[];
    const read=group('satchel-text',el('p',record.held?'При вас':'Запись из дела','stamp'),
      el('h3',record.item?.name || paper.title),el('p',origin?'Получено в сцене «'+origin.title+'»':paper?.source,'satchel-source'),
      el('p',paper?.author,'satchel-source'),
      paper?el('blockquote',paper.text,'satchel-quotation'):el('p',record.item.text),
      paper?.reliability?el('p',paper.reliability,'satchel-note'):null,
      record.held && evidenceNotes[record.id]?el('p',evidenceNotes[record.id],'satchel-note'):null);
    if(uses.length)read.append(group('satchel-uses',el('strong','Можно использовать сейчас'),...uses.map(c=>el('p',c.label))));
    details.replaceChildren(img(itemArt[record.id] || 'letter','satchel-art'),read);
  }
  for(const record of records){
    const button=btn(record.item?.name || record.doc.title,()=>select(record));
    button.dataset.record=record.id;
    list.append(button);
  }
  const both=['first','second'].map(id=>holding.find(record=>record.id===id));
  if(both.every(Boolean)){
    const compare=btn('Сличить приказы',()=>{
      for(const button of list.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button===compare));
      details.replaceChildren(group('orders-compare',...both.map(({id,item})=>group('compare-sheet',
        el('p',papers[id].author,'stamp'),el('h3',item.name),el('blockquote',papers[id].text),el('p',papers[id].reliability,'satchel-note')))));
    });
    compare.className='compare-orders-button';
    list.prepend(compare);
  }
  select(records[0]);
  return group('satchel-layout',list,details);
}
function resourceBook(s) {
  const book=group('resource-book');
  for(const {key,name,description,limit,unit} of resources) {
    const row=group('resource-entry',group('resource-label',el('h3',name),
      el('strong',limit?s[key]+' / '+limit:s[key]+unit)),el('p',description));
    if(key===resourceFocus) row.classList.add('resource-current');
    if(key==='hp' && s.phase==='scene' && !s.onRoad && s.introFrame==null && s.hp<5){
      const remedies=group('row');
      const heal=(item)=>{game.resume();const before=game.snapshot();const success=game.heal(before.version,item);
        if(success){decisionFeedback=collectFeedback(before,game.snapshot());decisionSound.play(decisionFeedback);}
        menu('resources');
        overlay.prepend(el('p',success?'Перевязка помогла. Здоровье восстановлено на 1.':game.lastError,'notice'));};
      for(const item of ['linen','salve']) if(s.inventory.includes(item)) remedies.append(
        btn('Использовать: '+possessions.get(item).name,()=>heal(item)));
      if(s.treasury>=12) remedies.append(btn('Перевязать рану · 12 руб.',()=>heal(null)));
      if(remedies.childElementCount) row.append(remedies);
      else row.append(el('small','Нужен медицинский предмет или 12 рублей.','source'));
    }
    book.append(row);
  }
  const loyalties=el('details',null,'resource-entry');
  loyalties.append(el('summary','Поддержка фракций'));
  factions.forEach((f,i)=>loyalties.append(el('h3',f.name+' '+signed(s.company.favor[i])),el('p',factionTerms[i])));
  book.append(loyalties);
  return book;
}
function resourceLock(s,c) {
  const {minInfluence,minSupplies,...other}=c.requires;
  if(!satisfies(s,other) || !(c.effects.removeItems || []).every(id=>s.inventory.includes(id))) return '';
  if(s.influence<(minInfluence || 0)) return 'Нужно влияние '+minInfluence+' · у вас '+s.influence;
  if(s.supplies<(minSupplies || 0)) return 'Нужно пайков: '+minSupplies+' · осталось '+s.supplies;
  const price=-(c.effects.money || 0);
  return s.treasury<price?'Нужно '+price+' руб. · в казне '+s.treasury:'';
}
function choiceStakes(c){
  const stakes=[];
  if(c.effects.money<0) stakes.push('Цена '+(-c.effects.money)+' руб.');
  if(c.effects.supplies<0 || c.time>1) stakes.push('Расход припасов');
  if(c.effects.hp<0) stakes.push('Риск для здоровья');
  if(c.effects.influence<0) stakes.push('Риск для влияния');
  if(c.requires.minInfluence) stakes.push('Влияние от '+c.requires.minInfluence);
  if(c.effects.battle) stakes.push('Важен дух полка');
  return stakes;
}
function render() {
  let s = game.snapshot();
  // Saves from the previous route could be waiting for a transfer within the same stop.
  const previousAct=scenes.get(s.visited.at(-1))?.act;
  if(s.onRoad && previousAct===s.act && game.arrive())s=game.snapshot();
  page.replaceChildren(); page.dataset.screen = view === 'story' ? s.phase : view;
  page.dataset.chapter=s.chapter;
  document.body.dataset.chapter=s.chapter;
  const chapter=chapterFor(s.chapter);
  document.title=view==='cover'?gameTitle:gameTitle+' · '+chapter.name;
  const ambient=artwork(chapter.ambient).src;
  if(background.getAttribute('src')!==ambient)background.src=ambient;
  page.className = view === 'story' && s.phase === 'scene' ? 'story' : '';
  $('chapter-name').textContent=chapterName(s.chapter);
  $('place').textContent = s.chapter===1?actNames[s.act] || 'Ноябрь 1700':chapter.stops[s.act].name;
  $('bag-count').textContent=String(new Set([...s.inventory,...s.documents.map(doc=>doc.id)]).size);
  $('casebook').hidden=!caseRouteFor(s);
  $('resources').replaceChildren(...resources.map(resource=>{
    const {key,name,limit,low,unit}=resource;
    const value=s[key];
    const field=btn('',()=>{resourceFocus=key;menu('resources');},'resource-stat'+(value<=low?' scarce':''));
    field.dataset.resource=key;
    field.append(el('span',name),el('strong',limit?value+' / '+limit:value+unit));
    const change=decisionFeedback.find(effect=>effect.key===key);
    if(key==='hp'){
      const hearts=el('span',null,'health-hearts');hearts.setAttribute('aria-hidden','true');
      for(let n=0;n<limit;n++)hearts.append(el('span','♥',n<value?'filled':null));
      field.append(hearts);
    } else if(limit) {
      const meter=el('span',null,'resource-meter');meter.setAttribute('aria-hidden','true');
      const fill=el('i');fill.style.width=(value/limit*100)+'%';
      if(change)fill.style.setProperty('--previous-level',((value-change.delta)/limit*100)+'%');
      meter.append(fill);field.append(meter);
    }
    if(change) {
      field.classList.add(change.delta>0?'resource-up':'resource-down');
      field.append(el('span',signed(change.delta),'resource-change'));
    }
    return field;
  }));
  const reactions=decisionFeedback.filter(effect=>effect.key==='favor');
  $('faction-feedback').replaceChildren(...reactions.map(({name,delta})=>
    el('span',name+' '+signed(delta),delta>0?'support-up':'support-down')));
  $('faction-feedback').hidden=!reactions.length;
  decisionFeedback=[];

  notice(message);
  const closing=view==='story' && s.phase==='ending' && !s.receiptCard && s.closingFrame!=null;
  const film=view==='story' && (s.introFrame!=null || closing);
  document.body.classList.toggle('in-film',film);
  document.body.classList.toggle('on-cover',view==='cover');
  document.body.dataset.atmosphere=film || view==='cover'?'cinema':
    s.onRoad || s.phase==='ending' || s.phase==='death'?'road':'camp';

  if(view==='cover') showCover();
  else if (view === 'story') {
    if (film) showCinematic(s,closing);
    else if (s.receiptCard) showOutcomeCard(s);
    else if (s.onRoad && s.phase==='scene') showTravel(s);
    else if (s.phase === 'scene') showScene(s);
    else if (s.phase === 'events') showEvents(s);
    else showResult(s);
  }
  markStage(page,[page.dataset.screen,s.chapter,s.sceneId,s.introFrame,s.closingFrame,s.receiptCard,s.endingId].join(':'));
}
function showCover() {
  const title=el('h1',null,'cover-wordmark');
  title.setAttribute('aria-label',gameTitle);
  title.append(el('span','Эхо','cover-title-echo'),el('strong','павших'),el('span','Государев приказ','cover-subtitle'));
  const seal=el('img',null,'cover-seal');seal.src='./assets/v8/regimental-crest.png';seal.alt='';
  const begin=btn('Начать',()=>commit(()=>game.setIntro(0),'story'),'primary cover-start');
  const illustration=img('campaign-battle');
  illustration.fetchPriority='high';
  page.append(group('book-cover',illustration,group('cover-copy',
    group('cover-lockup',seal,title),el('p','Северная война · 1700–1721','cover-period'),begin)));
  new Image().src=artwork(chapterFor(1).prologue[0].art).src;
}
const signed=delta=>(delta>0?'+':'')+delta;
function companyLine(s) {
  return 'С вами '+s.company.roster.map(id=>people.get(id).name).join(', ')+'.';
}
function showCinematic(s,closing=false) {
  page.dataset.screen='cinematic'; page.className='';
  const chapter=chapterFor(s.chapter);
  const slides=closing?chapter.closing:chapter.prologue;
  const index=closing?s.closingFrame:s.introFrame, slide=slides[index];
  const last=index===slides.length-1;
  if(s.chapter===1 && castingSeed!==s.seed && s.company.source!=='live' && model.available()){
    castingSeed=s.seed;
    castCompany(s).then(ids=>{
      const now=game.snapshot();
      if(now.seed===s.seed && ids && game.assemble(ids,now.version))
        page.querySelector('.film-roster')?.replaceChildren(companyLine(game.snapshot()));
    });
  }
  const film=group('cinematic',img(slide.art));
  if(slide.map) film.classList.add('film-with-map');
  const position=group('film-position',el('span',`Кадр ${index+1} из ${slides.length}`));
  const markers=group('film-frames');
  markers.setAttribute('aria-hidden','true');
  for(let frame=0;frame<slides.length;frame++){
    markers.append(el('i',null,frame===index?'current':frame<index?'seen':null));
  }
  position.append(markers);
  const next=btn(last?(closing?(chapter.final?'Открыть итог кампании':'Открыть итог главы'):chapter.enter):'Дальше',()=>{
    const advanced=closing?game.advanceEpilogue():game.setIntro(last?null:index+1);
    if(!advanced) return notice(game.lastError);
    render();
    window.scrollTo(0,0);
    page.querySelector('h1,[data-choice]')?.focus({preventScroll:true});
  },'primary');
  const title=el('h1',slide.title);
  title.tabIndex=-1;
  if(slide.briefing==='resources'){
    const guide=group('field-guide',img(slide.art,'guide-cover'),group('guide-heading',
      el('p',slide.date,'kicker'),title,el('p','На каждой стоянке разберите местные дела. Выберите одну карту и прочтите результат. Когда отряд покинет стоянку, к её делам вы уже не вернётесь.')));
    const stats=group('guide-resources',...resources.map(({key,name,description})=>{
      const entry=group('guide-stat',el('h2',name),el('p',description));entry.dataset.resource=key;
      return entry;
    }));
    guide.append(stats,group('film-footer',next,position));
    page.append(guide);
    return;
  }
  if(slide.briefing==='factions'){
    page.append(councilTutorial(s,title,slide,group('film-footer',next,position)));
    return;
  }
  if(slide.briefing==='agreements'){
    const example=councilOption(scenes.get('first_watch'));
    page.append(group('field-guide',img(slide.art,'guide-cover'),group('guide-heading',
      el('p',slide.date,'kicker'),title,el('p','Солдаты знают людей по именам, писарь знает, какие бумаги примет штаб, а возчики знают, сколько выдержит обоз. В некоторых сценах двое советников могут собрать совместное решение.')),
      group('guide-resources agreement-lessons',
        group('guide-stat',el('h2','Выслушать двоих'),el('p','Под советом указано, кого спросить. После разговора с обоими откроется ещё одна карта. Например, солдаты назовут пропавших по именам, а писарь заверит общий список.')),
        group('guide-stat',el('h2','Сохранить поддержку'),el('p','При совместном приказе обе стороны считают, что вы к ним прислушались. У такого решения может быть цена в припасах или свои условия.')),
        group('guide-stat',el('h2','Не оставлять спор без ответа'),el('p','Три общих совета без разговора с советниками ослабляют дух полка. Один разговор прерывает эту цепочку. Фракция с низкой поддержкой может открыто возразить, даже если выслушали её представителей.'))),
      group('guide-agreement-example',el('p','Пример совместного приказа','kicker'),el('h2',example.label),el('p',example.terms)),
      group('film-footer',next,position)));
    return;
  }
  const prior=outcomes.get(s[chapter.previousEnding]);
  const bridge=last && !closing && prior?
    el('p',chapter.from+' · «'+prior.title+'». '+campaignBridge(s),'film-roster'):null;
  const narration=slide.personal?chapterAftermath[s.chapter](s):slide.text;
  film.append(group('film-caption',el('p',slide.date,'kicker'),title,el('p',narration,'lead'),
    bridge,group('film-footer',next,position)));
  if(slide.map) film.append(campaignMap(slide.map));
  page.append(film);
  const nextSlide=slides[index+1];
  if(nextSlide) new Image().src=artwork(nextSlide.art).src;
}
function councilTutorial(s,title,slide,footer){
  const opening=scenes.get('satchel');
  const choices=opening.choices;
  const council=group('faction-guide',
    group('faction-guide-heading',el('p',slide.date,'kicker'),title,el('p',
      'На общем совете три группы сами предлагают карты. В обычной сцене откройте «Посоветоваться с отрядом» и выберите, кого спросить. Можно возразить своими словами. Приказ вступит в силу, когда вы выберете карту.')),
    img(slide.art,'faction-guide-art'));
  const seats=group('guide-factions');
  for(const [i,faction] of factions.entries()){
    const person=people.get(s.company.roster[i]);
    const portrait=img(person.art);portrait.alt='';
    seats.append(group('guide-side',portrait,group('',el('strong',faction.name),
      el('p',person.name),el('p',factionTerms[i]))));
  }
  const preview=group('guide-simulation-result',el('p','Нажмите на один из вариантов, чтобы увидеть реакцию совета.'));
  preview.setAttribute('aria-live','polite');
  const buttons=group('guide-simulation-cards');
  function tryOrder(choice){
    const trial={...s,company:{...s.company, favor:[0,0,0],silence:0,heard:{}}};
    for(const i of factions.keys())trial.company.heard[i]=factionDemand(trial,opening,choices,i);
    resolveCouncil(trial,choice,true,true);
    const rewards=resources.filter(({key})=>trial[key]!==s[key]).map(({key,name})=>name+' '+signed(trial[key]-s[key]));
    const reactions=factions.map((faction,i)=>group(trial.company.favor[i]>0?'guide-agrees':'guide-disagrees',
      el('strong',faction.name),el('span',signed(trial.company.favor[i]))));
    preview.replaceChildren(group('guide-reactions',...reactions),el('p',rewards.join(' · ')));
    for(const button of buttons.children)button.setAttribute('aria-pressed',String(button.dataset.sample===choice.id));
  }
  for(const choice of choices){
    const option=btn(choice.label,()=>tryOrder(choice));
    option.dataset.sample=choice.id;option.setAttribute('aria-pressed','false');
    buttons.append(option);
  }
  council.append(seats,group('guide-simulation',el('h2','Репетиция совета'),
    el('p','Попробуйте любой приказ. Настоящий выбор вы сделаете в лагере.'),buttons,preview),
    el('p','Поддержка растёт у тех, кто рекомендовал выбранную карту, и падает у несогласных. Если долго идти против одной группы, она может открыто возразить на общем совете. Слишком сильный перекос в поддержке ослабляет влияние.','guide-pressure'),footer);
  return council;
}
function campaignBridge(s){
  if(s.chapter===5){
    const memory={
      poltava_people:'Береговую смену вам поручили после службы у Ворсклы. Здесь снова ждут тех, кого видно издалека по одной только лодке.',
      poltava_record:'Вы привезли роспись с Ворсклы. Ева просит держать её под рукой, пока она сверяет имена.',
      poltava_convoy:'Ваши возчики довезли бумаги и запас к гавани. Теперь их ждут на складе у пристани.'
    };
    return memory[s.poltavaEnding]+' '+companyLine(s);
  }
  if(s.chapter===4){
    const memory={
      lesnaya_people:'У оврага вас узнают люди, которых ваша смена приняла у Лесной.',
      lesnaya_record:'В полковой сумке лежит ведомость из Лесной. Она ещё может пригодиться тем, кого потеряли по дороге.',
      lesnaya_supply:'Возчики с Лесной сохранили ваши расписки. У оврага к ним ещё можно обратиться.'
    };
    return memory[s.lesnayaEnding]+' '+companyLine(s);
  }
  if(s.chapter===3){
    const entrusted=s.flags.includes('ladoga_report')?'Штаб снова ждёт от вас донесения, которое выдержит сверку.':
      s.flags.includes('ladoga_word_kept')?'Семьи у переправы ещё помнят, что вы выполнили обещание о раненых.':
      'У лесного дозора вас ждут люди, с которыми вы служили на Ладоге.';
    return entrusted+' '+companyLine(s);
  }
  if(s.narvaEnding==='captured')return 'После обмена пленными вас направили помогать береговой смене.';
  if(s.narvaEnding==='crossed')return 'Вы прибываете в полк как посредник при обмене людьми между берегами.';
  if(s.narvaEnding==='resigned')return 'Вы прибыли с нанятыми перевозчиками, как частное лицо.';
  if(s.narvaEnding==='indicted')return 'Надзор ещё не снят. Ведомости за вами будет проверять прикомандированный писарь.';
  return 'На причале с вами снова те, кто вышел из-под Нарвы.';
}
function noteburgAftermath(s){
  const result=outcomes.get(s.endingId).text;
  const recollection=s.flags.includes('ladoga_word_kept')?'Белов передал семьям ответ, за который вы поручились у ночного огня.':
    s.flags.includes('ladoga_word')?'У ночного огня вы обещали место каждому раненому. В полку ещё ждут, когда сверят оставшиеся имена.':
    s.flags.includes('ladoga_truce')?'В донесении остался порядок последнего рейса, который Ева огласила обоим берегам.':'';
  return [result,recollection].filter(Boolean).join(' ');
}
function lesnayaAftermath(s){
  return [outcomes.get(s.endingId).text,
    s.flags.includes('lesnaya_rescue')?'У переправы приняли людей, за которыми вы отправили смену.':'На полевой стоянке составили список тех, кого ещё ищут.',
    s.flags.includes('lesnaya_aid')?'До переправы у Варвары оставались сухие повязки.':'',
    s.flags.includes('lesnaya_report')?'Сверенную копию описи передали в штаб.':'Опись осталась у полкового писаря.',
    s.flags.includes('lesnaya_letter')?'Ева взяла с собой записку шведского обозного.':''].filter(Boolean).join(' ');
}
function poltavaAftermath(s){
  return [outcomes.get(s.endingId).text,
    s.flags.includes('poltava_rescue')?'В списке лазарета остались имена тех, за кем вы послали смену.':'',
    s.flags.includes('poltava_aid')?'Дополнительная вода позволила лекарке открыть второй стол для перевязок.':'',
    s.flags.includes('poltava_public')?'У семей осталась подтверждённая копия росписи.':'Имена, которые не удалось сверить, оставили для следующей смены.',
    s.flags.includes('poltava_boat')?'На пристани записали ответственных за лодки.':''].filter(Boolean).join(' ');
}
function nystadNotes(s){
  return [
    s.flags.includes('nystad_letters_home')?'Гонец уже увёз первые вести в дальние дворы.':'',
    s.flags.includes('nystad_register')?'Оба берега получили по экземпляру росписи.':'',
    s.flags.includes('nystad_narva')?'В книге осталась копия приказа из-под Нарвы.':
      s.flags.includes('nystad_poltava')?'В новую книгу вложили роспись с Ворсклы.':''].filter(Boolean);
}
const chapterAftermath={2:noteburgAftermath,3:lesnayaAftermath,4:poltavaAftermath,
  5:s=>[outcomes.get(s.endingId).text,...nystadNotes(s)].join(' ')};
function showOutcomeCard(s) {
  page.dataset.screen='consequence';page.className='aftermath';
  const [,postId,taskId]=s.receiptCard.split(':');
  const post=campPosts.find(p=>p.id===postId);
  const scene=post ? {...post,title:post.place} : scenes.get(s.visited.at(-1));
  const choice=sceneChoices(scene).find(c=>c.id===(post?taskId:s.receiptCard));
  const turn=group('turn-card');
  const front=group('turn-front',img(choiceArt(scene,choice)),el('h2',choice.label));
  front.setAttribute('aria-hidden','true');
  const copy=group('turn-copy',el('p',scene.title,'kicker'),el('h1',choice.label),el('p',choice.result,'lead'));
  const plate=img(scene.art,'turn-plate');plate.alt='';
  const back=group('turn-back',plate,copy);
  const before=s.receiptBefore;
  const decision=s.journal.findLastIndex(j=>j.kind==='decision' && j.sceneId===scene.id);
  const observed=post?null:s.journal[decision]?.resourceChanges;
  const ledger=outcomeResources(observed ?? visibleResourceChanges(before,s));
  if(ledger)copy.append(group('outcome-section',el('h2','Ресурсы после решения'),ledger));
  if(Array.isArray(before?.inventory)) {
    const gained=s.inventory.filter(id=>!before.inventory.includes(id));
    const lost=before.inventory.filter(id=>!s.inventory.includes(id) && possessions.has(id));
    const documents=Array.isArray(before.documents)?s.documents.filter(doc=>!before.documents.includes(doc.id) && !gained.includes(doc.id)):[];
    if(gained.length || lost.length || documents.length){
      const items=el('ul',null,'outcome-items');
      for(const [ids,label] of [[gained,'Получено'],[lost,'Выбыло']]){
        for(const id of ids){
          const image=img(itemArt[id] || 'archive');
          image.alt='';
          const item=el('li');
          item.append(image,group('',el('small',label),el('strong',possessions.get(id).name)));
          items.append(item);
        }
      }
      for(const doc of documents){
        const thumbnail=img('letter');thumbnail.alt='';
        const item=el('li');
        item.append(thumbnail,group('',el('small','Записано'),el('strong',doc.title)));
        items.append(item);
      }
      copy.append(group('outcome-section',el('h2','Полковая сумка'),items));
    }
    if(gained.length || documents.length)copy.append(btn('Заглянуть в сумку',()=>menu('satchel'),'satchel-outcome'));
  }
  turn.append(front,back);page.append(turn);
  const caseRoute=caseRouteFor(s);
  if(caseRoute && [caseRoute.intake,caseRoute.hearing,caseRoute.final].includes(scene.id)){
    const filed=scene.id===caseRoute.hearing && s.flags.includes(caseRoute.proof);
    page.append(group('case-slip',el('span',filed?caseRoute.statement:'Решение занесено в дело о приказах'),
      btn('Открыть дело',()=>menu('casebook'),'quiet')));
  }
  const protocol=post?null:councilProtocol(s,scene.id);
  if(protocol)page.append(protocol);
  const findings=post?null:observationRecord(s.journal[decision]);
  if(findings)page.append(findings);
  const extra=post?[]:s.journal.slice(decision+1).filter(j=>!['ending','death','council-position'].includes(j.kind));
  if(extra.length) page.append(receipt(extra));
  const changingStop=s.phase==='events' && !post && s.act!==scene.act;
  page.append(group('outcome-footer',changingStop?group('',el('p','Следующая стоянка','kicker'),
    el('strong',placeInChapter(s.chapter,s.act).name)):null,
    btn(s.phase!=='events'?(s.phase==='ending' && s.closingFrame!=null?'Смотреть эпилог':'Узнать судьбу офицера'):changingStop?'Продолжить поход':'К следующей встрече',advanceStory,'primary')));
}
function advanceStory(){commit(()=>game.continueStory({compactTravel:true}));}
function showTravel(s) {
  page.className='';page.dataset.screen='travel';
  const previous=scenes.get(s.visited.at(-1));
  const chapter=chapterFor(s.chapter),route=chapter.stops;
  const event=scenes.get(s.sceneId), to=route[event.act], fromIndex=previous?.act ?? Math.max(0,event.act-1);
  const from=route[fromIndex];
  const rationCost=travelRations(s);
  page.append(group('travel-heading',group('',el('p',(to.date??actNames[event.act])+' · Стоянка '+(event.act+1)+' из '+route.length,'kicker'),
    el('h1',to.name)),group('travel-endpoints',el('small','Предыдущая стоянка'),
    el('strong',from.name))));
  const motionKey=[s.seed,s.chapter,fromIndex,event.act].join(':');
  const map=marchMap(fromIndex,event.act,img(chapter.atlas),motionKey!==motionPlayed,
    index=>selectStop(index),route,chapter.region);
  motionPlayed=motionKey;
  const unheard=s.company.favor.findIndex(favor=>favor<=-2);
  const concern=s.supplies<=15?'Пайков осталось мало. Долгая задержка ударит по духу полка.':
    s.hp<=2?'Раны дают о себе знать. Перевязаться можно через окно здоровья.':
    roadConcerns[unheard] ?? (s.morale<55?'Люди идут молча. На привалах спорят, кого посадить на следующую подводу.':'');
  const arrival = group('arrival-bar',img(event.art),group('arrival-copy',
    el('p','Цель перехода','kicker'),el('p',to.brief ?? openingBriefs[event.id] ?? actBriefs[event.act],'arrival-purpose'),
    rationCost?el('p',s.supplies<rationCost?'Пайков на дорогу не хватает. Дух полка снизится.':
      s.supplies===rationCost?'На дорогу уйдут последние пайки. Дух полка снизится.':
        'На дорогу уйдёт '+rationCost+' пайка.','arrival-rations'):null,
    concern?el('p',concern,'arrival-concern'):null,
    group('arrival-meeting',el('p','Следующая встреча · '+people.get(event.npc).name,'kicker'),el('h2',event.title)),
    btn('Войти в сцену',()=>commit(()=>{
      if(!game.arrive())return false;
      decisionFeedback=collectFeedback(s,game.snapshot());
      return true;
    }),'primary')));
  const itinerary=el('ol',null,'march-itinerary');
  const note=group('march-note');note.id='march-note';note.setAttribute('aria-live','polite');
  const visited=s.visited.map(id=>scenes.get(id));
  const selectStop=index=>{
    const stop=route[index];
    const scenesHere=visited.filter(scene=>scene.act===index && (scene.chapter??1)===s.chapter);
    let detail='Сюда направляется отряд.';
    if(index!==event.act) detail=scenesHere.length?
      'Последняя сцена здесь — «'+scenesHere.at(-1).title+'».':'Отряд ещё не добрался до этой стоянки.';
    note.replaceChildren(el('strong',stop.name),el('span',detail));
    for(const [i,button] of itinerary.querySelectorAll('button').entries())
      button.setAttribute('aria-pressed',String(i===index));
    for(const [i,pin] of map.querySelectorAll('.atlas-stop').entries()){
      pin.setAttribute('aria-pressed',String(i===index));
      pin.classList.toggle('atlas-inspected',i===index && i!==event.act);
    }
  };
  for(const [index,stop] of route.entries()){
    const control=btn(stop.name,()=>selectStop(index));
    control.setAttribute('aria-controls','march-note');
    const item=el('li');item.append(control);
    if(index===event.act){item.classList.add('current');item.setAttribute('aria-current','step');}
    itinerary.append(item);
  }
  selectStop(event.act);
  page.append(group('march-layout',group('route-sheet',map,itinerary,note),arrival));
}

const openingConsequences={
  wax:'Оба листа видели свидетели. Лукин просит проверить печать, прежде чем разговор о двух приказах дойдёт до остальных.',
  seam:'У дверей услышали только приказ держаться. Второй лист остался в вашем кафтане, а кафтан уже взяли сушить.',
  tongs:'Писарь принял сумку под расписку. Теперь Волков ждёт у донесения: штаб должен знать, кто принял командование.'
};

function showScene(s) {
  const e = scenes.get(s.sceneId);
  if (draftScene !== e.id) { draft = ''; draftScene = e.id; reply = null; freeOpen = false; }
  const npc = people.get(e.npc);
  const speaker = group('speaker',img(npc.art),group('',el('strong',npc.name+' · '+npc.role),el('blockquote','«'+e.quote+'»')));
  const artKey = e.id === 'satchel' ? 'satchel-prologue' : e.art;
  if (s.sceneHook) page.append(el('p',s.sceneHook,'receipt scene-hook'));
  const hero = frame(artKey,e.line,e.title,e.text,speaker,s.chapter===1 && e.act===0 ? 'Под Нарвой · ноябрь 1700' : undefined);
  const where=placeInChapter(s.chapter,e.act), previous=scenes.get(s.visited.at(-1));
  if(where && e.id!=='satchel') {
    const latest=s.journal.findLast(entry=>entry.kind==='decision');
    const context=previous?.line!==e.line?localPurposes[e.line]:'';
    const location=group('scene-location',el('span',where.name,'kicker'),where.date?el('span',where.date):context?el('span',context):null);
    if(latest?.compactReceipt){
      const quick=el('details',null,'quick-decision');
      const caption=group('previous-outcome',el('span','Предыдущее решение','kicker'),el('strong',latest.title));
      if(latest.resourceChanges?.length)caption.append(el('span',latest.resourceChanges.map(({key,before,after})=>
        resourceNames[key]+' '+signed(after-before)).join(' · '),'previous-deltas'));
      const summary=el('summary');summary.append(caption);
      quick.append(...[summary,el('p',latest.text),observationRecord(latest),councilProtocol(s,latest.sceneId)].filter(Boolean));
      page.append(location,quick);
    } else page.append(location);
  }
  const openingConsequence=previous?.id==='satchel' && openingConsequences[e.id];
  if(openingConsequence)page.append(group('scene-location',
    el('span','После первого приказа','kicker'),el('span',openingConsequence)));
  page.append(hero);
  if(e.id.startsWith('case_')) page.append(group('case-slip',
    el('span',caseRouteFor(s)?.title || 'Дело о приказах','kicker'),
    btn('Сверить записи',()=>menu('casebook'),'quiet')));
  if(e.id==='finalhearing' && s.flags.includes(caseRouteFor(s)?.proof)) {
    page.append(el('p','Доказательства приняты. Если понесёте прошение сами, сможете довести дело о приказах до отдельного оглашения.','case-slip'));
  }
  const words=speaker.querySelector('blockquote');
  if(model.available() && !s.paused && !overlay.open) {
    arrivalModel.cancel();
    const cached=lastSceneLine?.version===s.version && lastSceneLine.sceneId===e.id;
    const response=cached?Promise.resolve(lastSceneLine):arrivalModel.respond(game,'Офицер пришёл на встречу.',true);
    response.then(r=>{
      if(!speaker.isConnected || s.version!==game.snapshot().version || !r) return;
      if(r.mode==='live') {
        lastSceneLine=arrivalReply=r; words.textContent='«'+r.text+'»';
        const voices=(r.voices || []).map(v=>el('blockquote',people.get(v.id).name+' — '+v.text));
        words.after(...voices);
      }
    });
  }
  const choices = game.availableChoices();
  if(e.id==='satchel') page.append(group('order-papers',
    group('order-slip',el('span','Первый приказ','kicker'),el('strong','Держать позицию до смены.')),
    group('order-slip',el('span','Второй приказ','kicker'),el('strong','Собрать остатки полка и уходить.'))));
  const hand=group('story-hand');
  cardLight(hand);
  const pivotal=isCouncilMoment(e.id);
  const publicOpinions=pivotal && choices.length ?
    factions.map((_,i)=>s.company.heard[i] || factionDemand(s,e,choices,i)) : [];
  const lead=heading('Ваше решение');
  const deck=group('choice-desk',lead,hand,el('p','Стрелки выбирают карту, Enter отдаёт приказ.','hand-keyboard-hint'));
  const table=group('decision-table');
  if(e.id==='satchel') lead.append(el('p','Карта определит, кто увидит бумаги и куда вы пойдёте после совета.','first-brief'));
  page.append(table);
  const company=showCouncil(s,e,choices,hand,publicOpinions);
  table.append(company,deck);
  const allowed=new Set(choices.map(c=>c.id));
  const visibleChoices=sceneChoices(e).map(c=>({c,locked:resourceLock(s,c)}))
    .filter(({c,locked})=>allowed.has(c.id)||(locked && (!c.allies || c.allies.every(index=>s.company.heard[index]))));
  for(const {c,locked} of visibleChoices){
    const b=card(choiceArt(e,c),c.label,async()=>{
      if(hand.dataset.choosing)return;
      await liftChoice(hand,b);
      if(!hand.isConnected)return;
      if(s.version!==game.snapshot().version || !choose(c.id,s.version))render();
    },{type:'choice',id:c.id});
    if(c.allies)b.append(el('small','Совместный приказ','council-card-mark'));
    if(locked) {
      b.disabled=true;
      b.removeAttribute('data-choice');
      b.classList.add('locked-choice');
      b.append(el('small',locked,'choice-stake'));
    } else {
      const stakes=choiceStakes(c);
      if(stakes.length)b.append(el('small',stakes.join(' · '),'choice-stake'));
      const evidence=cardItems(c);
      if(evidence.length)b.append(el('small',evidence.map(id=>possessions.get(id).name).join(' · '),'card-evidence'));
    }
    const opinions=pivotal?Object.entries(publicOpinions):Object.entries(s.company.heard);
    const supporters=opinions.filter(([index,a])=>a.card===c.id || c.allies?.includes(Number(index)));
    if(supporters.length)b.append(group('card-support',...supporters.map(([i])=>{
      const seal=el('small',factions[i].name,'supporter faction-ink');
      seal.dataset.faction=i;
      return seal;
    })));
    hand.append(b);
  }
  const usable=()=>[...hand.querySelectorAll('button[data-choice]:not(:disabled)')];
  hand.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
    const cards=usable(), current=cards.indexOf(document.activeElement);
    if(current<0)return;
    event.preventDefault();
    const step=['ArrowLeft','ArrowUp'].includes(event.key)?-1:1;
    cards[(current+step+cards.length)%cards.length].focus();
  });
  const details=sceneObservations(e.id);
  if(details.length)hero.append(inspectScene(e,details,hand,choices));
  const free=el('details',null,'free');
  free.open=freeOpen;
  free.addEventListener('toggle',()=>{if(free.isConnected)freeOpen=free.open;});
  const inside=group('');
  free.append(el('summary','Сказать своими словами'),inside);deck.append(free);showForm(inside,s,npc);
}
function inspectScene(e,details,hand,choices){
  if(inspection.scene!==e.id)inspection={scene:e.id,open:false,selected:null,seen:new Set()};
  const panel=el('details',null,'inspection');
  panel.open=inspection.open;
  panel.addEventListener('toggle',()=>{if(panel.isConnected)inspection.open=panel.open;});
  const count=el('small',null,'inspection-count');
  const headline=el('summary');headline.append(el('span','Присмотреться'),count);
  const note=group('inspection-note');
  const controls=group('inspection-controls');
  const buttons=details.map((detail,index)=>btn(detail.label,()=>show(index),'inspection-object'));
  controls.append(...buttons);
  function show(index){
    inspection.selected=index;
    if(index!==null)inspection.seen.add(index);
    count.textContent=inspection.seen.size ? 'Осмотрено '+inspection.seen.size+' из '+details.length : 'Детали сцены';
    for(const [i,button] of buttons.entries()){
      button.setAttribute('aria-pressed',String(i===index));
      button.classList.toggle('seen',inspection.seen.has(i));
    }
    const detail=details[index];
    const related=new Set((detail?.cards??[]).map(number=>e.id+'.'+number));
    const targets=choices.filter(card=>related.has(card.id));
    for(const card of hand.children)card.classList.toggle('card-observed',related.has(card.dataset.choice));
    if(!detail){
      note.replaceChildren(el('p','Выберите, что осмотреть.'));
      return;
    }
    const art=img(detail.art || e.art);art.alt='';
    const finding=el('p',detail.text);
    finding.setAttribute('role','status');
    const copy=group('inspection-copy',el('h2',detail.label),finding);
    if(targets.length)copy.append(group('inspection-links',el('small','Связанные решения'),
      ...targets.map(card=>btn(card.label,()=>{
        const target=[...hand.children].find(button=>button.dataset.choice===card.id && !button.disabled);
        target?.focus();
      }))));
    note.replaceChildren(art,copy);
  }
  panel.append(headline,group('inspection-surface',controls,note));
  show(inspection.selected);
  return panel;
}
function showCouncil(s,e,choices,hand,publicOpinions) {
  const pivotal=publicOpinions.length>0;
  if(councilState.scene!==e.id)councilState={scene:e.id,open:pivotal,side:0,drafts:[]};
  let pendingFaction=null;
  const council=el('details',null,'council-chamber compact-council');
  council.open=councilState.open;
  council.addEventListener('toggle',()=>{if(council.isConnected)councilState.open=council.open;});
  const summary=el('summary');
  summary.append(el('span',pivotal?'Совет перед приказом':'Посоветоваться с отрядом'),
    el('small',pivotal?'Три стороны ждут ответа':'Выберите, кого выслушать'));
  council.append(summary);
  if(e.id==='satchel')council.append(el('p',
    'Выслушайте любую сторону. Советник предложит карту, а вы можете возразить. Фракции запомнят, чьего совета вы придерживались.',
    'council-silence'));
  if(pivotal && s.company.silence>0 && !Object.keys(s.company.heard).length){
    council.append(el('p',s.company.silence===2?'Два общих совета прошли без разговора. Если сейчас никого не спросить, упадёт дух полка.':
      'На прошлом общем совете вы ни с кем не поговорили.','council-silence'));
  }
  const surface=group('council-surface');
  const art=img(chapterFor(s.chapter).councilArt??'council-winter','council-backdrop');
  art.alt='';
  const bench=group('council-bench');
  const viewer=group('council-viewer');
  surface.append(art,bench,viewer);council.append(surface);
  const members=s.company.roster.map((id,i)=>{
    const person=people.get(id);
    const member=btn('',()=>chooseSide(i),'council-member faction-ink');
    const portrait=img(person.art);portrait.alt='';
    member.dataset.faction=String(i);
    const warning=s.company.favor[i]<=-2;
    member.append(portrait,group('',el('strong',factions[i].name),
      el('span',person.name),warning || s.company.heard[i]?el('small',warning?'Недовольны':'Выслушан',warning?'faction-warning':null):null));
    bench.append(member);return member;
  });
  bench.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();
    const step=['ArrowLeft','ArrowUp'].includes(event.key)?-1:1;
    const next=(councilState.side+step+members.length)%members.length;
    chooseSide(next);
    members[next].focus();
  });
  function focusCouncilCard(id){
    const selection=[...hand.children].find(button=>button.dataset.choice===id);
    if(!selection)return;
    hand.querySelector('.card-recommended')?.classList.remove('card-recommended');
    selection.focus({preventScroll:true});
    selection.classList.add('card-recommended');
    selection.scrollIntoView({block:'center',behavior:motionAllowed()?'smooth':'instant'});
  }
  async function consult(i,argument,button){
    if(pendingFaction!==null || hand.dataset.choosing)return;
    pendingFaction=i;
    button.disabled=true;button.textContent='Советник отвечает…';
    const reply=await hearCompany(s,e,choices,i,argument);
    // A choice already being turned takes precedence over a late consultation.
    if(!council.isConnected || hand.dataset.choosing || game.snapshot().version!==s.version)return;
    pendingFaction=null;
    if(!game.consult(i,reply,s.version,argument)){
      chooseSide(councilState.side);
      return;
    }
    councilState.drafts[i]='';
    const input=page.querySelector('#free-input');
    const editing=input===document.activeElement;
    const caret=editing?[input.selectionStart,input.selectionEnd]:null;
    freeOpen=page.querySelector('.free').open;
    cancelReply();
    render();
    const focusTarget=page.querySelector(editing?'#free-input':argument && councilState.side===i?'.council-statement':'.council-member[aria-pressed="true"]');
    focusTarget?.focus({preventScroll:true});
    if(caret)focusTarget?.setSelectionRange(...caret);
  }
  function chooseSide(i){
    councilState.side=i;
    hand.querySelector('.card-recommended')?.classList.remove('card-recommended');
    members.forEach((button,index)=>button.setAttribute('aria-pressed',String(index===i)));
    const person=people.get(s.company.roster[i]), faction=factions[i], answer=s.company.heard[i];
    const advice=answer || publicOpinions[i];
    const target=choices.find(c=>c.id===advice?.card);
    const comment=group('voice council-statement',group('',el('p',faction.name,'kicker'),
      el('h3',person.name)));
    comment.tabIndex=-1;
    if(answer?.argument)comment.lastChild.append(group('council-last-word',el('small','Ваш довод'),el('p',answer.argument)));
    comment.lastChild.append(advice?el('blockquote','«'+advice.text+'»'):el('p',faction.motive,'council-intention'));
    const actions=group('council-actions');
    if(!answer && choices.length){
      const ask=btn(pendingFaction===i?'Советник отвечает…':'Спросить совета',()=>consult(i,'',ask),'primary');
      ask.disabled=pendingFaction!==null;
      actions.append(ask);
    }
    if(target){
      actions.append(btn('Перейти к карте',()=>focusCouncilCard(target.id)));
    }
    const motive=el('details',null,'council-motive');
    motive.append(el('summary','Чего они хотят'),el('p',faction.motive+'. '+factionTerms[i]));
    motive.append(el('p','Поддержка '+signed(s.company.favor[i]),'council-support'));
    if(s.company.favor[i]<=-2)motive.append(el('p',pivotal?'Если отклонить их совет, они могут возразить открыто.':'Недовольство может вылиться в открытый спор на следующем общем совете.','faction-warning'));
    const debate=el('details',null,'council-debate');
    debate.open=!!answer?.argument || !!councilState.drafts[i];
    if(choices.length){
      const form=el('form');
      const input=el('textarea');input.id='faction-argument';input.rows=2;input.maxLength=400;
      input.placeholder='Например: я не хочу оставлять раненых у переправы.';
      input.value=councilState.drafts[i] || '';
      input.readOnly=pendingFaction!==null;
      const send=el('button',pendingFaction===i?'Советник отвечает…':'Передать довод','primary');
      send.type='submit';send.disabled=pendingFaction!==null;
      input.addEventListener('input',()=>{councilState.drafts[i]=input.value;});
      form.addEventListener('submit',event=>{
        event.preventDefault();
        if(pendingFaction!==null || hand.dataset.choosing)return;
        const argument=input.value.trim();
        if(argument){input.readOnly=true;consult(i,argument,send);}
        else input.focus();
      });
      const label=el('label','Что вы возразите?');label.htmlFor=input.id;
      form.append(label,input,send);
      debate.append(el('summary','Привести свой довод'),form);
    }
    viewer.replaceChildren(...[comment,target?group('council-recommendation',el('small','Рекомендует','kicker'),
      el('strong',target.label)):null,actions,choices.length?debate:null,motive].filter(Boolean));
  }
  chooseSide(councilState.side);
  const agreement=councilOption(e);
  if(agreement){
    const involved=group('agreement-sides',...agreement.allies.map(index=>{
      const member=btn(factions[index].name+(s.company.heard[index]?' · выслушан':''),()=>{
        chooseSide(index);members[index].focus({preventScroll:true});
      },s.company.heard[index]?'agreement-heard':null);
      return member;
    }));
    const open=choices.some(c=>c.id===agreement.id);
    const left=agreement.allies.filter(index=>!s.company.heard[index]).length;
    council.append(group('agreement-brief',el('p','Совместный приказ','kicker'),
      el('strong',agreement.label),el('p',agreement.terms),involved,
      el('p',open?'Карта открыта':left?'Нужно выслушать: '+left:resourceLock(s,agreement),'agreement-status'),
      open?btn('К совместному приказу',()=>focusCouncilCard(agreement.id),'agreement-jump'):null));
  }
  if(choices.length){
    const compare=el('details',null,'council-compare');
    compare.open=!!councilState.compare;
    compare.addEventListener('toggle',()=>{if(compare.isConnected)councilState.compare=compare.open;});
    compare.append(el('summary','Сравнить три позиции'),group('protocol-sheets',...factions.map((faction,i)=>{
      const answer=s.company.heard[i] || publicOpinions[i];
      const target=choices.find(c=>c.id===answer?.card);
      return group('protocol-position',el('span',faction.name,'stamp'),el('strong',target?.label ?? 'Ещё не высказались'),
        btn('Выслушать',()=>{chooseSide(i);members[i].focus({preventScroll:true});viewer.scrollIntoView({block:'nearest',behavior:motionAllowed()?'smooth':'instant'});}));
    })));
    council.append(compare);
  }
  return council;
}
function choiceArt(e,c){
  if(c.allies)return c.art;
  if(e.chapter>1){
    if(c.art==='aid')return 'infirmary';
    if(c.art==='travel')return ({2:'noteburg-ferry',3:'lesnaya-wagons',4:'poltava-path',5:'nystad-harbor'})[e.chapter] ?? c.art;
    return c.art;
  }
  return c.id.includes('.')?actionArt(c.id):c.art;
}
function showForm(box,s,npc) {
  box.replaceChildren();
  const input = el('textarea');
  input.id = 'free-input'; input.rows = 1; input.maxLength = 500;
  input.value = draft;
  input.placeholder = 'Что вы скажете собеседнику?';
  input.addEventListener('input',() => { draft = input.value; if (reply) { reply = null; drawReply(); } });
  const label = el('label','Своя реплика'); label.htmlFor = input.id;
  const submit = el('button',pending ? 'Ожидаем ответ…' : 'Передать');
  submit.type = 'submit'; submit.disabled = !!pending;
  const form = el('form'); form.append(input,submit);
  const answer = group('answer'); answer.setAttribute('aria-live','polite');
  function drawReply() {
    input.readOnly=!!pending;
    submit.disabled=!!pending;
    submit.textContent=pending?'Ждём ответа…':'Передать';
    answer.replaceChildren();
    const r=reply;
    if(!r)return;
    const reason={timeout:'Время ожидания истекло.', 'invalid-or-network':'Ответ WebSim недоступен.'}[r.reason];
    const choice=game.availableChoices().find(c=>c.id===r.choiceId);
    answer.append(group('reply',el('strong',r.mode==='live'?npc.name:choice?'Распознанный приказ':'Уточните приказ'),
      reason?el('p',reason):null,el('p',r.text)));
    for(const voice of r.voices || [])answer.append(group('reply',el('strong',people.get(voice.id).name),el('p',voice.text)));
    if(choice){
      const confirm=btn('Отдать приказ · '+choice.label,()=>choose(choice.id,r.version,r),'primary');
      confirm.dataset.confirm=choice.id;answer.append(confirm);
    }
  }
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); if (pending || !input.value.trim()) { input.focus(); return; }
    draft = input.value; reply = null;
    const token = ++generation; pending = token;
    drawReply();
    try {
      const result = await model.respond(game,draft,false,arrivalReply);
      if (generation !== token || !box.isConnected || game.snapshot().version !== s.version) return;
      reply = result;
    } catch { notice('Связь прервалась. Текст сохранён в поле реплики.'); }
    finally {
      if (generation === token && box.isConnected) {
        pending=0;drawReply();
        if(document.activeElement===document.body && box.closest('details')?.open)input.focus({preventScroll:true});
      }
    }
  });
  box.append(label,form,el('p','Приказ отдаётся после подтверждения.','source'),answer);
  drawReply();
}
function showEvents(){page.append(btn('Продолжить путь',advanceStory,'primary'));}
function campaignRecord(s){
  const path=el('ol',null,'campaign-record-list');
  for(let number=1;number<=s.chapter;number++){
    const chapter=chapterFor(number);
    const endingId=number===s.chapter?s.endingId:s[chapterFor(number+1).previousEnding];
    const ending=outcomes.get(endingId);
    const entry=el('li');
    entry.append(img(chapter.ambient),group('',el('p',chapter.name+' · '+chapter.year,'kicker'),
      el('h3',ending.title)));
    path.append(entry);
  }
  return group('campaign-record',el('h2','От Нарвы до Ништадта'),path);
}
function showResult(s) {
  const dead = s.phase === 'death', end = outcomes.get(s.endingId);
  const chapter=chapterFor(s.chapter);
  const complete=!dead && chapter.final;
  const title = dead ? 'Последняя запись' : end.title;
  const text = dead ? s.journal.at(-1)?.text : end.text;
  const finalArt = {acquitted:'trial',promoted:'council',indicted:'archive',resigned:'road',
    captured:'prison',crossed:'river',rescuer:'infirmary',exposed:'letter',
    public_record:'case-public-final',corrected_order:'case-hidden-final',joint_keys:'case-custody-final'};
  const orders=decisions(s).filter(entry=>complete || (scenes.get(entry.sceneId)?.chapter??1)===s.chapter);
  const stops=new Set(orders.map(entry=>scenes.get(entry.sceneId)).filter(Boolean).map(scene=>(scene.chapter??1)+':'+scene.act));
  const art=img(dead?'death':end.art??finalArt[s.endingId]);
  const sign=dead?chapter.label:complete?'Итог кампании · 1700–1721':'Эпилог · '+chapter.name;
  const copy=group('epilogue-copy',el('p',sign,'kicker chapter-sign'),
    el('h1',title),el('p',text),group('epilogue-journey',
      group('',el('strong',String(stops.size)),el('span','Стоянок пройдено')),
      group('',el('strong',String(orders.length)),el('span','Приказов отдано'))));
  page.append(group('epilogue-plate',group('epilogue-art',art),copy));
  if(complete)page.append(campaignRecord(s));
  const ledger=group('epilogue-ledger',...[
    ['В строю',s.men],['Припасы',s.supplies],['Казна',s.treasury+' руб.'],['Дух полка',s.morale+' / 100'],['Влияние',s.influence+' / 100']
  ].map(([name,value])=>group('epilogue-stat',el('span',name),el('strong',String(value)))));
  const report=group('epilogue-report',el('h2','Состояние полка'),ledger);
  page.append(report);
  if (!dead) {
    const t = s.transfer;
    report.append(group('chapter-standing',group('epilogue-section-heading',el('h2','С кем вы дошли'),el('p',t.career+' · '+t.faction)),
      group('epilogue-company',...s.company.roster.map((id,i)=>{
        const person=people.get(id), score=s.company.favor[i];
        return group('epilogue-person',img(person.art),group('',el('p',factions[i].name,'kicker'),
          el('h3',person.name),el('p',score>0?'На вашей стороне':score<0?'В разногласии с вами':'Держится в стороне'),
          el('small','Поддержка '+signed(score),'faction-score')));
      }))));
    const officers=npcs.filter(n=>t.advisors[n.id]?.office);
    if (officers.length) report.append(group('ledger',el('h3','Кто остался в совете'),
      ...officers.map(n=>el('p',n.name+' · '+t.advisors[n.id].office))));
    if(s.chapter===2){
      const record=s.flags.includes('ladoga_report')?'Аудитор приложил подтверждённые сведения к полковому донесению.':
        'Сведения, которые не удалось подтвердить у ворот, остались в береговой ведомости.';
      const boats=s.flags.includes('ladoga_boat')?'На перевозе пригодилась заёмная лодка.':
        'Перевоз обошёлся без лодки, которую оставили у хозяина на причале.';
      const promise=s.flags.includes('ladoga_word')?(s.flags.includes('ladoga_word_kept')?
        'Вы вышли к семьям с Беловым и ответили за своё обещание.':'Белов запомнил обещание вывезти раненых. Не все имена удалось сверить при семьях.'):'';
      report.append(group('paper',el('p','Запись о ладожском перевозе','stamp'),el('p',[record,boats,promise].filter(Boolean).join(' '))));
    } else if(s.chapter===3) {
      report.append(group('paper',el('p','Запись из-под Лесной','stamp'),el('p',lesnayaAftermath(s))));
    } else if(s.chapter===4) {
      report.append(group('paper',el('p','Запись у Ворсклы','stamp'),el('p',poltavaAftermath(s))));
    } else if(complete) {
      const notes=nystadNotes(s);
      if(notes.length)report.append(group('paper',el('p','Запись из Ништадта','stamp'),el('p',notes.join(' '))));
    } else if (t.promises.bread) report.append(group('paper',el('p','Свидетельство Якова Белова','stamp'),
      el('p',t.promises.bread.kept ? 'Первый хлеб дошёл до тех, чьи шапки я принёс. Если будут спрашивать, я скажу, кто держит слово.' :
        'Записал имена тех, кому был обещан первый хлеб. Если спросят, покажу список. Ведомость на выдачу ко мне так и не попала.')));
  }
  if(orders.length) {
    const leaves=orders.length===1?[orders[0]]:[orders[0],orders.at(-1)];
    report.append(el('h2',leaves.length===1?'Ваш приказ':'От первого приказа к последнему'),
      group('epilogue-orders',...leaves.map((entry,i)=>{
      const scene=scenes.get(entry.sceneId), choice=sceneChoices(scene).find(c=>c.label===entry.title);
      return group('epilogue-order',choice?img(choiceArt(scene,choice)):null,group('',el('p',i?'Последнее решение':'Первое решение','kicker'),
        el('h3',entry.title),el('p',entry.text)));
    })));
  }
  const row = group('row');
  row.classList.add('epilogue-actions');
  const nextChapter=!dead && chapterFor(s.chapter+1);
  if(nextChapter)row.append(btn(nextChapter.label,()=>commit(()=>game.beginNextChapter(),'story',true),'primary'));
  if(orders.length)row.append(btn('Открыть дневник',()=>menu('journal'),nextChapter?null:'primary'));
  if(caseRouteFor(s))row.append(btn('Дело о приказах',()=>menu('casebook')));
  if(s.inventory.length || s.documents.length)row.append(btn('Походная сумка',()=>menu('satchel')));
  if (game.hasSave('auto')) row.append(btn('Вернуться к последнему решению',() => restore('auto')));
  row.append(btn('Начать заново',() => menu('restart'))); page.append(row);
}

function restore(slot) {
  if (!game.load(slot)) { dialogNotice(game.lastError); return; }
  cancelReply(true); view='story'; endMenu(); message='Сохранение загружено.'; render(); window.scrollTo(0,0);
}
function endMenu() { if (overlay.open) overlay.close(); }
function dialogNotice(text) {
  if(!overlay.open){notice(text);return;}
  overlay.querySelector('.dialog-notice')?.remove();
  const status=el('p',text,'notice dialog-notice');
  status.setAttribute('role','status');
  overlay.append(status);
}
function keep(key,value) { try { storage?.setItem(key,value); } catch {} }
async function resumeSound() {
  if (!soundtrack.paused) return;
  soundMessage='';
  try { await recordPlayer.play(); }
  catch (error) {
    if (error.name==='AbortError') return;
    soundMessage='Запись не запустилась. Нажмите «Включить музыку», чтобы повторить.';
  }
  soundPanel?.();
}

function soundSettings() {
  const trackName=el('strong',recordPlayer.track.title);
  const count=el('span',null,'kicker');
  const play=btn('Включить музыку',()=>{
    musicWanted=soundtrack.paused;
    keep('narva.music',musicWanted?'yes':'no');
    if(musicWanted) void resumeSound();
    else recordPlayer.pause();
  });
  const seek=el('input');seek.type='range';seek.min='0';seek.value='0';seek.step='.1';seek.className='music-seek';
  seek.setAttribute('aria-label','Позиция записи');
  seek.oninput=()=>{soundtrack.currentTime=Number(seek.value);};
  const volume=el('input');volume.type='range';volume.min='0';volume.max='1';volume.step='.01';volume.value=String(soundtrack.volume);
  volume.setAttribute('aria-label','Громкость');
  volume.oninput=()=>{soundtrack.volume=Number(volume.value);keep('narva.playlist-volume',volume.value);};
  const effects=el('input');effects.type='checkbox';effects.id='sound-effects';effects.checked=decisionSound.enabled;
  const effectLabel=el('label','Звуки решений');effectLabel.htmlFor=effects.id;
  effects.onchange=()=>{
    decisionSound.enabled=effects.checked;keep('narva.effects',effects.checked?'yes':'no');
    if(effects.checked)void decisionSound.prime();
  };
  const motion=el('input');motion.type='checkbox';motion.id='motion-effects';motion.checked=document.body.dataset.motion!=='off';
  const motionLabel=el('label','Анимации');motionLabel.htmlFor=motion.id;
  motion.onchange=()=>{
    document.body.dataset.motion=motion.checked?'on':'off';
    keep('narva.motion',motion.checked?'yes':'no');
  };
  const status=el('p',null,'music-status');status.setAttribute('role','status');
  const cabinet=el('details',null,'music-cabinet');
  const summary=el('summary','Нотный архив');summary.dataset.count=String(recordings.length);
  cabinet.append(summary);
  const entries=recordings.map((track,index)=>{
    const button=btn('Слушать',()=>{
      if(recordPlayer.index===index && !soundtrack.paused){
        musicWanted=false;
        keep('narva.music','no');
        recordPlayer.pause();
        return;
      }
      musicWanted=true;
      keep('narva.music','yes');
      if(recordPlayer.index!==index) recordPlayer.load(index);
      void resumeSound();
      soundPanel?.();
    });
    const title=el('h3',track.title);
    title.id='track-'+track.id;
    button.setAttribute('aria-describedby',title.id);
    return {track,button,row:group('music-entry',el('span',String(index+1).padStart(2,'0'),'track-number'),
      group('',title,el('p',track.detail)),button)};
  });
  for(const [groupId,label] of [['russian','Русские записи'],['swedish','Шведские записи']])
    cabinet.append(el('h3',label,'music-group'),...entries.filter(e=>e.track.group===groupId).map(e=>e.row));
  soundPanel=()=>{
    trackName.textContent=recordPlayer.track.title;
    count.textContent=(recordPlayer.index+1)+' / '+recordings.length;
    play.textContent=soundtrack.paused?'Включить музыку':'Приостановить музыку';
    seek.disabled=!Number.isFinite(soundtrack.duration);
    seek.max=seek.disabled?'0':String(soundtrack.duration);
    seek.value=seek.disabled?'0':String(soundtrack.currentTime);
    status.textContent=soundMessage;
    entries.forEach(({button},i)=>{
      const playing=recordPlayer.index===i && !soundtrack.paused;
      button.textContent=playing?'Пауза':'Слушать';
      button.setAttribute('aria-pressed',String(playing));
    });
  };
  soundPanel();
  return group('sound-panel',group('music-now',count,trackName,seek,status),
    group('sound-settings',play,group('row',el('span','Громкость'),volume),
      group('row',effects,effectLabel),group('row',motion,motionLabel)),cabinet);
}
for(const event of ['play','pause','loadedmetadata','timeupdate','emptied','ended'])
  soundtrack.addEventListener(event,()=>soundPanel?.());
soundtrack.addEventListener('error',()=>{
  soundMessage='Запись временно недоступна. Можно выбрать другую в архиве.';
  soundPanel?.();
});
window.addEventListener('pagehide',()=>keep('narva.playlist',JSON.stringify(recordPlayer.snapshot())));

function menu(type) {
  if(!overlay.open)dialogOpener=document.activeElement;
  soundPanel=null;
  cancelReply(); game.pause(); dialogType = type;
  overlay.replaceChildren();
  const titles = {saves:'Сохранения',settings:'Пауза и звук',restart:'Начать кампанию заново?',journal:'Походный дневник',resources:'Состояние отряда',satchel:'Походная сумка',casebook:'Дело о двух приказах'};
  const title = el('h2',titles[type]); title.id='dialog-title'; overlay.append(title);
  if (type === 'saves') {
    overlay.append(el('p','Вы можете вернуться к последнему решению или сохранить отдельную запись.'),
      group('row',btn('Записать вручную',() => { game.save('manual'); menu('saves'); dialogNotice(game.storageWarning || 'Ручная запись сохранена.'); })));
    for (const [id,label] of [['manual','Загрузить ручную запись'],['auto','До последнего решения']]) {
      const b = btn(label,() => restore(id)); b.disabled = !game.hasSave(id);overlay.append(b);
    }
    overlay.append(group('row',btn('Начать заново',() => menu('restart'))));
  } else if (type === 'journal') {
    overlay.append(journalPage(game.snapshot()));
  } else if (type === 'resources') {
    overlay.append(resourceBook(game.snapshot()));
  } else if (type === 'satchel') {
    overlay.append(satchelPage(game.snapshot()));
  } else if (type === 'casebook') {
    overlay.append(casebookPage(game.snapshot()));
  } else if (type === 'restart') {
    overlay.append(el('p','Текущее прохождение будет заменено. Ручная запись останется доступной.'),
      btn('Начать с пролога',() => { game.restart();cancelReply(true);view='cover';message='';endMenu();render();window.scrollTo(0,0); },'primary'));
  } else {
    overlay.append(soundSettings());
    const metrics=[...model.metrics,...arrivalModel.metrics];
    if (metrics.length) {
      const known=metrics.filter(m => m.usage?.total_tokens != null);
      overlay.append(el('p','Ответов WebSim: '+metrics.length+'. Учтено токенов: '+(known.length ? known.reduce((n,m) => n+m.usage.total_tokens,0) : 'провайдер не передал данные')+'.','source'));
    }
  }
  overlay.append(group('row',btn('Вернуться в игру',endMenu,'primary')));
  if (!overlay.open) overlay.showModal();
}
overlay.addEventListener('close',() => {
  const opener=dialogOpener;
  dialogOpener=null;soundPanel=null;dialogType=null;
  overlay.classList.remove('chronicle');game.resume();render();
  const resource=opener?.dataset.resource;
  const focus=opener?.isConnected && opener!==document.body && opener.getClientRects().length?opener:
    resource?$('resources').querySelector('[data-resource="'+resource+'"]'):null;
  const target=focus || page.querySelector(view==='cover'?'.cover-start':'h1');
  if(target){if(!focus && view!=='cover')target.tabIndex=-1;target.focus({preventScroll:true});}
});
$('saves').onclick = () => menu('saves');
$('journal').onclick = () => menu('journal');
$('bag').onclick = () => menu('satchel');
$('casebook').onclick = () => menu('casebook');
$('settings').onclick = () => menu('settings');
document.addEventListener('keydown',e => { if (e.key === 'Escape' && view!=='cover' && !overlay.open && !e.defaultPrevented) { e.preventDefault();menu('settings'); } });
document.addEventListener('visibilitychange',() => {
  if (!document.hidden || view!=='story' || dialogType) return;
  const s=game.snapshot();
  if (s.introFrame===null && !s.receiptCard && !s.onRoad && ['scene','events'].includes(s.phase)) menu('settings');
});
document.addEventListener('click',() => { if (musicWanted && !dialogType && soundtrack.paused && !soundtrack.error) void resumeSound(); });
document.addEventListener('pointerdown',()=>void decisionSound.prime(),{passive:true});
document.addEventListener('keydown',event=>{
  if(event.key==='Enter' || event.key===' ')void decisionSound.prime();
});
const background=img('winter-camp-ui');
background.alt='';
background.decoding='async';
$('ambient').append(background);
render();
