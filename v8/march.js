import { motionAllowed } from './motion.js';

// A local field sketch. Coordinates locate fictional encounters, not historical troop positions.
const places = [
  ['Ставка',18,34,'council','satchel lantern drumskin mapboard first_watch'],
  ['Полковая кухня',28,59,'hearth','loaf pay breadwitness twelvebowls broth'],
  ['Лазарет',12,76,'infirmary','blanket cuff seam thread skyhook coldyard widowsleeve warddoor'],
  ['Обоз',46,77,'stables','stables stableboy counterfoil departure bellrope witness_cart harness burntwagon loanboots'],
  ['Писчая изба',40,28,'archive','wax tongs docket glove ashes copies falsefold latched spiltink reedpen case_public_note case_hidden_note case_custody_note'],
  ['Мельничный двор',56,47,'mill','millstone flour_child seedbin blackbook millgate reeve'],
  ['Переправа',70,72,'ferry','ferryman icehole wharf crossing'],
  ['Караул за рекой',86,45,'watch','whitecloth names truce custody lampblack exchange counterpass letterhome boundary loanvoice otherregister'],
  ['Дом разбора',78,18,'trial','sieve whitethread twoaccounts witnessdoor finalhearing decree sealedpacket pocketbook case_public_hearing case_hidden_hearing case_custody_hearing case_public_final case_hidden_final case_custody_final']
].map(([name,x,y,art,ids])=>({name,x,y,art,events:ids.split(' ')}));
const lookup=new Map(places.flatMap(p=>p.events.map(id=>[id,p])));
export const placeFor=id=>lookup.get(id);

export const marchStops = [
  {name:'Ставка',x:17,y:29},
  {name:'Зимний лагерь',x:16,y:88},
  {name:'Писчий двор',x:28,y:46},
  {name:'Мельница',x:50,y:83},
  {name:'Речной пост',x:60,y:54},
  {name:'Переправа',x:70,y:86},
  {name:'Лазарет',x:86,y:66},
  {name:'Дом разбора',x:90,y:54}
];
const narvaLandmarks=[{name:'Нарва',x:64,y:24},{name:'Ивангород',x:85,y:24}];
export const stopForAct=act=>marchStops[act];

export function marchMap(fromIndex, toIndex, illustration, animate, onInspect, stops=marchStops, name='Окрестности Нарвы') {
  const from=stops[fromIndex],to=stops[toIndex];
  const board=document.createElement('div');
  board.className='march-board field-atlas';
  illustration.alt='';
  board.append(illustration);
  const region=document.createElement('span');
  region.className='atlas-region';region.textContent=name;
  board.append(region);
  const compass=document.createElement('span');
  compass.className='atlas-compass';compass.textContent='С';
  compass.setAttribute('aria-hidden','true');
  board.append(compass);
  for(const landmark of stops===marchStops?narvaLandmarks:[]){
    const label=document.createElement('span');
    label.className='atlas-landmark';label.textContent=landmark.name;
    label.style.left=landmark.x+'%';label.style.top=landmark.y+'%';
    board.append(label);
  }
  for(const [index,stop] of stops.entries()){
    const pin=document.createElement('button');
    pin.type='button';
    pin.tabIndex=-1; // The same stops are reachable in route order below the drawing.
    pin.className='atlas-stop';
    if(index===toIndex) pin.classList.add('next');
    else if(index===fromIndex) pin.classList.add('origin');
    pin.style.left=stop.x+'%';pin.style.top=stop.y+'%';
    pin.textContent=stop.name;
    pin.setAttribute('aria-controls','march-note');
    pin.addEventListener('click',()=>onInspect(index));
    board.append(pin);
  }
  const token=document.createElement('img');
  token.src='./assets/v8/regiment-token.png';token.className='atlas-regiment';
  token.alt='Фигурка отряда';
  token.style.left=to.x+'%';token.style.top=to.y+'%';
  board.append(token);
  if(animate && from && from!==to && motionAllowed()){
    const point=({x,y})=>({left:x+'%',top:y+'%'});
    Object.assign(token.style,point(from));
    Promise.allSettled([illustration.decode(),token.decode()]).then(()=>{
      if(!token.isConnected) return;
      Object.assign(token.style,point(to));
      if(!motionAllowed())return;
      const frames=[0,.24,.51,.77,1].map((t,i)=>({
        ...point({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t+Math.sin(t*Math.PI)*2}),
        transform:i===0 || i===4?'translate(-50%,-91%)':
          'translate(-50%,'+(i%2?-103:-91)+'%) rotate('+(i%2?-3:2)+'deg)',
        offset:t
      }));
      const travel=token.animate(frames,{duration:1750,easing:'ease-in-out'});
      travel.finished.then(()=>{board.dataset.arrived='true';}).catch(()=>{});
    });
  }
  return board;
}
