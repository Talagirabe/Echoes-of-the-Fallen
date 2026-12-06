const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const mouse = globalThis.matchMedia?.('(hover: hover) and (pointer: fine)');

export function motionAllowed() {
  return !reduced?.matches && globalThis.document?.body.dataset.motion!=='off';
}

export function cardLight(hand) {
  if(!mouse?.matches || !motionAllowed())return;
  hand.addEventListener('pointermove',event=>{
    if(event.pointerType!=='mouse')return;
    const card=event.target.closest('button[data-choice]');
    if(!card || hand.dataset.choosing)return;
    const box=card.getBoundingClientRect();
    const x=Math.max(0,Math.min(1,(event.clientX-box.left)/box.width));
    const y=Math.max(0,Math.min(1,(event.clientY-box.top)/box.height));
    card.style.setProperty('--light-x',x*100+'%');
    card.style.setProperty('--light-y',y*100+'%');
    card.style.setProperty('--art-x',(x-.5)*-5+'px');
    card.style.setProperty('--art-y',(y-.5)*-5+'px');
  });
}

export async function liftChoice(hand,card) {
  hand.dataset.choosing='true';
  card.classList.add('card-chosen');
  for(const button of hand.children)button.disabled=true;
  if(!motionAllowed())return;
  const animation=card.animate([
    {transform:'perspective(950px) translateY(0) rotateY(0)'},
    {transform:'perspective(950px) translateY(-9px) rotateY(17deg)',offset:.6},
    {transform:'perspective(950px) translateY(-12px) rotateY(62deg)'}
  ],{duration:245,fill:'forwards',easing:'cubic-bezier(.24,.58,.34,1)'});
  await animation.finished.catch(()=>{});
}

export function markStage(page,key) {
  page.classList.toggle('fresh-stage',page.dataset.stageKey!==key && motionAllowed());
  page.dataset.stageKey=key;
}
