// The regiment's schematic. Confirmed positions arrive only with the battle dispatch.
export function drawChart(container, battle) {
  const board = document.createElement('div'); board.className='chart-board';
  const canvas = document.createElement('canvas'); canvas.width=1000;canvas.height=500;
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Полковой чертёж берегов Наровы и переправы');
  board.append(canvas);
  const g=canvas.getContext('2d');
  const paper=g.createLinearGradient(0,0,1000,500);
  paper.addColorStop(0,'#b5a27c');paper.addColorStop(.5,'#ddcda5');paper.addColorStop(1,'#b4a27d');
  g.fillStyle=paper;g.fillRect(0,0,1000,500);
  // Deterministic survey hatching and wood symbols.
  g.strokeStyle='#7c74584d';g.lineWidth=1;
  for(let k=0;k<11;k++) {
    g.beginPath();g.moveTo(-20,k*18-40);g.bezierCurveTo(120,k*18+40,280,k*8-20,350,k*8-85);g.stroke();
    g.beginPath();g.moveTo(715+k*6,540);g.bezierCurveTo(600+k*10,315,880+k*11,345,1050,260+k*9);g.stroke();
  }
  g.strokeStyle='#59654699';g.lineWidth=1.4;
  for(const [cx,cy,cols,rows] of [[105,165,7,3],[570,32,6,3],[755,227,7,4]]) {
    for(let row=0;row<rows;row++) for(let col=0;col<cols-row;col++) {
      const x=cx+col*19+(row%2)*8,y=cy+row*14+Math.sin(col*17)*3;
      g.beginPath();g.moveTo(x-5,y);g.lineTo(x,y-9);g.lineTo(x+5,y);g.moveTo(x,y-9);g.lineTo(x,y+3);g.stroke();
    }
  }
  function river(width,color) {
    g.beginPath();g.moveTo(215,-12);g.bezierCurveTo(285,93,329,103,425,184);g.bezierCurveTo(520,256,373,318,490,377);
    g.bezierCurveTo(602,435,590,445,694,512);g.strokeStyle=color;g.lineWidth=width;g.stroke();
  }
  river(48,'#667568');river(44,'#99a9a0');river(25,'#acb9ad');
  g.strokeStyle='#786848';g.lineWidth=2;g.setLineDash([9,7]);g.beginPath();g.moveTo(55,420);
  g.bezierCurveTo(265,378,340,293,433,277);g.bezierCurveTo(640,225,774,87,952,102);g.stroke();g.setLineDash([]);
  g.save();g.translate(431,277);g.rotate(-.25);g.fillStyle='#a08056';g.fillRect(-30,-5,60,10);g.strokeStyle='#564939';g.strokeRect(-30,-5,60,10);g.restore();
  g.font='italic 21px Georgia';g.fillStyle='#4e584b';g.fillText('Нарова',292,86);g.fillText('Переправа',455,304);
  g.fillStyle='#615840';g.font='italic 17px Georgia';g.fillText('дорога к обозу',69,397);g.fillText('ольшаник',775,315);
  g.fillStyle='#514a38';g.font='20px Georgia';g.fillText('С',945,49);g.beginPath();g.moveTo(952,57);g.lineTo(947,83);g.lineTo(952,77);g.lineTo(957,83);g.closePath();g.fill();
  g.strokeStyle='#6e624c';g.lineWidth=2;g.strokeRect(12,12,976,476);g.lineWidth=1;g.strokeRect(17,17,966,466);
  const detail=document.createElement('p');detail.className='chart-detail';detail.setAttribute('aria-live','polite');
  detail.textContent=battle ? 'Выберите отметку на чертеже, чтобы прочесть запись.' : 'Места отрядов появятся с первым донесением.';
  for (const p of battle?.positions || []) {
    const marker=document.createElement('button');marker.type='button';marker.className='map-pin '+p.side;
    marker.style.left=(5+p.x*7.6)+'%';marker.style.top=(8+p.y*7.4)+'%';marker.textContent=p.name;
    marker.setAttribute('aria-pressed','false');
    marker.addEventListener('click',() => {
      for(const other of board.querySelectorAll('button')) other.setAttribute('aria-pressed',String(marker===other));
      detail.textContent=p.name+' · квадрат '+(p.x+1)+'–'+(p.y+1)+'. '+(p.side==='opponent' ? 'Наблюдение с этого берега: '+battle.enemyOrder+'.' : battle.description);
    });
    board.append(marker);
  }
  container.append(board,detail);
}
