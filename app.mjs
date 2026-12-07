import {create,join,action,advance,view,titles,phases} from './game.mjs';
import {serverUrl} from './config.mjs';
const root=document.querySelector('#app'),notice=document.querySelector('#notice');
const store='mafia-noir-v1',invite=new URL(location.href).searchParams.get('room')||'';
let session=JSON.parse(localStorage.getItem(store)||'null'),state,ws,retry,selected='',revealed=false,confirmSkip=false,toastTimer,online=false;
const save=()=>localStorage.setItem(store,JSON.stringify(session));
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c]);
const btn=(id,label,style='',disabled=false)=>'<button data-action="'+id+'" class="'+style+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
const face=i=>'./assets/face'+(i%6)+'.webp';
function tell(msg){notice.textContent=msg;notice.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>notice.hidden=true,4500)}
function home(){
  root.className='';root.innerHTML='<h1 class="logo">Мафия</h1><img class="sky" src="./assets/city.webp" alt="Ночная улица под дождём"><div class="layout"><section class="panel"><h2>За игровой стол</h2><label>Ваше имя<input id="name" maxlength="22" autocomplete="nickname" value="'+esc(localStorage.getItem('mafia-name')||'')+'"></label><label>Код комнаты<input id="code" maxlength="5" autocapitalize="characters" value="'+esc(invite)+'" placeholder="Например, K7M4A"></label><div class="actions">'+btn('join','Войти')+btn('create','Создать комнату','sub')+'</div></section><section class="panel"><h2>Пробная партия</h2><p>Один игрок и пять ботов. Пройдите путь от первой ночи до развязки.</p>'+btn('demo','Играть с ботами')+'</section></div>';
}
async function request(path,data){
  if(!serverUrl)throw Error('Онлайн-комнаты ещё не подключены. Доступна пробная партия с ботами.');
  const r=await fetch(serverUrl.replace(/\/$/,'')+path,{method:'POST',body:JSON.stringify(data)});
  const res=await r.json();if(!r.ok)throw Error(res.error||'Сервер недоступен');return res;
}
function connect(){
  clearTimeout(retry);online=false;const url=new URL(serverUrl);url.protocol=url.protocol==='https:'?'wss:':'ws:';url.pathname='/room/'+session.code+'/live';
  ws=new WebSocket(url);const current=ws;
  ws.onopen=()=>ws.send(JSON.stringify({token:session.token}));
  ws.onmessage=e=>{if(ws!==current)return;const data=JSON.parse(e.data);if(data.error)return tell(data.error);online=true;update(data)};
  ws.onclose=e=>{
    if(current!==ws||!session)return;
    online=false;
    if(e.code===1008){leave();tell('Сессия истекла. Войдите в комнату снова.');return}
    if(state)render();else waiting();retry=setTimeout(connect,2000);
  };
}
function waiting(){root.innerHTML='<section class="panel"><h2>Подключение к комнате</h2><p>Восстанавливаем связь…</p>'+btn('leave','На главную','sub')+'</section>'}
function update(s){
  if(!state||s.version!==state.version){selected='';confirmSkip=false}
  state=s;render();
}
function local(){save();update(view(session.game,session.game.host))}
function leave(){
  clearTimeout(retry);if(ws){const s=ws;ws=null;s.close()}state=null;session=null;selected='';revealed=false;confirmSkip=false;
  localStorage.removeItem(store);home();
}
function roster(){
  return state.players.map((p,i)=>'<div class="line"><img src="'+face(i)+'" alt=""><b>'+esc(p.name)+'</b><small>'+[p.id===state.id?'Вы':'',p.id===state.host?'Хост':'',p.bot?'Бот':'',!p.alive?'Выбыл':'',p.role?titles[p.role]:''].filter(Boolean).join(' · ')+'</small></div>').join('');
}
const roleText={mafia:'Выберите цель на ночь.',detective:'Проверьте, на чьей стороне игрок.',doctor:'Выберите, кого защитить этой ночью.',civil:'Днём ищите мафию и участвуйте в голосовании.'};
function card(){
  const art={detective:'detective',mafia:'face4',doctor:'face2',civil:'face1'}[state.role];
  return '<section class="card">'+(revealed?'<img src="./assets/'+art+'.webp" alt=""><h2>'+titles[state.role]+'</h2><p>'+roleText[state.role]+'</p>':'<div class="roleback">✦</div><h2>Ваша карта</h2>')+btn('reveal',revealed?'Скрыть карту':'Открыть карту','sub')+(revealed&&state.notes.length?'<p class="gap">'+state.notes.map(esc).join('<br>')+'</p>':'')+'</section>';
}
function turn(){
  if(!state.players.find(p=>p.id===state.id).alive)return '<p>Вы наблюдаете за игрой.</p>';
  if(state.move)return '<p>✓ '+(state.phase==='vote'?'Голос принят':'Ход принят')+'</p>';
  if(!state.targets.length)return '<p>'+({night:'Город спит. Дождитесь рассвета.',talk:'Обсудите подозрения с другими игроками.',morning:'Город просыпается.'}[state.phase]||'Дождитесь следующей фазы.')+'</p>';
  return '<p>'+(state.phase==='vote'?'Выберите кандидата':roleText[state.role])+'</p><div class="grid">'+state.players.map((p,i)=>state.targets.includes(p.id)?'<button data-target="'+p.id+'" aria-pressed="'+(selected===p.id)+'" class="tile '+(selected===p.id?'chosen':'')+'"><img src="'+face(i)+'" alt="">'+(selected===p.id?'✓ ':'')+esc(p.name)+'</button>':'').join('')+'</div><div class="actions">'+btn('move',state.phase==='vote'?'Подтвердить голос':'Подтвердить ход','',!selected)+'</div>';
}
function render(){
  const s=state,lobby=s.phase==='lobby',host=s.id===s.host;
  root.className=s.phase==='night'?'night':'';
  const heading=lobby?'Мафия':s.phase==='end'?s.winner:phases[s.phase];
  const top='<div class="top"><small>'+(session.game?'Пробная партия':online?'На связи':'Восстанавливаем связь…')+(s.round?' · Круг '+s.round:'')+'</small><span class="clock"></span></div>';
  const list='<section class="panel"><h2>За столом · '+s.players.length+'</h2>'+roster()+'</section>';
  let body;
  if(lobby)body=list+'<section class="panel"><h2>Лобби</h2>'+(session.game?'<p>Тренировка с ботами</p>':'<p>Код приглашения<br><strong class="code">'+esc(s.code)+'</strong></p>'+btn('copy','Скопировать ссылку','sub'))+'<p class="hint gap">От 6 до 12 игроков</p><div class="actions">'+(host?btn('bot','Добавить бота','sub',s.players.length>=12)+btn('start','Начать игру','',s.players.length<6):'Ждём начала партии')+'</div></section>';
  else if(s.phase==='end')body=list+'<section class="panel"><h2>Развязка</h2><p>'+esc(s.news)+'</p>'+btn('leave','На главную')+'</section>';
  else body=card()+'<section class="panel"><h2>'+phases[s.phase]+' '+s.round+'</h2><p>'+esc(s.news)+'</p>'+turn()+(host?'<div class="actions gap">'+(confirmSkip?btn('skip','Завершить фазу сейчас')+btn('cancel','Отмена','sub'):btn('askskip','Пропустить фазу','sub'))+'</div>':'')+'</section>';
  root.innerHTML=top+'<h1 class="logo">'+esc(heading)+'</h1><img class="sky" alt="" src="./assets/'+(lobby||s.phase==='night'?'city':'day')+'.webp"><div class="layout">'+body+'</div>';
  clock();
}
function clock(){
  const el=document.querySelector('.clock');if(!el||!state?.deadline)return;
  const n=Math.max(0,Math.ceil((state.deadline-Date.now())/1000));el.textContent=Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
}
function submit(type){
  const a={type,version:state.version,target:selected};
  if(session.game){if(session.game.deadline&&Date.now()>=session.game.deadline)advance(session.game);else action(session.game,state.id,a);local()}
  else{if(!online||ws.readyState!==1)throw Error('Подождите восстановления связи');ws.send(JSON.stringify(a))}
}
root.addEventListener('click',async e=>{
  const button=e.target.closest('button');if(!button)return;
  try{
    if(button.dataset.target){selected=button.dataset.target;render();return}
    const type=button.dataset.action;
    if(['demo','create','join'].includes(type)){
      const name=document.querySelector('#name').value.trim()||(type==='demo'?'Саша':'');
      if(!name)throw Error('Введите имя');
      localStorage.setItem('mafia-name',name);
      if(type==='demo'){const g=create('DEMO',name);for(let i=0;i<5;i++)action(g,g.host,{type:'bot',version:0});session={game:g};local();return}
      const code=document.querySelector('#code').value.toUpperCase().trim();
      if(type==='join'&&!/^[A-Z2-9]{5}$/.test(code))throw Error('Введите код из пяти символов');
      root.querySelectorAll('button').forEach(b=>b.disabled=true);
      try{session=await request(type==='join'?'/room/'+code+'/join':'/create',{name});save();waiting();connect()}
      finally{root.querySelectorAll('button').forEach(b=>b.disabled=false)}
    }else if(type==='copy'){const u=new URL(location.href);u.searchParams.set('room',state.code);await navigator.clipboard.writeText(u.href);tell('Ссылка скопирована')}
    else if(type==='leave')leave();
    else if(type==='reveal'){revealed=!revealed;render()}
    else if(type==='askskip'||type==='cancel'){confirmSkip=type==='askskip';render()}
    else submit(type);
  }catch(err){tell(err.message)}
});
setInterval(()=>{
  if(session?.game?.deadline&&Date.now()>=session.game.deadline){advance(session.game);local()}else clock();
},350);
if(session&&(!invite||session.code===invite)){
  if(session.game)local();else if(serverUrl){waiting();connect()}else home();
}else home();
