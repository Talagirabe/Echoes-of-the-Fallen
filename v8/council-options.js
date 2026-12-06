import {poltavaRegister} from './poltava.js';
import {nystadRegister} from './nystad.js';

const options={
  first_watch:{
    label:'Сверить два списка при старших',art:'clerks-receipt',allies:[0,1],
    terms:'Солдаты назовут своих, а писарь заверит копию для штаба.',
    result:'Старшие палаток называют людей по именам. Писарь сверяет общий список с их копиями и отдельно записывает тех, кого ещё ищут.',
    effects:{advance:true,flags:['open_roll'],morale:2,influence:2}
  },
  mapboard:{
    label:'Свести имена и подводы в одну ведомость',art:'verify',allies:[0,2],
    terms:'Солдатские старшие ведут именной счёт, обозные отмечают каждую подводу.',
    result:'Белов сверяет имена, а обозные называют тех, кто уже занял место в санях. В общей ведомости видны и люди, и повозки.',
    effects:{flags:['headcount','civilian_roll'],morale:3,supplies:-2}
  },
  noteburg_promise:{
    label:'Назначить обратный рейс под расписку',art:'noteburg-ferry',allies:[1,2],
    terms:'Штаб признает очередь, а возчики выделят гребцов для обратного рейса.',
    result:'Полковая служба ставит печать под списком гребцов. Обозные обязуются вернуть лодку за теми, кто не может сойти сам.',
    effects:{advance:true,flags:['ladoga_return','ladoga_word'],influence:2,supplies:-3}
  },
  lesnaya_report:{
    label:'Сдать общий лист с показаниями',art:'lit-seal',allies:[0,1],
    terms:'Солдаты приведут свидетелей, а писарь подпишет только то, что удастся сверить при них.',
    result:'Писарь выслушивает свидетелей по отдельности. Подтверждённые отметки он переносит в опись и ставит печать на обеих копиях.',
    effects:{flags:['lesnaya_report'],morale:2,influence:2}
  },
  poltava_copy:{
    label:'Сверить имена с дворами и писарем',art:'lit-seal',allies:[0,1],
    terms:'Солдатские старшие приведут людей с пристани, а писарь отделит их показания от слухов.',
    result:'Старшие находят свидетелей ещё до выхода со стоянки. Писарь оставляет семье копию с именами и подписями.',
    effects:{flags:['poltava_public'],morale:2,influence:2,document:poltavaRegister}
  },
  nystad_two:{
    label:'Собрать общую роспись двух берегов',art:'lit-seal',allies:[0,1],
    terms:'Солдаты приведут ожидающих, а писарь сверит оба написания и отметит незаполненные строки.',
    result:'При свидетелях писарь готовит два листа. Для имён, которые не подтвердились, он оставляет открытые строки.',
    effects:{flags:['nystad_register'],morale:2,influence:2,document:nystadRegister}
  },
  noteburg_gate:{
    label:'Представить показания носильщиков и писаря',art:'noteburg-gate',allies:[0,1],
    terms:'Солдаты приведут носильщиков, а писарь примет только подтверждённые имена.',
    result:'Носильщики по очереди называют тех, кого видели. Писарь сверяет время рейсов, и аудитор приобщает общий лист к донесению.',
    effects:{flags:['ladoga_report'],morale:2,influence:2}
  }
};

export function councilOption(scene){
  const option=options[scene?.id];
  if(!option)return null;
  const cost=-(option.effects.supplies||0);
  return {...option,id:scene.id+'.agreement',time:1,requires:cost>0?{minSupplies:cost}:{}};
}

export function sceneChoices(scene){
  if(!scene)return [];
  const agreement=councilOption(scene);
  return agreement?[...scene.choices,agreement]:scene.choices;
}
