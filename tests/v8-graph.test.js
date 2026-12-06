import test from 'node:test';
import assert from 'node:assert/strict';
import {events,npcs,endings,lines} from '../v8/content.js';
import {artwork,artManifest} from '../v8/art.js';
import {StoryGame} from '../v8/engine.js';

test('Все авторские сцены, карты и исходы доступны через обычные решения', () => {
  const seen=new Set(), cards=new Set(), finals=new Set();
  const allCards=events.flatMap(e=>e.choices);
  assert.equal(new Set(events.map(e=>e.id)).size,events.length);
  assert.equal(new Set(allCards.map(c=>c.id)).size,allCards.length);
  assert.equal(new Set(allCards.map(c=>c.result)).size,allCards.length);
  assert.ok(events.length>=60 && allCards.length>=200 && events.filter(e=>e.secret).length>=15);
  assert.equal(lines.length,5); assert.equal(npcs.filter(n=>n.office).length,9);
  for (const entry of [...events,...npcs,...allCards]) assert.ok(artManifest[entry.art] || artwork(entry.art).key !== 'camp','Неизвестная картина '+entry.art);
  let runs=0;
  for (;runs<600 && (cards.size<allCards.length || finals.size<endings.length+1);runs++) {
    let rng=Math.imul(runs+1,2654435761)>>>0;
    function pick(rows,weight) {
      rng=(Math.imul(rng,1664525)+1013904223)>>>0;
      const weights=rows.map(weight); let roll=rng/4294967296*weights.reduce((n,w)=>n+w,0);
      return rows.find((_,i)=>(roll-=weights[i])<0) || rows.at(-1);
    }
    const game=new StoryGame();
    for(let step=0;step<=events.length;step++) {
      const s=game.snapshot();
      if (s.phase==='ending' || s.phase==='death') {finals.add(s.endingId || 'death');break;}
      const available=game.availableEvents();
      assert.ok(available.length,'Тупик после '+s.visited.at(-1));
      const e=s.phase==='scene' ? available.find(e=>e.id===s.sceneId) : pick(available,e=>{
        if (!seen.has(e.id)) return 100;
        if (e.choices.some(c=>!cards.has(c.id))) return 20;
        return e.choices.some(c=>c.effects.advance) ? .12 : 1;
      });
      if (s.phase!=='scene') assert.ok(game.select(e.id));
      const c=pick(game.availableChoices(),c=>{
        if (!cards.has(c.id)) return 300;
        if ((runs%8===0 && c.effects.hp<0) || (c.effects.ending && !finals.has(c.effects.ending))) return 80;
        return 1;
      });
      assert.ok(game.choose(c.id,game.snapshot().version));
      seen.add(e.id);cards.add(c.id);
    }
  }
  console.log('Маршрутов',runs,'сцен',seen.size,'карт',cards.size,'исходов',Array.from(finals).join(', '));
  assert.deepEqual(events.filter(e=>!seen.has(e.id)).map(e=>e.id),[]);
  assert.deepEqual(allCards.filter(c=>!cards.has(c.id)).map(c=>c.id),[]);
  assert.equal(finals.size,endings.length+1);
});
