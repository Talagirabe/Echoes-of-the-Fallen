export const recordings = [
  {id:'semyonovsky',title:'Марш Лейб-гвардии Семёновского полка',detail:'Полковой марш эпохи Павла I.',group:'russian'},
  {id:'preobrazhensky',title:'Марш Лейб-гвардии Преображенского полка',detail:'Запись из файла deti-online.com.',group:'russian'},
  {id:'kav',title:'kav.mp3',detail:'Название в файле не указано.',group:'russian'},
  {id:'sib',title:'Дорожка 12',detail:'Файл sib.mp3. Исполнитель не указан.',group:'russian'},
  {id:'al',title:'Дорожка 1',detail:'Файл al.mp3.',group:'russian'},
  {id:'vi-ga-fram',title:'Vi gå fram, fram, fram',detail:'Бьёрн Форселль и оркестр Нильса Кюнделя.',group:'swedish'},
  {id:'melangtaras',title:'Melangtäras intåg i Kallsta',group:'swedish'},
  {id:'malajen',title:'Malajen',detail:'Хьялмар Петерсон.',group:'swedish'},
  {id:'bevaringsliv',title:'Beväringsliv',group:'swedish'}
];

export class RecordingPlayer {
  constructor(saved) {
    this.audio = new Audio();
    this.audio.preload = 'none';
    const index = recordings.findIndex(track=>track.id===saved?.id);
    this.load(index<0 ? 0 : index,index<0 ? 0 : saved.time);
    this.audio.addEventListener('ended',()=>{
      this.load((this.index+1)%recordings.length);
      void this.play().catch(()=>{});
    });
  }

  get track() { return recordings[this.index]; }

  load(index,time=0) {
    this.index=index;
    this.audio.src='./assets/v8/audio/'+this.track.id+'.mp3';
    if(Number.isFinite(time) && time>0) this.audio.currentTime=time;
  }

  play() { return this.audio.play(); }

  pause() { this.audio.pause(); }

  snapshot() { return {id:this.track.id,time:this.audio.currentTime}; }
}
