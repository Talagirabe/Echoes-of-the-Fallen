import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {StoryGame} from '../v8/engine.js';
const api=process.env.ECHOES_PLAYWRIGHT?await import(pathToFileURL(process.env.ECHOES_PLAYWRIGHT)):await import('playwright');
const browser=await api.chromium.launch({headless:true,...(process.env.ECHOES_BROWSER?{executablePath:process.env.ECHOES_BROWSER}:{})});
const url=process.env.ECHOES_URL || 'http://127.0.0.1:8080/';
const out=process.env.ECHOES_SCREENSHOTS || 'docs/v8/guided';
await mkdir(out,{recursive:true});
const errors=[],runs=[];
try{
 for(let run=0;run<3;run++){
  const ctx=await browser.newContext({viewport:run===2?{width:390,height:844}:{width:1440,height:900},reducedMotion:run===0?'no-preference':'reduce'});
  const page=await ctx.newPage();page.setDefaultTimeout(4000);
  if(run===0)await page.addInitScript(()=>{
    const NativeAudio=window.Audio;
    window.Audio=class extends NativeAudio {
      constructor(...args){super(...args);window.storyAudio=this;}
    };
    const NativeContext=window.AudioContext;
    window.decisionTones=0;
    window.AudioContext=class extends NativeContext {
      createOscillator(){window.decisionTones++;return super.createOscillator();}
    };
  });
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('echoes.narva.v8.1.current')));
  const shot=async n=>{await page.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));await page.screenshot({path:out+'/'+n+'.jpg',quality:84,fullPage:true,animations:'disabled'});};
  await page.goto(url);await page.locator('[data-screen="cover"]').waitFor();
  assert.equal(await page.locator('.cover-seal').getAttribute('src'),'./assets/v8/regimental-crest.png');
  assert.ok(await page.locator('.cover-seal').evaluate(async img=>{await img.decode();return img.naturalWidth>200;}));
  assert.ok(await page.locator('.book-cover > img').evaluate(async img=>{await img.decode();return img.naturalWidth>=1400;}));
  assert.equal(await page.getByRole('heading',{name:'Эхо павших: Государев приказ',exact:true}).count(),1);
  assert.ok(await page.title()==='Эхо павших: Государев приказ');
  assert.equal(await page.getByRole('button').count(),1);
  assert.ok(await page.locator('.book-cover').evaluate(cover=>cover.getBoundingClientRect().height>=innerHeight));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.locator('#ambient img').evaluate(img=>img.decode().then(()=>img.naturalWidth>0)),true);
  if(run===0 || run===2)await shot(run===0?'cover':'cover-mobile');
  await page.getByRole('button',{name:'Начать',exact:true}).click();
  assert.ok(await page.locator('.brand-seal').isVisible());
  if(run===1){
    await page.reload();
    assert.equal((await state()).introFrame,0);
    assert.equal((await state()).introStarted,true);
  }
  await page.locator('[data-screen="cinematic"]').waitFor();
  if(run===0)await shot('prologue');
  const film=page.locator('[data-screen="cinematic"]');
  let sharedPalette;
  async function verifyPoliticalMap(film){
    assert.equal(await film.locator('.baltic-chart svg').getAttribute('viewBox'),'0 0 660 500');
    assert.ok(await film.locator('.polity-border').count()>=10);
    const palette=await film.locator('.polity-legend [data-polity]').evaluateAll(parts=>parts.map(part=>[
      part.dataset.polity,part.style.getPropertyValue('--swatch')
    ]));
    assert.equal(palette.length,6);
    if(sharedPalette)assert.deepEqual(palette,sharedPalette);
    else sharedPalette=palette;
  }
  for(let frame=0;frame<10;frame++){
    assert.equal(await film.locator('.film-footer button').count(),1);
    assert.equal(await film.locator('.film-frames i').count(),10);
    assert.equal(await film.locator('.film-frames .seen').count(),frame);
    assert.equal(await film.locator('.film-frames .current').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(frame===2 || frame===3){
      assert.equal(await film.locator('.campaign-route').count(),frame===2?1:2);
      await verifyPoliticalMap(film);
      if(run===0 || run===2)await shot((frame===2?'siege':'relief')+(run===2?'-mobile':''));
    }
    if(frame===7){
      assert.equal(await film.locator('.guide-stat').count(),5);
      if(run===0 || run===2)await shot(run===2?'briefing-mobile':'briefing');
    }
    if(frame===8){
      assert.equal(await film.locator('.guide-side').count(),3);
      const beforeTutorial=await state();
      for(const [index,resource] of ['Дух полка','Припасы','Влияние'].entries()){
        await film.locator('[data-sample]').nth(index).click();
        assert.equal(await film.locator('.guide-reactions .guide-agrees span').textContent(),'+2');
        assert.equal(await film.locator('.guide-reactions .guide-disagrees').count(),2);
        assert.match(await film.locator('.guide-simulation-result > p').textContent(),new RegExp(resource));
      }
      assert.deepEqual(await state(),beforeTutorial);
      if(run===0 || run===2)await shot(run===2?'faction-tutorial-mobile':'faction-tutorial');
    }
    if(frame===9){
      assert.equal(await film.locator('.agreement-lessons .guide-stat').count(),3);
      assert.match(await film.locator('.guide-agreement-example').textContent(),/Сверить два списка/);
      if(run===0)await shot('agreement-tutorial');
    }
    await film.locator('.film-footer button').click();
    if(run===0){
      await page.waitForFunction(()=>!storyAudio.paused && storyAudio.currentTime>0);
      assert.ok(await page.evaluate(()=>storyAudio.src.endsWith('/semyonovsky.mp3')));
    }
  }
  assert.equal(await page.locator('[data-choice]').count(),3);
  assert.equal(await page.locator('.decision-table [data-choice]').count(),3);
  assert.ok(await page.locator('.mast').evaluate(header=>{
    const label=header.querySelector('.mark').getBoundingClientRect();
    const tools=header.querySelector('.tools').getBoundingClientRect();
    return label.right<=tools.left || label.bottom<=tools.top;
  }));
  assert.equal(await page.locator('.council-member').count(),3);
  assert.equal(await page.locator('.card-support .supporter').count(),3);
  assert.equal(await page.locator('.choice-desk').evaluate(el=>el.getBoundingClientRect().left<
    el.parentElement.querySelector('.compact-council').getBoundingClientRect().left),run!==2);
  if(run===0 || run===2){
    await page.getByText('Сравнить три позиции',{exact:true}).click();
    assert.equal(await page.locator('.council-compare .protocol-position').count(),3);
    await page.getByText('Сравнить три позиции',{exact:true}).click();
    await page.locator('.council-member').nth(1).click();
    assert.equal(await page.locator('.council-member').nth(1).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Перейти к карте',exact:true}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.choice),'satchel.3');
    assert.equal(await page.locator('.card-recommended').count(),1);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.choice),'satchel.1');
    if(run===0){
      const firstCard=page.locator('[data-choice="satchel.1"]');
      await firstCard.hover({position:{x:28,y:36}});
      assert.ok(await firstCard.evaluate(card=>card.style.getPropertyValue('--light-x')));
    }
    assert.equal((await state()).visited.length,0);
    await shot(run===2?'council-mobile':'council');
  }
  assert.equal(await page.locator('.resource-stat').count(),5);
  assert.equal(await page.locator('.health-hearts span').count(),5);
  assert.equal(await page.locator('.health-hearts .filled').count(),(await state()).hp);
  assert.equal(await page.locator('.chapter-location strong').textContent(),'После Нарвы');
  if(run===0){
    await page.getByRole('button',{name:/Влияние/}).click();
    assert.equal(await page.locator('.resource-current h3').textContent(),'Влияние');
    await page.getByRole('button',{name:'Вернуться в игру'}).click();
  }
  assert.equal(await page.locator('[data-nav],[data-event]').count(),0);
  if(run===0 || run===2)await shot(run===0?'opening':'mobile');
  if(run===0){
    const beforeInspection=await state();
    await page.locator('.inspection > summary').click();
    await page.getByRole('button',{name:'Сличить подписи',exact:true}).click();
    assert.match(await page.locator('.inspection-note').textContent(),/На первом листе нет часа отправки/);
    assert.equal(await page.locator('.card-observed').count(),2);
    await page.locator('.inspection-links button').first().click();
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.choice),'satchel.1');
    assert.deepEqual(await state(),beforeInspection);
    await shot('inspection');
  }
  let abbreviated=0,maps=0,lastStop=0,checkedOrdinaryCouncil=false,checkedReceiptReload=false;
  for(let step=0;step<80;step++){
    const council=page.locator('.compact-council');
    if(!checkedOrdinaryCouncil && !(await council.evaluate(el=>el.open))){
      await council.locator(':scope > summary').click();
      await council.getByText('Сравнить три позиции',{exact:true}).click();
      assert.equal(await council.getByText('Ещё не высказались',{exact:true}).count(),3);
      assert.equal(await page.locator('.card-support .supporter').count(),0);
      assert.equal(await council.getByRole('button',{name:'Перейти к карте',exact:true}).count(),0);
      checkedOrdinaryCouncil=true;
    }
    if(step%3===run){
      if(!(await council.evaluate(el=>el.open))) await council.locator(':scope > summary').click();
      await council.locator('.council-member').nth(run).click();
      if(run===0 && step===0){
        await page.getByText('Сказать своими словами',{exact:true}).click();
        await page.locator('#free-input').fill('Запишите имена всех свидетелей.');
      }
      await page.getByRole('button',{name:'Спросить совета'}).click();
      await page.locator('.voice').getByText('Авторская реплика',{exact:true}).waitFor();
      if(run===0 && step===0){
        assert.equal(await page.locator('.free').evaluate(el=>el.open),true);
        assert.equal(await page.locator('#free-input').inputValue(),'Запишите имена всех свидетелей.');
        await page.getByText('Сказать своими словами',{exact:true}).click();
        await page.getByText('Привести свой довод',{exact:true}).click();
        await page.getByLabel('Что вы возразите?').fill('Что если нам не хватит припасов?');
        await page.getByRole('button',{name:'Передать довод',exact:true}).click();
        await page.locator('.council-last-word').waitFor();
        assert.match(await page.locator('.council-statement blockquote').textContent(),/сосчитайте тех/);
        assert.equal(await page.locator('.voice .source').textContent(),'Авторская реплика');
        await shot('debate');
      }
    }
    const before=await state();
    const choices=page.locator('[data-choice]');
    const preferred=before.sceneId.startsWith('case_')?before.sceneId+'.1':
      before.sceneId==='finalhearing'?'finalhearing.2':null;
    const planned=preferred && page.locator('[data-choice="'+preferred+'"]');
    if(planned && await planned.count())await planned.click();
    else await choices.nth(run%await choices.count()).click();
    await page.waitForFunction(step=>JSON.parse(localStorage.getItem('echoes.narva.v8.1.current')).visited.length===step+1,step);
    const full=await page.locator('.turn-back').count();
    let s=await state();
    const recorded=s.journal.findLast(entry=>entry.kind==='decision');
    assert.ok(Array.isArray(recorded.resourceChanges));
    if(!full){
      abbreviated++;
      assert.equal(await page.locator('.quick-decision').count(),1);
      assert.equal(await page.locator('.previous-outcome strong').textContent(),recorded.title);
      if(!checkedReceiptReload && run===0){
        await page.reload();
        await page.locator('.quick-decision summary').click();
        assert.equal(await page.locator('.quick-decision > p').textContent(),recorded.text);
        const restored=await state();
        assert.deepEqual({...restored,version:s.version},s);
        checkedReceiptReload=true;
      }
    }
    if(!step){
      assert.equal(await page.locator('.turn-copy .outcome-note').count(),recorded.resourceChanges.length);
      assert.equal(await page.locator('.outcome-items li').count(),s.inventory.length);
      assert.equal(await page.locator('.outcome-footer button').textContent(),'Продолжить поход');
      assert.equal(await page.locator('.outcome-footer strong').textContent(),'Зимний лагерь');
      assert.equal(s.journal.filter(entry=>entry.kind==='council-position').length,3);
      assert.equal(await page.locator('.council-protocol').count(),1);
      const backers=s.journal.filter(entry=>entry.kind==='council-position' && entry.supportedDecision).map(entry=>entry.title);
      assert.ok(backers.length);
      assert.equal(await page.locator('.council-backed').textContent(),'Поддержка · '+backers.join(' · '));
      if(run===0){
        assert.deepEqual(recorded.observations,[0]);
        assert.equal(await page.locator('.observation-record-line strong').textContent(),'Сличить подписи');
        await page.waitForFunction(()=>decisionTones>0);
        assert.ok(await page.locator('#faction-feedback span').count()>0);
        assert.equal(await page.locator('.turn-back').evaluate(el=>getComputedStyle(el).animationName),'turn-in');
      }
      if(run===0 || run===2){
        await page.getByRole('button',{name:'Заглянуть в сумку',exact:true}).click();
        assert.equal(await page.locator('.satchel-source').first().textContent(),'Получено в сцене «Сумка без хозяина»');
        await page.getByRole('button',{name:'Сличить приказы',exact:true}).click();
        assert.equal(await page.locator('.compare-sheet').count(),2);
        assert.match(await page.locator('.compare-sheet').first().textContent(),/удерживать назначенное место/);
        assert.match(await page.locator('.compare-sheet').last().textContent(),/выводить их с обозом/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await shot(run===2?'satchel-mobile':'satchel');
        await page.getByRole('button',{name:'Вернуться в игру'}).click();
        await page.getByRole('button',{name:'Дело о приказах',exact:true}).click();
        assert.equal(await page.locator('.case-cover h3').textContent(),run===2?'Сумка под расписку':'Свидетели у стола');
        if(run===0)await shot('casebook');
        await page.getByRole('button',{name:'Вернуться в игру'}).click();
        assert.deepEqual((await state()).inventory,s.inventory);
        assert.equal(await page.locator('.turn-back').count(),1);
      }
      if(run===0){
        assert.ok(await page.evaluate(()=>!storyAudio.paused && storyAudio.src.endsWith('/semyonovsky.mp3')));
        await page.getByRole('button',{name:'Дневник',exact:true}).click();
        assert.equal(await page.locator('.diary-entry').count(),1);
        assert.equal(await page.locator('.diary-entry summary strong').textContent(),s.journal.find(j=>j.kind==='decision').title);
        assert.equal(await page.locator('.diary-entry .outcome-note').count(),recorded.resourceChanges.length);
        assert.equal(await page.locator('.diary-entry .observation-record-line strong').textContent(),'Сличить подписи');
        assert.ok(await page.evaluate(()=>!storyAudio.paused));
        await shot('diary');
        await page.getByRole('button',{name:'Вернуться в игру'}).click();
        await page.getByRole('button',{name:'Пауза и звук'}).click();
        const effects=page.getByRole('checkbox',{name:'Анимации'});
        await effects.uncheck();
        assert.equal(await page.locator('body').getAttribute('data-motion'),'off');
        assert.equal(await page.locator('dialog').evaluate(el=>getComputedStyle(el).animationName),'none');
        await effects.check();
        await page.getByText('Нотный архив',{exact:true}).click();
        assert.equal(await page.locator('.music-entry').count(),9);
        assert.equal(await page.getByRole('slider',{name:'Громкость'}).inputValue(),'0.14');
        await page.evaluate(()=>storyAudio.currentTime=storyAudio.duration-.3);
        await page.waitForFunction(()=>!storyAudio.paused && storyAudio.src.endsWith('/preobrazhensky.mp3') && storyAudio.currentTime>0);
        await page.getByRole('button',{name:'Вернуться в игру'}).click();
      }
      await page.reload();await page.locator('.turn-back').waitFor();
      assert.deepEqual((await state()).visited,s.visited);
      assert.equal(await page.locator('.council-protocol .protocol-position').count(),3);
      if(!run){
        assert.ok(await page.evaluate(()=>storyAudio.src.endsWith('/preobrazhensky.mp3')));
        await shot('consequence');
      }
    }
    if(full)await page.locator('.outcome-footer > button.primary').click();
    if(['death','ending'].includes(s.phase)){
      await page.locator('[data-screen="'+s.phase+'"]').waitFor();
      assert.equal(await page.locator('.epilogue-stat').count(),5);
      assert.equal(await page.locator('.epilogue-journey strong').last().textContent(),String(s.visited.length));
      assert.ok(await page.locator('.epilogue-art img').evaluate(async img=>{
        await img.decode();
        const rect=img.getBoundingClientRect();
        return Math.abs(rect.width/rect.height-img.naturalWidth/img.naturalHeight)<0.02;
      }));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.equal(await page.locator('.epilogue-order').count(),s.visited.length===1?1:2);
      if(s.phase==='ending')assert.equal(await page.locator('.epilogue-person').count(),3);
      await page.locator('.epilogue-actions').getByRole('button',{name:'Дело о приказах',exact:true}).click();
      assert.equal(await page.locator('.case-entries .filed').count(),3);
      assert.ok(await page.locator('.case-proof').count());
      await page.getByRole('button',{name:'Вернуться в игру'}).click();
      if(run===0 || run===2)await shot(run===0?'epilogue':'epilogue-mobile');
      await page.getByRole('button',{name:'Открыть дневник',exact:true}).click();
      assert.equal(await page.locator('.diary-entry').count(),s.visited.length);
      await page.getByRole('button',{name:'Вернуться в игру'}).click();
      runs.push({outcome:s.endingId||s.phase,roster:s.company.roster,scenes:s.visited,abbreviated,maps});
      if(s.phase==='ending'){
        await page.getByRole('button',{name:'Глава II · Нотебург',exact:true}).click();
        await page.locator('[data-chapter="2"][data-screen="cinematic"]').waitFor();
        const moved=await state();
        assert.equal(moved.narvaEnding,s.endingId);
        assert.deepEqual(moved.inventory,s.inventory);
        assert.deepEqual(moved.company.roster,s.company.roster);
        assert.deepEqual(moved.company.favor,s.company.favor);
        assert.equal(moved.treasury,s.treasury);
        assert.equal(moved.men,s.men);
        await page.reload();
        const films=page.locator('[data-chapter="2"][data-screen="cinematic"]');
        for(let frame=0;frame<4;frame++){
          assert.equal(await films.locator('.film-frames .seen').count(),frame);
          if(frame===1 || frame===2){
            assert.equal(await films.locator('.campaign-route').count(),2);
            if(frame===1){
              await verifyPoliticalMap(films);
              assert.ok((await films.locator('.baltic-land').getAttribute('d')).length>10000);
              assert.ok(await films.locator('.baltic-regions text').evaluateAll(labels=>labels.every(label=>{
                const box=label.getBBox();
                return box.x>=8 && box.x+box.width<=652;
              })));
            }
            if(run===0)await shot(frame===1?'noteburg-fronts':'noteburg-siege');
          }
          if(frame===3)assert.ok((await films.locator('.film-roster').textContent()).includes('Из Нарвы'));
          await films.getByRole('button').click();
        }
        const chapterScenes=[];
        let transfers=0;
        for(let index=0;index<16;index++){
          const current=await state();
          chapterScenes.push(current.sceneId);
          assert.ok(current.sceneId.startsWith('noteburg_'));
          assert.ok(await page.locator('.scene-location').isVisible());
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          const variant=current.sceneId==='noteburg_boats' && run===2?3:
            current.sceneId==='noteburg_gate' && run!==1?3:
            current.sceneId==='noteburg_final'?run+1:1;
          let choiceId=current.sceneId+'.'+variant;
          if(run===0 && current.sceneId==='noteburg_gate'){
            const council=page.locator('.compact-council');
            await council.locator(':scope > summary').click();
            for(const side of [0,1]){
              assert.equal(await page.locator('[data-choice="noteburg_gate.agreement"]').count(),0);
              await council.locator('.agreement-sides button').nth(side).click();
              await council.getByRole('button',{name:'Спросить совета',exact:true}).click();
              await council.locator('.agreement-heard').nth(side).waitFor();
            }
            assert.equal(await council.locator('.agreement-status').textContent(),'Карта открыта');
            choiceId='noteburg_gate.agreement';
            await shot('agreement-card');
          }
          const preferredCard=page.locator('[data-choice="'+choiceId+'"]');
          await (await preferredCard.count()?preferredCard:page.locator('[data-choice]').first()).click();
          await page.waitForFunction(length=>JSON.parse(localStorage.getItem('echoes.narva.v8.1.current')).visited.length===length,current.visited.length+1);
          const receipt=page.locator('.outcome-footer button');
          if(await receipt.count())await receipt.click();
          const nextState=await state();
          if(nextState.phase==='ending')break;
          if(nextState.onRoad){
            transfers++;
            assert.equal(await page.locator('.field-atlas .atlas-stop').count(),4);
            await page.locator('.field-atlas .atlas-regiment').evaluate(img=>img.decode());
            assert.equal(await page.locator('.field-atlas .atlas-regiment').getAttribute('src'),'./assets/v8/regiment-token.png');
            if(run===0 && transfers===1){
              await page.locator('.field-atlas[data-arrived="true"]').waitFor();
              await shot('noteburg-march');
            }
            await page.getByRole('button',{name:'Войти в сцену',exact:true}).click();
          }
        }
        const final=await state();
        assert.equal(final.endingId,['ladoga_people','ladoga_record','ladoga_wagons'][run]);
        assert.equal(chapterScenes.length,16);
        assert.equal(transfers,3);
        assert.ok(chapterScenes.includes(run===2?'noteburg_borrow':'noteburg_reserve'));
        await films.getByRole('button',{name:'Дальше',exact:true}).click();
        await page.reload();
        assert.equal((await state()).closingFrame,1);
        await films.getByRole('button',{name:'Дальше',exact:true}).click();
        assert.equal((await state()).closingFrame,2);
        assert.equal(await films.locator('h1').textContent(),'Запись перед зимовкой');
        await films.getByRole('button',{name:'Открыть итог главы',exact:true}).click();
        await page.locator('[data-chapter="2"][data-screen="ending"]').waitFor();
        assert.equal(await page.locator('.epilogue-journey strong').last().textContent(),'16');
        if(run===0 || run===2)await shot(run===0?'noteburg-ending':'noteburg-ending-mobile');
        runs.at(-1).noteburg={outcome:final.endingId,scenes:chapterScenes,transfers};
        await page.getByRole('button',{name:'Глава III · Лесная',exact:true}).click();
        const lesnayaFilm=page.locator('[data-chapter="3"][data-screen="cinematic"]');
        await lesnayaFilm.waitFor();
        const carried=await state();
        assert.equal(carried.noteburgEnding,final.endingId);
        for(const key of ['inventory','treasury','men','flags','narvaEnding'])assert.deepEqual(carried[key],final[key]);
        assert.deepEqual(carried.company.roster,final.company.roster);
        assert.deepEqual(carried.company.favor,final.company.favor);
        await lesnayaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        await page.reload();
        assert.equal((await state()).introFrame,1);
        await lesnayaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        assert.equal(await lesnayaFilm.locator('.baltic-chart svg').getAttribute('viewBox'),'0 0 660 500');
        assert.ok(await lesnayaFilm.locator('.polity-border').count()>=10);
        assert.equal(await lesnayaFilm.locator('.campaign-route').count(),1);
        assert.match(await lesnayaFilm.locator('figcaption').textContent(),/1706.*1708/);
        if(run===0)await shot('lesnaya-prologue');
        await lesnayaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        assert.match(await lesnayaFilm.locator('.film-roster').textContent(),/Из Нотебурга/);
        await lesnayaFilm.getByRole('button',{name:'Выйти к дозору',exact:true}).click();
        const lesnayaScenes=[];
        let lesnayaTransfers=0;
        for(let index=0;index<14;index++){
          const current=await state();
          assert.match(current.sceneId,/^lesnaya_/);
          lesnayaScenes.push(current.sceneId);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          const variant=current.sceneId==='lesnaya_scout' && run===2?2:
            current.sceneId==='lesnaya_wagons' && run===1?2:
            current.sceneId==='lesnaya_final'?run+1:1;
          let choiceId=current.sceneId+'.'+variant;
          if(current.sceneId==='lesnaya_report' && run===0){
            const council=page.locator('.compact-council');
            if(!await council.evaluate(details=>details.open))await council.locator(':scope > summary').click();
            for(const side of [0,1]){
              assert.equal(await page.locator('[data-choice="lesnaya_report.agreement"]').count(),0);
              await council.locator('.agreement-sides button').nth(side).click();
              await council.getByRole('button',{name:'Спросить совета',exact:true}).click();
              await council.locator('.agreement-heard').nth(side).waitFor();
            }
            choiceId='lesnaya_report.agreement';
            await shot('lesnaya-council');
          }
          const preferred=page.locator('[data-choice="'+choiceId+'"]');
          if(current.sceneId==='lesnaya_final')assert.equal(await preferred.count(),1);
          await (await preferred.count()?preferred:page.locator('[data-choice]').first()).click();
          await page.locator('[data-chapter="3"][data-screen="consequence"]').waitFor();
          await page.locator('.outcome-footer button').click();
          const next=await state();
          if(next.phase==='ending')break;
          if(next.onRoad){
            lesnayaTransfers++;
            assert.equal(await page.locator('.field-atlas .atlas-stop').count(),4);
            assert.equal(await page.locator('.field-atlas .atlas-regiment').getAttribute('src'),'./assets/v8/regiment-token.png');
            if(run===0 && lesnayaTransfers===1){
              await page.locator('.field-atlas[data-arrived="true"]').waitFor();
              await shot('lesnaya-march');
            }
            await page.getByRole('button',{name:'Войти в сцену',exact:true}).click();
          }
        }
        const lesnayaFinal=await state();
        assert.equal(lesnayaFinal.endingId,['lesnaya_people','lesnaya_record','lesnaya_supply'][run]);
        assert.equal(lesnayaScenes.length,14);
        assert.equal(lesnayaTransfers,3);
        assert.ok(lesnayaScenes.includes(run===2?'lesnaya_wait':'lesnaya_shortcut'));
        await lesnayaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        await page.reload();
        assert.equal((await state()).closingFrame,1);
        await lesnayaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        assert.equal(await lesnayaFilm.locator('h1').textContent(),'Что осталось у Лесной');
        await lesnayaFilm.getByRole('button',{name:'Открыть итог главы',exact:true}).click();
        await page.locator('[data-chapter="3"][data-screen="ending"]').waitFor();
        assert.equal(await page.locator('.epilogue-journey strong').last().textContent(),'14');
        if(run===0 || run===2)await shot(run===0?'lesnaya-ending':'lesnaya-ending-narrow');
        runs.at(-1).lesnaya={outcome:lesnayaFinal.endingId,scenes:lesnayaScenes,transfers:lesnayaTransfers};
        await page.getByRole('button',{name:'Глава IV · Полтава',exact:true}).click();
        const poltavaFilm=page.locator('[data-chapter="4"][data-screen="cinematic"]');
        await poltavaFilm.waitFor();
        const poltavaEntry=await state();
        assert.equal(poltavaEntry.lesnayaEnding,lesnayaFinal.endingId);
        for(const key of ['inventory','documents','treasury','supplies','men','flags','narvaEnding','noteburgEnding'])
          assert.deepEqual(poltavaEntry[key],lesnayaFinal[key]);
        assert.deepEqual(poltavaEntry.company.roster,lesnayaFinal.company.roster);
        assert.deepEqual(poltavaEntry.company.favor,lesnayaFinal.company.favor);
        await poltavaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        await poltavaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        await page.reload();
        assert.equal((await state()).introFrame,2);
        assert.equal(await poltavaFilm.locator('.poltava-chart .campaign-route').count(),2);
        if(run===0)await shot('poltava-prologue');
        await poltavaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        assert.match(await poltavaFilm.locator('.film-roster').textContent(),/Из Лесной/);
        await poltavaFilm.getByRole('button',{name:'Выйти к оврагу',exact:true}).click();
        const poltavaScenes=[];
        let poltavaTransfers=0;
        const decisions={
          poltava_watch:[1,2,3],poltava_mark:[1,2,3],poltava_road:[1,2,2],
          poltava_name:[3,2,3],poltava_copy:[3,1,2],poltava_final:[1,2,3]
        };
        for(let index=0;index<12;index++){
          const current=await state();
          assert.match(current.sceneId,/^poltava_/);
          poltavaScenes.push(current.sceneId);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          const variants=decisions[current.sceneId];
          let choiceId=current.sceneId+'.'+(variants?.[run]??1);
          if(current.sceneId==='poltava_copy' && run===0){
            const council=page.locator('.compact-council');
            if(!await council.evaluate(details=>details.open))await council.locator(':scope > summary').click();
            for(const side of [0,1]){
              assert.equal(await page.locator('[data-choice="poltava_copy.agreement"]').count(),0);
              await council.locator('.agreement-sides button').nth(side).click();
              await council.getByRole('button',{name:'Спросить совета',exact:true}).click();
              await council.locator('.agreement-heard').nth(side).waitFor();
            }
            choiceId='poltava_copy.agreement';
            await shot('poltava-council');
          }
          const preferred=page.locator('[data-choice="'+choiceId+'"]');
          if(variants)assert.equal(await preferred.count(),1,choiceId);
          await (await preferred.count()?preferred:page.locator('[data-choice]').first()).click();
          await page.locator('[data-chapter="4"][data-screen="consequence"]').waitFor();
          if(current.sceneId==='poltava_copy' && run===1){
            await page.locator('.outcome-items').getByText('Роспись дворов у Ворсклы',{exact:true}).waitFor();
            const withDocument=await state();
            const count=new Set([...withDocument.inventory,...withDocument.documents.map(doc=>doc.id)]).size;
            assert.equal(await page.locator('#bag-count').textContent(),String(count));
          }
          await page.locator('.outcome-footer button').click();
          const next=await state();
          if(next.phase==='ending')break;
          if(next.onRoad){
            poltavaTransfers++;
            assert.equal(await page.locator('.field-atlas .atlas-stop').count(),4);
            assert.equal(await page.locator('.field-atlas .atlas-regiment').getAttribute('src'),'./assets/v8/regiment-token.png');
            if(run===0 && poltavaTransfers===1){
              await page.locator('.field-atlas[data-arrived="true"]').waitFor();
              await shot('poltava-march');
            }
            await page.getByRole('button',{name:'Войти в сцену',exact:true}).click();
          }
        }
        const poltavaFinal=await state();
        assert.equal(poltavaFinal.endingId,['poltava_people','poltava_record','poltava_convoy'][run]);
        assert.equal(poltavaScenes.length,12);
        assert.equal(poltavaTransfers,3);
        assert.ok(poltavaScenes.includes(run===0?'poltava_path':'poltava_road'));
        assert.equal(poltavaFinal.documents.some(doc=>doc.id==='poltava-yard-roll'),run!==2);
        assert.equal(await poltavaFilm.locator('.poltava-chart .campaign-route').count(),1);
        await poltavaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        await page.reload();
        assert.equal((await state()).closingFrame,1);
        await poltavaFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        assert.equal(await poltavaFilm.locator('h1').textContent(),'Что осталось в списке');
        await poltavaFilm.getByRole('button',{name:'Открыть итог главы',exact:true}).click();
        await page.locator('[data-chapter="4"][data-screen="ending"]').waitFor();
        assert.equal(await page.locator('.epilogue-journey strong').last().textContent(),'12');
        if(run===0 || run===2)await shot(run===0?'poltava-ending':'poltava-ending-narrow');
        runs.at(-1).poltava={outcome:poltavaFinal.endingId,scenes:poltavaScenes,transfers:poltavaTransfers};
        await page.getByRole('button',{name:'Глава V · Ништадт',exact:true}).click();
        const nystadFilm=page.locator('[data-chapter="5"][data-screen="cinematic"]');
        await nystadFilm.waitFor();
        const nystadEntry=await state();
        assert.equal(nystadEntry.poltavaEnding,poltavaFinal.endingId);
        for(const key of ['inventory','documents','treasury','supplies','men','flags','narvaEnding','noteburgEnding','lesnayaEnding'])
          assert.deepEqual(nystadEntry[key],poltavaFinal[key]);
        assert.deepEqual(nystadEntry.company.roster,poltavaFinal.company.roster);
        assert.deepEqual(nystadEntry.company.favor,poltavaFinal.company.favor);
        await nystadFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        await page.reload();
        assert.equal((await state()).introFrame,1);
        assert.equal(await nystadFilm.locator('.baltic-chart .campaign-route').count(),2);
        if(run===0)await shot('nystad-prologue');
        for(let frame=0;frame<2;frame++)await nystadFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        assert.match(await nystadFilm.locator('.film-roster').textContent(),/Из Полтавы/);
        await nystadFilm.getByRole('button',{name:'Спуститься к пристани',exact:true}).click();
        const nystadScenes=[];
        let nystadTransfers=0;
        const nystadDecisions={
          nystad_arrival:[1,2,3],nystad_cover:[2,1,3],nystad_interpreter:[2,2,2],
          nystad_ledger:[2,1,2],nystad_two:[2,1,2],nystad_old:[2,2,3],nystad_final:[1,2,3]
        };
        for(let index=0;index<10;index++){
          const current=await state();
          assert.match(current.sceneId,/^nystad_/);
          nystadScenes.push(current.sceneId);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          const variants=nystadDecisions[current.sceneId];
          let choiceId=current.sceneId+'.'+(variants?.[run]??1);
          if(current.sceneId==='nystad_two' && run===0){
            const council=page.locator('.compact-council');
            if(!await council.evaluate(details=>details.open))await council.locator(':scope > summary').click();
            for(const side of [0,1]){
              assert.equal(await page.locator('[data-choice="nystad_two.agreement"]').count(),0);
              await council.locator('.agreement-sides button').nth(side).click();
              await council.getByRole('button',{name:'Спросить совета',exact:true}).click();
              await council.locator('.agreement-heard').nth(side).waitFor();
            }
            choiceId='nystad_two.agreement';
            await shot('nystad-council');
          }
          const preferred=page.locator('[data-choice="'+choiceId+'"]');
          if(variants)assert.equal(await preferred.count(),1,choiceId);
          await (await preferred.count()?preferred:page.locator('[data-choice]').first()).click();
          await page.locator('[data-chapter="5"][data-screen="consequence"]').waitFor();
          await page.locator('.outcome-footer button').click();
          const next=await state();
          if(next.phase==='ending')break;
          if(next.onRoad){
            nystadTransfers++;
            assert.equal(await page.locator('.field-atlas .atlas-stop').count(),4);
            assert.equal(await page.locator('.field-atlas .atlas-regiment').getAttribute('src'),'./assets/v8/regiment-token.png');
            if(run===0 && nystadTransfers===1){
              await page.locator('.field-atlas[data-arrived="true"]').waitFor();
              await shot('nystad-march');
            }
            await page.getByRole('button',{name:'Войти в сцену',exact:true}).click();
          }
        }
        const nystadFinal=await state();
        assert.equal(nystadFinal.endingId,['nystad_people','nystad_record','nystad_home'][run]);
        assert.equal(nystadScenes.length,10);
        assert.equal(nystadTransfers,3);
        assert.ok(nystadScenes.includes(run===0?'nystad_interpreter':'nystad_ledger'));
        assert.equal(nystadFinal.documents.some(doc=>doc.id==='nystad-return-roll'),run!==2);
        await nystadFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        await page.reload();
        assert.equal((await state()).closingFrame,1);
        assert.ok(await nystadFilm.locator('.baltic-chart .polity-border').count()>=10);
        assert.match(await nystadFilm.locator('figcaption').textContent(),/Границы после мира.*1721/);
        if(run===0)await shot('nystad-peace');
        await nystadFilm.getByRole('button',{name:'Дальше',exact:true}).click();
        assert.equal(await nystadFilm.locator('h1').textContent(),'После последнего приказа');
        await nystadFilm.getByRole('button',{name:'Открыть итог кампании',exact:true}).click();
        const campaignEnd=page.locator('[data-chapter="5"][data-screen="ending"]');
        await campaignEnd.waitFor();
        assert.deepEqual(await campaignEnd.locator('.campaign-record-list .kicker').allTextContents(),
          ['Нарва · 1700','Нотебург · 1702','Лесная · 1708','Полтава · 1709','Ништадт · 1721']);
        assert.equal(await campaignEnd.locator('.campaign-record-list h3').last().textContent(),await campaignEnd.locator('h1').textContent());
        const orders=nystadFinal.journal.filter(entry=>entry.kind==='decision');
        assert.equal(await campaignEnd.locator('.epilogue-journey strong').last().textContent(),String(orders.length));
        assert.equal(await campaignEnd.locator('.epilogue-order h3').first().textContent(),orders[0].title);
        if(run===0 || run===2)await shot(run===0?'campaign-ending':'campaign-ending-narrow');
        await page.reload();
        assert.equal(await campaignEnd.locator('.campaign-record-list li').count(),5);
        runs.at(-1).nystad={outcome:nystadFinal.endingId,scenes:nystadScenes,transfers:nystadTransfers};
      }
      break;
    }
    const travelling=await page.locator('[data-screen="travel"]').count();
    maps+=travelling;
    if(travelling){
      const stop=await page.locator('.march-itinerary li').evaluateAll(nodes=>nodes.findIndex(el=>el.getAttribute('aria-current')==='step'));
      assert.equal(stop,++lastStop);
      assert.equal(await page.locator('.atlas-stop').count(),8);
      assert.ok((await page.locator('.arrival-purpose').textContent()).length>20);
      assert.equal(await page.locator('.march-itinerary button[aria-pressed="true"]').count(),1);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(!step){
        const beforeInspection=await state();
        assert.match(await page.locator('.arrival-purpose').textContent(),[/писарю сумку/,/спрятать второй лист/,/имя в донесении/][run]);
        const departure=page.locator('.march-itinerary button').first();
        await departure.focus();
        await departure.press('Enter');
        assert.match(await page.locator('.march-note').textContent(),/Последняя сцена здесь/);
        assert.equal(await page.locator('.atlas-inspected').count(),1);
        const unvisited=page.locator('.atlas-stop').last();
        await unvisited.click();
        assert.match(await page.locator('.march-note').textContent(),/ещё не добрался/);
        assert.equal(await page.locator('.march-itinerary button').last().getAttribute('aria-pressed'),'true');
        assert.deepEqual(await state(),beforeInspection);
        await page.locator('.march-itinerary .current button').click();
        assert.equal(await page.locator('.atlas-inspected').count(),0);
        if(run===2) await shot('march-mobile');
      }
    }
    if(!run&&!step){
      assert.equal(travelling,1);
      assert.equal(await page.locator('.field-atlas .atlas-regiment').count(),1);
      assert.ok(await page.locator('.field-atlas>img').first().evaluate(img=>{
        const embedded=document.getElementById('chapter-art');
        const source=embedded?JSON.parse(embedded.textContent)['narva-atlas-snow']:'./assets/v8/narva-atlas-snow.jpg';
        return img.getAttribute('src')===source;
      }));
      assert.deepEqual(await page.locator('.atlas-landmark').allTextContents(),['Нарва','Ивангород']);
      await page.locator('.field-atlas[data-arrived="true"]').waitFor();
      assert.ok(await page.evaluate(()=>storyAudio.src.endsWith('/preobrazhensky.mp3')));
      await shot('march');
    }
    if(travelling){
      const onRoad=await state();
      await page.locator('.arrival-rations').waitFor();
      await page.getByRole('button',{name:'Войти в сцену'}).click();
      assert.equal((await state()).supplies,Math.max(0,onRoad.supplies-2));
    }
    else assert.equal(await page.locator('.scene-location').count(),1);
    assert.ok(await choices.count()>0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.ok(checkedOrdinaryCouncil);
  await ctx.close();
 }
 assert.equal(runs.length,3);assert.deepEqual(errors,[]);await writeFile(out+'/runs.json',JSON.stringify(runs,null,2));
 assert.ok(runs.every(r=>r.abbreviated>0 && r.maps<r.scenes.length));
 assert.deepEqual(runs.map(run=>run.outcome),['public_record','corrected_order','joint_keys']);

 const fixture=new StoryGame({guided:true});
 assert.ok(fixture.setIntro(null));
 const race=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference'});
 race.on('pageerror',e=>errors.push(String(e)));
 await race.addInitScript(save=>{
   localStorage.setItem('echoes.narva.v8.1.current',JSON.stringify(save));
   window.websim={chat:{completions:{create({messages}){
     const context=JSON.parse(messages[1].content);
     if(!context.faction)return Promise.resolve({content:'{}'});
     return new Promise(resolve=>{
       window.finishConsult=()=>resolve({content:JSON.stringify({card:context.choices[0].id,text:'Сначала прочтите письмо.'})});
     });
   }}}};
 },fixture.snapshot());
 await race.goto(url);
 const health=race.locator('#resources [data-resource="hp"]');
 await health.click();
 await race.getByRole('button',{name:'Вернуться в игру'}).click();
 await race.waitForFunction(()=>document.activeElement?.dataset.resource==='hp');
 await race.getByRole('button',{name:'Спросить совета',exact:true}).click();
 await race.waitForFunction(()=>typeof window.finishConsult==='function');
 await race.evaluate(()=>{
   document.querySelector('[data-choice="satchel.1"]').click();
   window.finishConsult();
 });
 await race.waitForFunction(()=>JSON.parse(localStorage.getItem('echoes.narva.v8.1.current')).visited.includes('satchel'));
 await race.close();
 assert.deepEqual(errors,[]);
 console.log(runs.map(r=>[r.outcome,r.scenes.length,r.scenes[1],r.abbreviated,r.maps]));
}finally{await browser.close();}
