'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createServer}=require('node:net'),{DatabaseSync}=require('node:sqlite');
const WebSocket=require('ws'),{replay}=require('./replay.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(check){for(let i=0;i<150;i++){const r=check();if(r)return r;await sleep(30);}throw Error('Timed out awaiting service event');}
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cbl-test-')),probe=createServer();
 probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 let proc;const sockets=[];
 async function start(){
   proc=spawn(process.execPath,[path.join(__dirname,'service.cjs')],{env:{...process.env,PORT:String(port),CBL_DATA:dir,CBL_LEDGER:'off'},stdio:['ignore','pipe','pipe']});
   await once(proc.stdout,'data');
 }
 async function stop(){if(proc&&proc.exitCode===null&&proc.signalCode===null){const dead=once(proc,'exit');proc.kill();await dead;}}
 t.after(async()=>{for(const ws of sockets)ws.terminate();await stop();fs.rmSync(dir,{recursive:true,force:true});});
 async function client(token){
   const ws=new WebSocket('ws://127.0.0.1:'+port+'/court',{origin:'http://127.0.0.1:'+port});
   const received=[];sockets.push(ws);ws.on('message',raw=>received.push(JSON.parse(raw)));ws.on('error',()=>{});
   await once(ws,'open');const send=(op,v={})=>ws.send(JSON.stringify({op,...v}));
   const receive=(type,predicate=()=>true)=>wait(()=>{const i=received.findIndex(m=>m.type===type&&predicate(m));return i>=0?received.splice(i,1)[0]:null;});
   send('hello',{token});const session=token||(await receive('session')).token;const profile=(await receive('profile')).profile;
   return {send,receive,session,profile,ws};
 }
 await start();
 return {client,stop,start,dir};
}
test('ranked accounts reconnect after restart, settle once and replay the official inputs',async t=>{
 const {client,stop,start,dir}=await fixture(t);
 let a=await client(),b=await client();
 for(const [i,c] of [a,b].entries()){
   c.send('account',{handle:'baller_'+i,password:'long-test-passphrase'});await c.receive('profile',m=>!!m.profile.handle);
   c.send('queue');await c.receive('queued');
 }
 const ra=await a.receive('room',m=>m.room?.mode==='ranked');await b.receive('room',m=>m.room?.mode==='ranked');
 a.send('ready');b.send('ready');const frame=await a.receive('frame');assert.equal(frame.s.time,300);
 a.send('input',{match:ra.room.id,seq:1,x:0,y:0,action:'shoot'});await a.receive('frame',m=>!!m.s.flight);
 await sleep(1300);await stop();
 await start();a=await client(a.session);b=await client(b.session);
 assert.equal((await b.receive('frame')).match,ra.room.id);
 b.send('leave');const result=(await a.receive('final')).result;assert.equal(result.winner,a.profile.id);
 const pa=(await a.receive('profile',m=>m.profile.history.length===1)).profile;
 assert.deepEqual(pa.record.ranked,[1,0,0]);assert.ok(pa.rating>1000);
 a.send('replay',{match:result.id});const saved=await a.receive('replay');assert.deepEqual(replay(saved).score,result.score);
 const third=await client();third.send('login',{handle:'baller_0',password:'long-test-passphrase'});
 assert.equal((await third.receive('profile',m=>m.profile.handle==='baller_0')).profile.id,a.profile.id);
 const db=new DatabaseSync(path.join(dir,'league.sqlite'));assert.equal(db.prepare('SELECT COUNT(*) n FROM results').get().n,1);db.close();
});
test('cup participants reach the final through recorded match results',async t=>{
  const {client}=await fixture(t);
  const [a,b,c,d]=await Promise.all([client(),client(),client(),client()]);
  a.send('cupCreate',{size:4});
  const code=(await a.receive('profile',m=>m.profile.cups.length===1)).profile.cups[0].code;
  for(const p of [b,c,d]){
    p.send('cupJoin',{code});await p.receive('profile',m=>m.profile.cups.some(v=>v.code===code));
  }
  const finished=new Set();
  async function fixtureWin(winner,loser){
    winner.send('cupPlay',{code});
    const room=(await winner.receive('room',m=>m.room?.mode==='tournament'&&!finished.has(m.room.id))).room;
    await loser.receive('room',m=>m.room?.id===room.id);finished.add(room.id);
    winner.send('ready');loser.send('ready');await loser.receive('frame',m=>m.match===room.id);
    loser.send('leave');const result=await winner.receive('final');
    assert.equal(result.result.winner,winner.profile.id);
  }
  await fixtureWin(a,b);await fixtureWin(c,d);await sleep(1100);await fixtureWin(a,c);
  const final=await a.receive('profile',m=>m.profile.cups[0]?.champion===a.profile.id);
  assert.equal(final.profile.cups[0].fixtures.length,3);
});
test('only completed CPU runs enter the arcade board using the authoritative score',async t=>{
  const {client,dir,start,stop}=await fixture(t);
  let a=await client();a.send('arcade');await a.receive('frame');
  a.send('leave');await a.receive('final');
  assert.deepEqual((await a.receive('profile',m=>m.profile.history.length===1)).profile.highScores,[]);
  a.send('arcade');await a.receive('frame');await stop();
  const db=new DatabaseSync(path.join(dir,'league.sqlite'));
  const room=JSON.parse(db.prepare('SELECT data FROM rooms').get().data);
  Object.assign(room.game,{opening:false,time:0.04,score:[31,27],holder:0});
  db.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(room),room.code);db.close();
  await start();a=await client(a.session);a.send('refresh');
  a.send('refresh');const board=(await a.receive('profile',m=>m.profile.highScores.length===1)).profile.highScores;
  assert.equal(board[0].points,31);assert.equal(board[0].margin,4);
});
