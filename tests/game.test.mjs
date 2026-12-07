import test from 'node:test';
import assert from 'node:assert/strict';
import {create,join,action,advance,view} from '../game.mjs';
function table(){
  const g=create('K7M4A','Хост');
  for(let i=0;i<5;i++)action(g,g.host,{type:'bot',version:0});
  action(g,g.host,{type:'start',version:0});return g;
}
test('Партия, права хоста, приватность и завершение',()=>{
  const g=table();assert.equal(g.phase,'night');const p=g.players[1];
  assert.throws(()=>action(g,p.id,{type:'skip',version:g.version}));
  assert.throws(()=>join(g,'Поздний игрок'));
  assert.ok(view(g,g.host).players.every(p=>!p.role));
  g.players.forEach(p=>p.bot=false);g.moves={};
  const mafia=g.players.find(p=>p.role==='mafia');
  const target=g.players.find(p=>p.role==='civil');
  const doctor=g.players.find(p=>p.role==='doctor');
  const detective=g.players.find(p=>p.role==='detective');
  for(const [p,t] of [[mafia,target],[doctor,target],[detective,mafia]])
    action(g,p.id,{type:'move',version:g.version,target:t.id});
  assert.throws(()=>action(g,doctor.id,{type:'move',version:g.version,target:doctor.id}));
  advance(g);assert.ok(target.alive);assert.equal(view(g,detective.id).notes.length,1);
  assert.equal(view(g,doctor.id).notes.length,0);
  advance(g);advance(g);assert.equal(g.phase,'vote');
  for(const p of g.players.filter(p=>p!==mafia))action(g,p.id,{type:'move',version:g.version,target:mafia.id});
  advance(g);assert.equal(g.winner,'Город победил');assert.equal(g.phase,'end');
  assert.ok(view(g,g.host).players.every(p=>p.role));
});
