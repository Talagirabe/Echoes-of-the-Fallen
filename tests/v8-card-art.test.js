import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {events} from '../v8/content.js';
import {artManifest} from '../v8/art.js';
import {actionArt} from '../v8/card-art.js';

test('Каждый выбор имеет собственную живописную миниатюру',async()=>{
  const choices=events.flatMap(e=>e.choices);
  const keys=choices.map(c=>actionArt(c.id));
  assert.equal(new Set(keys).size,choices.length);
  const hashes=new Set();
  for(const key of keys){
    assert.ok(artManifest[key],key);
    const b=await readFile(new URL('../assets/v8/'+key+'.jpg',import.meta.url));
    assert.equal(b.readUInt16BE(0),0xffd8);
    hashes.add(createHash('sha256').update(b).digest('hex'));
  }
  assert.equal(hashes.size,choices.length);
});
