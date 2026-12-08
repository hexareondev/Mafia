export const titles={mafia:'Мафия',detective:'Комиссар',doctor:'Доктор',civil:'Мирный житель'};
export const phases={lobby:'Лобби',night:'Ночь',morning:'Рассвет',talk:'Обсуждение',vote:'Голосование',end:'Итоги партии'};
const seconds={night:40,morning:8,talk:60,vote:35};
const botNames=['Вера','Лев','Мира','Ян','Ника','Артур','Лида','Марк','Ева','Тим','Зоя','Юра'];
const pick=a=>a[Math.floor(Math.random()*a.length)];
export function ensure(ok,message){if(!ok)throw Error(message)}
function player(name,id,bot=false){
  name=String(name??'').trim().slice(0,22);ensure(name,'Введите имя');
  return {id,name,bot,alive:true,notes:[]};
}
export function create(code,name){
  const host=player(name,crypto.randomUUID());
  return {code,host:host.id,players:[host],phase:'lobby',round:0,version:0,moves:{},news:'',deadline:0};
}
export function join(g,name,bot=false){
  ensure(g.phase==='lobby','Партия уже началась');ensure(g.players.length<12,'Комната заполнена');
  const p=player(name,crypto.randomUUID(),bot);
  ensure(!g.players.some(a=>a.name.toLowerCase()===p.name.toLowerCase()),'Это имя уже занято');
  g.players.push(p);return p.id;
}
function enter(g,phase,now){
  g.phase=phase;g.version++;g.moves={};g.deadline=seconds[phase]?now+seconds[phase]*1000:0;
  if(phase==='night')g.round++;
  if(phase==='night'||phase==='vote'){
    for(const p of g.players.filter(p=>p.bot)){
      const choices=targets(g,p);
      if(choices.length)g.moves[p.id]=pick(choices).id;
    }
  }
}
function targets(g,p){
  if(!p.alive)return [];
  if(g.phase==='vote')return g.players.filter(q=>q.alive&&q.id!==p.id);
  if(g.phase!=='night'||p.role==='civil')return [];
  return g.players.filter(q=>q.alive&&(p.role==='doctor'||q.id!==p.id)&&(p.role!=='mafia'||q.role!=='mafia'));
}
function plurality(ids){
  const counts=new Map();
  for(const id of ids)counts.set(id,(counts.get(id)||0)+1);
  const max=Math.max(...counts.values()),winners=[...counts].filter(([,n])=>n===max);
  return winners.length===1?winners[0][0]:null;
}
function victory(g){
  const alive=g.players.filter(p=>p.alive),m=alive.filter(p=>p.role==='mafia').length;
  return !m?'Город победил':m*2>=alive.length?'Мафия победила':'';
}
export function leavePlayer(g,id){
  ensure(id!==g.host,'Хост может закрыть комнату');
  const p=g.players.find(q=>q.id===id);
  ensure(p,'Участник не найден');
  if(g.phase==='lobby'){
    g.players=g.players.filter(q=>q.id!==id);
    return;
  }
  if(g.phase==='end'||!p.alive)return;
  p.alive=false;
  for(const [actor,target] of Object.entries(g.moves)){
    if(actor===id||target===id)delete g.moves[actor];
  }
  g.news=p.name+' покидает игру';
  g.winner=victory(g);
  if(g.winner)enter(g,'end',Date.now());
}
export function advance(g,now=Date.now()){
  const byId=id=>g.players.find(p=>p.id===id);
  if(g.phase==='night'){
    const moves=g.players.filter(p=>p.alive&&g.moves[p.id]);
    const attack=plurality(moves.filter(p=>p.role==='mafia').map(p=>g.moves[p.id]));
    const saved=moves.some(p=>p.role==='doctor'&&g.moves[p.id]===attack);
    for(const p of moves.filter(p=>p.role==='detective')){
      const q=byId(g.moves[p.id]);p.notes.push(q.name+' — '+(q.role==='mafia'?'мафия':'на стороне города'));
    }
    const dead=attack&&!saved?byId(attack):null;
    if(dead)dead.alive=false;
    g.news=dead?'Ночью выбыл игрок '+dead.name:'Этой ночью все выжили';
  }else if(g.phase==='vote'){
    const out=byId(plurality(Object.values(g.moves)));
    if(out)out.alive=false;
    g.news=out?'По итогам голосования выбывает '+out.name:'Большинства нет. Все остаются в игре';
  }
  g.winner=victory(g);
  enter(g,g.winner?'end':({night:'morning',morning:'talk',talk:'vote',vote:'night'})[g.phase],now);
}
export function action(g,id,a,now=Date.now()){
  const p=g.players.find(p=>p.id===id);ensure(p,'Участник не найден');
  ensure(a.version===g.version,'Фаза уже сменилась');
  if(a.type==='move'){
    ensure(targets(g,p).some(q=>q.id===a.target),'Этот ход недоступен');
    ensure(!g.moves[id],'Ход уже принят');g.moves[id]=a.target;return;
  }
  ensure(id===g.host,'Эта кнопка доступна хосту');
  if(a.type==='bot'){
    const name=botNames.find(n=>!g.players.some(p=>p.name.toLowerCase()===n.toLowerCase()));
    join(g,name,true);return;
  }
  if(a.type==='start'){
    ensure(g.phase==='lobby'&&g.players.length>=6,'Нужно минимум 6 игроков');
    const n=g.players.length,deck=['detective','doctor',...Array(n>=9?2:1).fill('mafia')];
    while(deck.length<n)deck.push('civil');
    for(let i=deck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
    g.players.forEach((p,i)=>p.role=deck[i]);enter(g,'night',now);return;
  }
  ensure(a.type==='skip'&&seconds[g.phase],'Действие недоступно');advance(g,now);
}
export function view(g,id){
  const p=g.players.find(p=>p.id===id);ensure(p,'Участник не найден');
  return {code:g.code,host:g.host,id,phase:g.phase,round:g.round,version:g.version,deadline:g.deadline,
    news:g.news,winner:g.winner,role:p.role,notes:p.notes,targets:targets(g,p).map(q=>q.id),move:g.moves[id],
    players:g.players.map(({id,name,bot,alive,role})=>({id,name,bot,alive,role:g.phase==='end'?role:undefined}))};
}
