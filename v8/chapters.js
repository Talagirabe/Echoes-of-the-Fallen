import { events,endings } from './content.js';
import { marchStops } from './march.js';
import { prologue } from './prologue.js';
import { noteburgEvents,noteburgEndings,noteburgPrologue,noteburgClosing,noteburgStops } from './noteburg.js';
import { lesnayaEvents,lesnayaEndings,lesnayaPrologue,lesnayaClosing,lesnayaStops } from './lesnaya.js';
import { poltavaEvents,poltavaEndings,poltavaPrologue,poltavaClosing,poltavaStops } from './poltava.js';
import { nystadEvents,nystadEndings,nystadPrologue,nystadClosing,nystadStops } from './nystad.js';

const chapters={
  1:{name:'Нарва',label:'Глава I · Нарва',year:1700,events,endings,prologue,closing:[],
    stops:marchStops,atlas:'narva-atlas-snow',region:'Окрестности Нарвы',ambient:'winter-camp-ui',enter:'Войти в лагерь'},
  2:{name:'Нотебург',label:'Глава II · Нотебург',year:1702,events:noteburgEvents,endings:noteburgEndings,
    prologue:noteburgPrologue,closing:noteburgClosing,stops:noteburgStops,atlas:'noteburg-atlas',
    region:'Исток Невы · Орешек',ambient:'noteburg-shore',enter:'Выйти к причалу',previousEnding:'narvaEnding',from:'Из Нарвы'},
  3:{name:'Лесная',label:'Глава III · Лесная',year:1708,events:lesnayaEvents,endings:lesnayaEndings,
    prologue:lesnayaPrologue,closing:lesnayaClosing,stops:lesnayaStops,atlas:'lesnaya-atlas',
    region:'Окрестности Лесной',ambient:'lesnaya-wagons',councilArt:'lesnaya-yard',enter:'Выйти к дозору',previousEnding:'noteburgEnding',from:'Из Нотебурга'},
  4:{name:'Полтава',label:'Глава IV · Полтава',year:1709,events:poltavaEvents,endings:poltavaEndings,
    prologue:poltavaPrologue,closing:poltavaClosing,stops:poltavaStops,atlas:'poltava-atlas',
    region:'Полтава · Ворскла',ambient:'poltava-ridge',councilArt:'poltava-yard',enter:'Выйти к оврагу',previousEnding:'lesnayaEnding',from:'Из Лесной'},
  5:{name:'Ништадт',label:'Глава V · Ништадт',year:1721,events:nystadEvents,endings:nystadEndings,
    prologue:nystadPrologue,closing:nystadClosing,stops:nystadStops,atlas:'nystad-atlas',region:'Гавань Ништадта',
    ambient:'nystad-harbor',councilArt:'nystad-room',enter:'Спуститься к пристани',previousEnding:'poltavaEnding',from:'Из Полтавы',final:true}
};

export const chapterFor=number=>chapters[number];
export const campaignEvents=Object.values(chapters).flatMap(chapter=>chapter.events);
export const campaignEndings=Object.values(chapters).flatMap(chapter=>chapter.endings);
