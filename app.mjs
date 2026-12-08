import {create,join,action,advance,view,titles,phases} from './game.mjs';
import * as config from './config.mjs';
const {serverUrl,relayUrl}=config;
const routes=[...new Set([serverUrl,relayUrl].filter(Boolean))];
let route=serverUrl;
const networkMessage='Не удалось связаться с сервером игры. Проверьте подключение или попробуйте другую сеть.';
const root=document.querySelector('#app'),notice=document.querySelector('#notice');
const store='mafia-noir-v1',invite=new URL(location.href).searchParams.get('room')||'';
let session=JSON.parse(localStorage.getItem(store)||'null'),state,ws,retry,selected='',revealed=false,confirmSkip=false,toastTimer,online=false;
const save=()=>localStorage.setItem(store,JSON.stringify(session));
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c]);
const btn=(id,label,style='',disabled=false)=>'<button data-action="'+id+'" class="'+style+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
const face=i=>'./assets/face'+(i%12)+'.webp';
function tell(msg){notice.textContent=msg;notice.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>notice.hidden=true,4500)}
function home(){
  root.className='';root.innerHTML='<h1 class="logo">Мафия</h1><img class="sky" src="./assets/city.webp" alt="Ночная улица под дождём"><div class="layout"><section class="panel"><h2>За игровой стол</h2><label>Ваше имя<input id="name" maxlength="22" autocomplete="nickname" value="'+esc(localStorage.getItem('mafia-name')||'')+'"></label><label>Код комнаты<input id="code" maxlength="5" autocapitalize="characters" value="'+esc(invite)+'" placeholder="Например, K7M4A"></label><div class="actions">'+btn('join','Войти')+btn('create','Создать комнату','sub')+'</div></section><section class="panel"><h2>Пробная партия</h2><p>Один игрок и пять ботов. Пройдите путь от первой ночи до развязки.</p>'+btn('demo','Играть с ботами')+'</section></div>';
}
async function fetchJSON(url,options,timeout){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const response=await fetch(url,{...options,signal:controller.signal});
    return {response,result:await response.json()};
  }finally{clearTimeout(timer)}
}
async function request(path,data){
  if(!serverUrl)throw Error('Онлайн-комнаты ещё не подключены. Доступна пробная партия с ботами.');
  route=serverUrl;
  if(routes.length>1){
    // Probe before sending the non-idempotent join/create request.
    const probes=routes.map(async base=>{
      const {response,result}=await fetchJSON(base+'/',{cache:'no-store'},base===relayUrl?90000:7000);
      if(response.status!==404 || !result.error)throw Error(networkMessage);
      return base;
    });
    const hint=setTimeout(()=>tell('Проверяем запасное подключение. Первый вход может занять около минуты.'),3500);
    try{route=await Promise.any(probes)}catch{throw Error(networkMessage)}finally{clearTimeout(hint)}
  }
  let response,result;
  try{
    ({response,result}=await fetchJSON(route+path,{method:'POST',body:JSON.stringify(data)},20000));
  }catch{throw Error(networkMessage)}
  if(!response.ok)throw Error(result.error||'Сервер временно недоступен');
  return result;
}
function connect(){
  clearTimeout(retry);online=false;const url=new URL(route);url.protocol=url.protocol==='https:'?'wss:':'ws:';url.pathname='/room/'+session.code+'/live';
  ws=new WebSocket(url);const current=ws;
  const handshake=setTimeout(()=>current.close(),15000);
  ws.onopen=()=>current.send(JSON.stringify({token:session.token}));
  ws.onmessage=e=>{if(ws!==current)return;const data=JSON.parse(e.data);if(data.sessionEnded){clearTimeout(handshake);leave();tell(data.sessionEnded==='closed'?'Комната закрыта':'Вы вышли из комнаты');return}if(data.error)return tell(data.error);clearTimeout(handshake);online=true;sessionStorage.setItem(store,JSON.stringify({token:session.token,state:data}));update(data)};
  ws.onclose=e=>{
    clearTimeout(handshake);
    if(current!==ws||!session)return;
    online=false;
    if(e.code===4001||e.code===4002){leave();tell(e.code===4001?'Комната закрыта':'Вы вышли из комнаты');return}
    if(e.code===1008){leave();tell('Сессия истекла. Войдите в комнату снова.');return}
    route=routes[(routes.indexOf(route)+1)%routes.length];
    if(state)render();else waiting();retry=setTimeout(connect,2000);
  };
}
function waiting(){if(root.querySelector('[data-waiting]'))return;root.innerHTML='<section class="panel" data-waiting><h2>Подключение к комнате</h2><p>Восстанавливаем связь…</p>'+btn('leave','На главную','sub')+'</section>'}
function update(s){
  const phaseChanged=Boolean(state && (s.phase!==state.phase || s.round!==state.round));
  if(!state||s.version!==state.version){selected='';confirmSkip=false}
  state=s;render(phaseChanged);
}
function local(){save();update(view(session.game,session.game.host))}
function leave(){
  clearTimeout(retry);if(ws){const s=ws;ws=null;s.close()}state=null;session=null;selected='';revealed=false;confirmSkip=false;
  localStorage.removeItem(store);sessionStorage.removeItem(store);home();
}
function roster(){
  return state.players.map((p,i)=>'<div class="line"><img src="'+face(i)+'" alt=""><b>'+esc(p.name)+'</b><small>'+[p.id===state.id?'Вы':'',p.id===state.host?'Хост':'',p.bot?'Бот':'',!p.alive?'Выбыл':'',p.role?titles[p.role]:''].filter(Boolean).join(' · ')+'</small></div>').join('');
}
const roleText={mafia:'Выберите цель на ночь.',detective:'Проверьте, на чьей стороне игрок.',doctor:'Выберите, кого защитить этой ночью.',civil:'Днём ищите мафию и участвуйте в голосовании.'};
function card(){
  const front='<div class="seal-frame"><img src="./assets/seal-'+state.role+'.webp" alt=""></div><h2>'+titles[state.role]+'</h2><p>'+roleText[state.role]+'</p>';
  const back='<div class="roleback">✦</div><h2>Ваша карта</h2>';
  return (revealed?front:back)+btn('reveal',revealed?'Скрыть карту':'Открыть карту','sub')+(revealed&&state.notes.length?'<p class="gap">'+state.notes.map(esc).join('<br>')+'</p>':'');
}
function turn(){
  if(!state.players.find(p=>p.id===state.id).alive)return '<p>Вы наблюдаете за игрой.</p>';
  if(state.phase==='night' && !revealed)return '<p>Откройте свою карту, чтобы увидеть ночное действие.</p>';
  if(!state.targets.length)return '<p>'+({night:'Город спит. Дождитесь рассвета.',talk:'Обсудите подозрения с другими игроками.',morning:'Город просыпается.'}[state.phase]||'Дождитесь следующей фазы.')+'</p>';
  return '<p>'+(state.phase==='vote'?'Выберите кандидата':roleText[state.role])+'</p><div class="grid">'+state.players.map((p,i)=>state.targets.includes(p.id)?'<button data-target="'+p.id+'" aria-pressed="false" class="tile"><img src="'+face(i)+'" alt="">'+esc(p.name)+'</button>':'').join('')+'</div><div class="actions">'+btn('move',state.phase==='vote'?'Подтвердить голос':'Подтвердить ход','',true)+'</div>';
}
const contentCache=new WeakMap();
function fill(selector,html){
  const element=root.querySelector(selector);
  if(contentCache.get(element)===html)return;
  const smooth=contentCache.has(element) && element.matches('.turn,.card,.host-actions') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from=smooth?element.getBoundingClientRect().height:0;
  const focusAction=element.contains(document.activeElement)?document.activeElement.dataset.action:null;
  for(const animation of element.getAnimations())animation.cancel();
  element.innerHTML=html;
  contentCache.set(element,html);
  if(focusAction)element.querySelector('[data-action="'+focusAction+'"]')?.focus({preventScroll:true});
  if(smooth){
    const to=element.getBoundingClientRect().height;
    if(Math.abs(to-from)>1)element.animate([
      {height:from+'px',overflow:'clip'},{height:to+'px',overflow:'clip'}
    ],{duration:280,easing:'cubic-bezier(.2,.7,.25,1)'});
    for(const child of element.children)child.animate([{opacity:.55},{opacity:1}],{duration:180});
  }
}
function label(selector,value){
  const element=root.querySelector(selector);
  if(element.textContent!==value)element.textContent=value;
}
function selection(){
  for(const tile of root.querySelectorAll('[data-target]')){
    const next=String(tile.dataset.target===(state.move||selected));
    tile.disabled=Boolean(state.move);
    if(tile.getAttribute('aria-pressed')!==next)tile.setAttribute('aria-pressed',next);
  }
  const button=root.querySelector('[data-action="move"]');
  if(button){
    button.disabled=Boolean(state.move)||!selected;
    const caption=state.move?(state.phase==='vote'?'✓ Голос принят':'✓ Ход принят'):(state.phase==='vote'?'Подтвердить голос':'Подтвердить ход');
    if(button.textContent!==caption)button.textContent=caption;
  }
}
const announcements={night:'Город засыпает',morning:'Город просыпается',talk:'Время обсуждения',vote:'Голосование открыто',end:'Игра окончена'};
function render(phaseChanged=false){
  const s=state,lobby=s.phase==='lobby',ended=s.phase==='end',host=s.id===s.host;
  if(!root.querySelector('.panorama')){
    root.innerHTML='<div class="top"><small></small><span class="clock"></span><span class="room-exit"></span></div><h1 class="logo"></h1><div class="panorama"><img class="sky city" src="./assets/city.webp" alt=""><img class="sky daylight" src="./assets/day-city.webp" alt=""><span class="round-label" hidden></span><span class="phase-caption"></span></div><div class="layout"></div>';
  }
  root.classList.toggle('night',s.phase==='night');
  root.classList.toggle('daylight-scene',!lobby && s.phase!=='night');
  fill('.room-exit',host?btn('closeRoom','Закрыть комнату','sub'):btn('leaveRoom','Выйти из комнаты','sub'));
  label('.logo',lobby?'Мафия':ended?s.winner:phases[s.phase]);
  label('.top small',(session.game?'Пробная партия':online?'На связи':'Восстанавливаем связь…'));
  const period=lobby||ended?'':(s.phase==='night'?'Ночь ':'День ')+s.round;
  label('.round-label',period);
  root.querySelector('.round-label').hidden=!period;
  const layout=root.querySelector('.layout');
  const mode=lobby?'lobby':ended?'end':'playing';
  if(layout.dataset.mode!==mode){
    layout.dataset.mode=mode;
    layout.innerHTML=mode==='playing'
      ? '<section class="card"></section><section class="panel"><h2 class="phase-title"></h2><p class="news"></p><div class="turn"></div><div class="host-actions"></div></section>'
      : '<section class="panel"><h2 class="roster-title"></h2><div class="roster"></div></section><section class="panel details"></section>';
  }
  if(mode==='playing'){
    fill('.card',card());
    label('.phase-title',phases[s.phase]+' '+s.round);
    label('.news',s.news||'');
    fill('.turn',turn());
    selection();
    fill('.host-actions',host?'<div class="actions gap">'+(confirmSkip?btn('skip','Завершить фазу сейчас')+btn('cancel','Отмена','sub'):btn('askskip','Пропустить фазу','sub'))+'</div>':'');
  }else{
    label('.roster-title','За столом · '+s.players.length);
    fill('.roster',roster());
    fill('.details',lobby?'<h2>Лобби</h2>'+(session.game?'<p>Тренировка с ботами</p>':'<p>Код приглашения<br><strong class="code">'+esc(s.code)+'</strong></p>'+btn('copy','Скопировать ссылку','sub'))+'<p class="hint gap">От 6 до 12 игроков</p><div class="actions">'+(host?btn('bot','Добавить бота','sub',s.players.length>=12)+btn('start','Начать игру','',s.players.length<6):'Ждём начала партии')+'</div>':'<h2>Развязка</h2><p>'+esc(s.news)+'</p>');
  }
  clock();
  if(phaseChanged){
    const caption=root.querySelector('.phase-caption');
    caption.textContent=announcements[s.phase]||'';
    for(const animation of caption.getAnimations())animation.cancel();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      caption.animate([{opacity:0},{opacity:1,offset:.18},{opacity:1,offset:.75},{opacity:0}],{duration:1600,easing:'ease-in-out'});
      const heading=root.querySelector('.phase-title')||root.querySelector('.logo');
      heading.animate([{opacity:.25,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:380,easing:'ease-out'});
    }
  }
}
function clock(){
  if(!state)return;
  const n=Math.max(0,Math.ceil((state.deadline-Date.now())/1000));
  label('.clock',state.deadline?Math.floor(n/60)+':'+String(n%60).padStart(2,'0'):'');
}
function submit(type){
  const a={type,version:state.version,target:selected};
  if(session.game){if(session.game.deadline&&Date.now()>=session.game.deadline)advance(session.game);else action(session.game,state.id,a);local()}
  else{if(!online||ws.readyState!==1)throw Error('Подождите восстановления связи');ws.send(JSON.stringify(a))}
}
root.addEventListener('click',async e=>{
  const button=e.target.closest('button');if(!button)return;
  try{
    if(button.dataset.target){selected=button.dataset.target;selection();return}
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
    else if(type==='closeRoom'||type==='leaveRoom'){
      if(type==='closeRoom'&&!window.confirm('Закрыть комнату для всех игроков? Вернуться в эту партию будет нельзя.'))return;
      if(session.game){leave();return}
      submit(type);
    }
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
  if(session.game)local();
  else if(serverUrl){
    const cached=JSON.parse(sessionStorage.getItem(store)||'null');
    if(cached?.token===session.token && cached.state.code===session.code)update(cached.state);
    else waiting();
    connect();
  }else home();
}else home();
