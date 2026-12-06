import test from 'node:test';
import assert from 'node:assert/strict';
import {StoryGame,travelRations} from '../v8/engine.js';
import {events} from '../v8/content.js';
import {placeFor} from '../v8/march.js';

test('Маршрут покрывает всю главу и возвращается при загрузке старой записи',()=>{
  for(const e of events) assert.ok(placeFor(e.id),e.id);
  const slots=new Map();
  const storage={getItem:k=>slots.get(k)??null,setItem:(k,v)=>slots.set(k,v)};
  const g=new StoryGame({storage});g.setIntro(null);g.choose('satchel.2',g.snapshot().version);g.turnPage();g.select('loaf');
  g.save('manual');
  const key='echoes.narva.v8.1.manual', saved=JSON.parse(slots.get(key));
  for(const prop of ['introFrame','trail','receiptCard','onRoad']) delete saved[prop];
  slots.set(key,JSON.stringify(saved));
  assert.ok(g.load('manual'));assert.deepEqual(g.snapshot().trail,['satchel','loaf']);assert.equal(g.snapshot().introFrame,null);
});
test('Лагерное дело учитывается один раз на стоянке и откатывается в автосохранении',()=>{
  const g=new StoryGame();g.setIntro(null);g.choose('satchel.1',g.snapshot().version);g.turnPage();
  const before=g.snapshot();assert.ok(g.tendCamp('kettle','grain',before.version));
  const after=g.snapshot();assert.equal(after.supplies,before.supplies-4);assert.equal(after.time,before.time+1);
  assert.ok(g.turnPage());assert.ok(!g.tendCamp('kettle','buy',g.snapshot().version));
  assert.ok(g.load('auto'));assert.equal(g.snapshot().time,before.time);assert.equal(g.snapshot().supplies,before.supplies);
});

test('Переход списывает пайки один раз и не блокируется при пустом обозе',()=>{
  const slots=new Map();
  const storage={getItem:k=>slots.get(k)??null,setItem:(k,v)=>slots.set(k,v)};
  const game=new StoryGame({storage,guided:true});
  assert.ok(game.setIntro(null));
  assert.ok(game.choose('satchel.1',game.snapshot().version));
  assert.ok(game.continueStory({compactTravel:true}));
  const onRoad=game.snapshot();
  assert.equal(travelRations(onRoad),2);
  assert.ok(game.save('manual'));
  let reloaded=new StoryGame({storage,guided:true});
  assert.ok(reloaded.load('current'));
  assert.ok(reloaded.arrive());
  assert.equal(reloaded.snapshot().supplies,onRoad.supplies-2);
  assert.equal(travelRations(reloaded.snapshot()),0);
  assert.equal(reloaded.arrive(),false);
  assert.equal(reloaded.snapshot().supplies,onRoad.supplies-2);

  const key='echoes.narva.v8.1.manual';
  slots.set(key,JSON.stringify({...onRoad,supplies:1}));
  reloaded=new StoryGame({storage,guided:true});
  assert.ok(reloaded.load('manual'));
  assert.ok(reloaded.arrive());
  const arrived=reloaded.snapshot();
  assert.equal(arrived.supplies,0);
  assert.equal(arrived.morale,onRoad.morale-1);
  assert.equal(arrived.hp,onRoad.hp);
  assert.equal(arrived.time,onRoad.time);
  assert.ok(reloaded.availableChoices().length>0);
});

test('Деньги, пайки и влияние закрывают недоступные решения, перевязка расходует деньги и паёк',()=>{
  const slots=new Map();
  const storage={getItem:k=>slots.get(k)??null,setItem:(k,v)=>slots.set(k,v)};
  const g=new StoryGame({storage,guided:true});g.setIntro(null);g.save('manual');
  const key='echoes.narva.v8.1.manual', base=JSON.parse(slots.get(key));
  function place(id,state){
    const event=events.find(e=>e.id===id);
    slots.set(key,JSON.stringify({...base,sceneId:id,act:event.act,trail:['satchel',id],...state}));
    assert.ok(g.load('manual'));
    return g.availableChoices().map(c=>c.id);
  }
  assert.ok(!place('loaf',{supplies:4}).includes('loaf.2'));
  assert.ok(place('loaf',{supplies:5}).includes('loaf.2'));
  assert.ok(!place('blanket',{treasury:6}).includes('blanket.2'));
  assert.ok(!place('sieve',{influence:25}).includes('sieve.2'));
  assert.ok(place('sieve',{influence:26,hp:3,treasury:14,supplies:3}).includes('sieve.2'));
  assert.ok(g.heal(g.snapshot().version));
  const healed=g.snapshot();
  assert.deepEqual([healed.hp,healed.treasury,healed.supplies],[4,2,2]);
});
