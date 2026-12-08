import {create,join,ensure,action,advance,view,leavePlayer} from '../game.mjs';
function code(){
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(5)),n=>chars[n%chars.length]).join('');
}
const json=(value,status=200)=>Response.json(value,{status,headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}});
export default {async fetch(req,env){
  const path=new URL(req.url).pathname;
  if(path==='/create'&&req.method==='POST'){
    for(let i=0;i<4;i++){
      const c=code(),room=env.ROOMS.get(env.ROOMS.idFromName(c));
      const r=await room.fetch('https://room/create?code='+c,{method:'POST',body:await req.clone().text()});
      if(r.status!==409)return r;
    }
    return json({error:'Попробуйте ещё раз'},503);
  }
  const m=path.match(/^\/room\/([A-Z2-9]{5})\/(join|live)$/);
  if(!m)return json({error:'Комната не найдена'},404);
  return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
}};
export class Room{
  constructor(ctx){this.ctx=ctx}
  async save(data){
    await this.ctx.storage.transaction(async tx=>{
      await tx.put('room',data);
      if(data.game.deadline)await tx.setAlarm(data.game.deadline);
      else await tx.deleteAlarm();
    });
  }
  send(ws,value){try{ws.send(JSON.stringify(value))}catch{}}
  endSession(ws,code){
    const reason=code===4001?'Room closed':'Player left';
    this.send(ws,{sessionEnded:code===4001?'closed':'left'});
    try{ws.close(code,reason)}catch{}
  }
  publish(g){for(const ws of this.ctx.getWebSockets()){
    const id=ws.deserializeAttachment();if(id&&g.players.some(p=>p.id===id))this.send(ws,view(g,id));
  }}
  async fetch(req){
    return this.ctx.blockConcurrencyWhile(async()=>{
      const u=new URL(req.url),d=await this.ctx.storage.get('room');
      try{
        if(req.method==='POST'&&(u.pathname==='/create'||u.pathname.endsWith('/join'))){
          const {name}=await req.json(),token=crypto.randomUUID();
          if(u.pathname==='/create'){
            if(d)return json({},409);
            const game=create(u.searchParams.get('code'),name);
            await this.save({game,keys:{[token]:game.host}});return json({code:game.code,token});
          }
          ensure(d&&!d.closed,'Комната закрыта или не найдена');const id=join(d.game,name);d.keys[token]=id;
          await this.save(d);this.publish(d.game);return json({code:d.game.code,token});
        }
        ensure(d,'Комната не найдена');ensure(req.headers.get('Upgrade')?.toLowerCase()==='websocket','Требуется WebSocket');
        const [client,server]=Object.values(new WebSocketPair());this.ctx.acceptWebSocket(server);
        return new Response(null,{status:101,webSocket:client});
      }catch(e){return json({error:e.message},400)}
    });
  }
  async webSocketMessage(ws,raw){
    await this.ctx.blockConcurrencyWhile(async()=>{
      try{
        const a=JSON.parse(raw),d=await this.ctx.storage.get('room');
        let id=ws.deserializeAttachment();
        if(!d||d.closed){this.endSession(ws,4001);return}
        if(id && !Object.values(d.keys).includes(id)){this.endSession(ws,4002);return}
        if(!id){
          if(!Object.hasOwn(d.keys,a.token)){ws.close(1008,'Invalid session');return}
          id=d.keys[a.token];ws.serializeAttachment(id);
        }else{
          if(a.type==='closeRoom'){
            ensure(id===d.game.host,'Закрыть комнату может только хост');
            await this.ctx.storage.transaction(async tx=>{
              await tx.put('room',{closed:true});
              await tx.deleteAlarm();
            });
            for(const peer of this.ctx.getWebSockets())this.endSession(peer,4001);
            return;
          }
          if(a.type==='leaveRoom'){
            leavePlayer(d.game,id);
            for(const [token,owner] of Object.entries(d.keys))if(owner===id)delete d.keys[token];
            await this.save(d);
            for(const peer of this.ctx.getWebSockets())if(peer.deserializeAttachment()===id)this.endSession(peer,4002);
            this.publish(d.game);return;
          }
          if(d.game.deadline&&Date.now()>=d.game.deadline){advance(d.game);await this.save(d);this.publish(d.game);return}
          action(d.game,id,a);await this.save(d);this.publish(d.game);return;
        }
        this.send(ws,view(d.game,id));
      }catch(e){this.send(ws,{error:e.message})}
    });
  }
  async alarm(){await this.ctx.blockConcurrencyWhile(async()=>{
    const d=await this.ctx.storage.get('room');
    if(d?.game?.deadline&&Date.now()>=d.game.deadline){advance(d.game);await this.save(d);this.publish(d.game)}
    else if(d?.game?.deadline)await this.ctx.storage.setAlarm(d.game.deadline);
  })}
  webSocketClose(ws,code){try{ws.close(code===1006?1000:code)}catch{}}
}
