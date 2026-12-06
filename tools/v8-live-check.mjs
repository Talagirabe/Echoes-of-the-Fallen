import { StoryGame } from '../v8/engine.js';
import { StoryModel } from '../v8/model.js';
import { hearCompany } from '../v8/company-ai.js';
import { events } from '../v8/content.js';
import { factions } from '../v8/company.js';

// Run this module in the game host. The probe has no storage and cannot change a player's save.
export async function checkLiveWebSim() {
  const model = new StoryModel();
  if (!model.available()) return { status:'BLOCKED', requests:0,
    reason:'В этом окружении отсутствует доступный websim.chat.completions.create.' };
  const game = new StoryGame();
  const cases = [
    ['satchel','Пусть свидетели увидят оба приказа. Что скажешь, сержант?','satchel.1'],
    ['loaf','Яков, передай раненым моё слово о первом хлебе. К кому стоит идти следом?','loaf.1'],
    ['stables','Заплачу за лёгкую упряжь. Савва, с такой шлеёй кобыла дойдёт?','stables.2']
  ];
  const results = [];
  for (const [scene,input,intended] of cases) {
    if (game.snapshot().sceneId !== scene && !game.select(scene)) throw new Error('Сцена проверки недоступна');
    const start = game.snapshot();
    const r = await model.respond(game,input);
    const confirmed = r?.mode === 'live' && r.choiceId === intended && game.choose(r.choiceId,r.version,r);
    results.push({ scene, mode:r?.mode, reason:r?.reason, confirmed:!!confirmed, reply:r?.text,
      choice:r?.choiceId, event:game.snapshot().suggestedEvent?.id || null, usage:r?.usage || null });
    if (!confirmed && !game.choose(intended,start.version)) throw new Error('Не удалось продолжить проверку');
  }
  const council=new StoryGame({guided:true});
  council.setIntro(null);
  const opening=events.find(event=>event.id===council.snapshot().sceneId);
  const argumentsByFaction=['Я хочу сберечь пайки. Чем поможет ваш приказ?',
    'Можно ли поверить листу, если на нём нет часа отправки?',
    'Что будет с ранеными, если обоз выступит первым?'];
  const debate=[];
  for(const [side,argument] of argumentsByFaction.entries()){
    const before=council.snapshot();
    const answer=await hearCompany(before,opening,council.availableChoices(),side,argument);
    const accepted=answer.source==='live' && council.consult(side,answer,before.version,argument);
    debate.push({faction:factions[side].name,argument,source:answer.source,accepted,choice:answer.card,reply:answer.text});
  }
  const passed = results.every(r => r.confirmed) && results.some(r => r.event) && debate.every(reply=>reply.accepted);
  return { status:passed ? 'PASS' : 'FAIL', requests:results.length+debate.length, results, debate, metrics:model.metrics };
}

if (typeof process !== 'undefined' && import.meta.url === new URL('file:///' + (process.argv[1] || '').replaceAll('\\','/').replace(/^\/+/, '')).href) {
  const result = await checkLiveWebSim();
  console.log(JSON.stringify(result,null,2));
  if (result.status === 'FAIL') process.exitCode = 1;
}
