import test from 'node:test';
import assert from 'node:assert/strict';
import {StoryGame} from '../v8/engine.js';
import {factions,makeCompany,resolveCouncil,factionDemand} from '../v8/company.js';
import {events} from '../v8/content.js';
import {castCompany,hearCompany} from '../v8/company-ai.js';

test('Одно решение, один оборот, один переход; совет и отряд сохраняются',()=>{
  const g=new StoryGame({guided:true,seed:1});g.setIntro(null);
  assert.ok(!g.openEvents());assert.ok(!g.select('loaf'));
  const c=g.availableChoices()[0],s=g.snapshot();
  assert.ok(g.consult(0,{card:c.id,text:'Свидетели должны услышать оба приказа.'},s.version));
  assert.ok(!g.consult(0,{card:c.id,text:'Повтор.'},g.snapshot().version));
  assert.ok(g.choose(c.id,g.snapshot().version));assert.ok(!g.select('wax'));g.save();
  const after=g.snapshot();assert.equal(after.company.favor[0],2);assert.ok(after.morale>=s.morale+2);
  assert.ok(g.continueStory());assert.equal(g.snapshot().sceneId,'wax');
  assert.ok(!g.choose(g.availableChoices()[0].id,g.snapshot().version));
  assert.ok(g.load());assert.deepEqual(g.snapshot().company,after.company);assert.ok(g.continueStory());
  assert.ok(g.arrive());assert.equal(g.snapshot().visited.length,1);
});
test('Цена молчания и доминирования одной стороны',()=>{
  const s={company:makeCompany(1),morale:50,influence:20,supplies:50};
  for(let n=0;n<3;n++)resolveCouncil(s,{id:'a'});
  assert.equal(s.morale,47);
  for(let n=0;n<3;n++){s.company.heard={0:{card:'a'}};resolveCouncil(s,{id:'a'});}
  assert.equal(s.influence,17);
});
test('Публичные требования расходятся, а возражение обозных уменьшает запас',()=>{
  const scene=events.find(e=>e.id==='crossing');
  const s={company:makeCompany(2),morale:50,influence:20,supplies:50};
  const orders=factions.map((_,i)=>factionDemand(s,scene,scene.choices,i));
  assert.equal(new Set(orders.map(a=>a.card)).size,3);
  s.company.favor[2]=-2;
  s.company.heard=Object.assign({},orders);
  assert.match(resolveCouncil(s,scene.choices[0],true,true),/Обозные люди/);
  assert.equal(s.supplies,47);
});
test('Само оглашение позиций не заменяет разговор на общем совете',()=>{
  const s={company:makeCompany(1),morale:50,influence:20,supplies:50};
  let result;
  for(let n=0;n<3;n++){
    s.company.heard={0:{card:'a'},1:{card:'a'},2:{card:'a'}};
    result=resolveCouncil(s,{id:'a'},true,true,false);
  }
  assert.match(result,/Дух полка упал/);
  assert.equal(s.morale,53);
  assert.equal(s.company.silence,0);
});
test('Тестовый транспорт: состав из разрешённых людей; совет привязан к доступной карте',async()=>{
  const g=new StoryGame({guided:true});let bad=false;
  globalThis.websim={chat:{completions:{create:async({messages})=>{
    const ctx=JSON.parse(messages[1].content);
    return {content:JSON.stringify(ctx.groups?{roster:ctx.groups.map(group=>group[1].id)}:
      {card:bad?'locked':ctx.choices[1].id,text:'Положите второй лист обратно в сумку.'})};
  }}}};
  try{
    const s=g.snapshot();assert.ok(!g.assemble(['gromov','gromov','gromov'],s.version));
    assert.ok(g.assemble(await castCompany(s),s.version));g.setIntro(null);
    const e=events[0],cs=g.availableChoices();
    assert.equal((await hearCompany(g.snapshot(),e,cs,1)).source,'live');
    bad=true;assert.equal((await hearCompany(g.snapshot(),e,cs,1)).source,'author');
    assert.equal(g.snapshot().company.roster[1],factions[1].pool[1]);
  }finally{delete globalThis.websim;}
});

test('Довод игрока доходит до фракции, меняет её рекомендацию и сохраняется с решением',async()=>{
  const g=new StoryGame({guided:true});g.setIntro(null);
  const event=events[0],choices=g.availableChoices(),argument='Я должен сберечь припасы.';
  const before=g.snapshot();
  assert.ok(g.consult(0,{card:choices[0].id,text:'Начнём со свидетелей.'},before.version));
  let payload;
  globalThis.websim={chat:{completions:{create:async({messages})=>{
    payload=JSON.parse(messages[1].content);
    return {content:JSON.stringify({card:choices[1].id,text:'Раз вас тревожат припасы, сперва дайте людям согреться.'})};
  }}}};
  try{
    const current=g.snapshot();
    const answer=await hearCompany(current,event,choices,0,argument);
    assert.equal(payload.officerArgument,argument);
    assert.equal(payload.previousExchange.card,choices[0].id);
    assert.equal(payload.faction,factions[0].name);
    assert.equal(answer.source,'live');
    assert.ok(!g.consult(0,answer,before.version,argument));
    assert.ok(g.consult(0,answer,current.version,argument));
    const debated=g.snapshot();
    assert.equal(debated.company.heard[0].card,choices[1].id);
    assert.equal(debated.time,before.time);
    assert.deepEqual(debated.company.favor,before.company.favor);
    assert.ok(!g.choose(choices[1].id,debated.version,null,[99]));
    assert.ok(g.choose(choices[1].id,debated.version,null,[0]));
    const committed=g.snapshot();
    assert.equal(committed.company.favor[0],2);
    assert.deepEqual(committed.journal.find(row=>row.kind==='decision').observations,[0]);
    assert.match(committed.journal.find(row=>row.kind==='council-position').text,/сберечь припасы/);
    assert.ok(committed.advisors[debated.company.roster[0]].memory.some(row=>row.text.includes(argument)));
  }finally{delete globalThis.websim;}
});

test('Совет после перехода учитывает приказ, который персонаж слышал, и принимает развёрнутый ответ',async()=>{
  const game=new StoryGame({guided:true,seed:1700});
  game.setIntro(null);
  const [first,second]=game.availableChoices();
  assert.ok(game.consult(0,{card:first.id,text:'Выслушайте свидетелей.'},game.snapshot().version));
  assert.ok(game.choose(second.id,game.snapshot().version));
  assert.ok(game.continueStory());
  if(game.snapshot().onRoad)assert.ok(game.arrive());
  const state=game.snapshot();
  const event=events.find(entry=>entry.id===state.sceneId);
  const choices=game.availableChoices();
  const speech='Свидетелей надо выслушать до того, как из комнаты вынесут бумаги. '.repeat(10).trim();
  let payload;
  globalThis.websim={chat:{completions:{create:async({messages})=>{
    payload=JSON.parse(messages[1].content);
    return {content:'```json\n'+JSON.stringify({card:choices[0].id,text:speech})+'\n```'};
  }}}};
  try{
    const answer=await hearCompany(state,event,choices,0);
    assert.ok(payload.decisions.some(record=>record.decision===second.label && record.recollection.includes(first.label)));
    assert.equal(payload.factionSupport,state.company.favor[0]);
    assert.equal(answer.source,'live');
    assert.equal(answer.text,speech);
    assert.ok(game.consult(0,answer,state.version));
    assert.ok(game.save());
    assert.ok(game.load());
    assert.equal(game.snapshot().company.heard[0].text,speech);
  }finally{delete globalThis.websim;}
});

test('Совместный приказ открывают два разговора, договорённость сохраняется с решением',()=>{
  const g=new StoryGame({guided:true,seed:1700});g.setIntro(null);
  while(g.snapshot().sceneId!=='first_watch'){
    const s=g.snapshot();
    assert.ok(s.act<=1);
    if(s.onRoad)assert.ok(g.arrive());
    else if(s.phase==='events')assert.ok(g.continueStory({compactTravel:true}));
    else assert.ok(g.choose(g.availableChoices()[0].id,s.version));
  }
  const initial=g.snapshot(), id='first_watch.agreement';
  assert.equal(initial.company.silence,1);
  assert.ok(!g.choose(id,initial.version));
  for(const side of [0,1]){
    const s=g.snapshot();
    assert.ok(g.consult(side,{card:g.availableChoices()[side].id,text:'Готов сверить список.'},s.version));
    assert.equal(g.availableChoices().some(choice=>choice.id===id),side===1);
  }
  assert.ok(g.save('manual'));
  assert.ok(g.load('manual'));
  const ready=g.snapshot();
  assert.ok(g.choose(id,ready.version));
  const finished=g.snapshot();
  assert.equal(finished.company.silence,0);
  assert.equal(finished.receiptCard,id);
  assert.ok(finished.flags.includes('open_roll'));
  assert.ok(finished.journal.some(entry=>entry.title==='Договорённость совета'));
  assert.equal(finished.journal.filter(entry=>entry.sceneId==='first_watch' && entry.supportedDecision).length,2);
});
