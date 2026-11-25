'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createServer}=require('node:net');
const WebSocket=require('ws');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(check){for(let i=0;i<300;i++){const r=check();if(r)return r;await sleep(30);}throw Error('Timed out awaiting service event');}
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cbl-challenge-test-')),probe=createServer();
 probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 const origin='http://127.0.0.1:'+port;
 const proc=spawn(process.execPath,[path.join(__dirname,'service.cjs')],{env:{...process.env,PORT:String(port),CBL_DATA:dir,CBL_LEDGER:'off'},stdio:['ignore','pipe','pipe']});
 await once(proc.stdout,'data');
 t.after(async()=>{if(proc.exitCode===null&&proc.signalCode===null){const dead=once(proc,'exit');proc.kill();await dead;}fs.rmSync(dir,{recursive:true,force:true});});
 const sockets=[];
 t.after(()=>{for(const ws of sockets)ws.terminate();});
 async function client(){
   const ws=new WebSocket('ws://127.0.0.1:'+port+'/court',{origin});
   const received=[];sockets.push(ws);ws.on('message',raw=>received.push(JSON.parse(raw)));ws.on('error',()=>{});
   await once(ws,'open');const send=(op,v={})=>ws.send(JSON.stringify({op,...v}));
   const receive=async(type,predicate=()=>true)=>{
     try{
       return await wait(()=>{const i=received.findIndex(m=>m.type===type&&predicate(m));return i>=0?received.splice(i,1)[0]:null;});
     }catch(e){
       e.message+=' — queue: '+received.map(m=>m.type+':'+(m.match||m.text||m.room?.id||'')).join(' | ');
       throw e;
     }
   };
   const drain=()=>received.splice(0,received.length);
   send('hello',{});const session=(await receive('session')).token;const profile=(await receive('profile')).profile;
   return {send,receive,drain,session,profile,ws};
 }
 return {client,port};
}

test('a platform challenge maps seats, reconnects, and serves its result',async t=>{
  const {client,port}=await fixture(t);
  const [a,b,third]=await Promise.all([client(),client(),client()]);
  const challenge='chal-abc12345';

  // Away seat first: the platform's seat order must win over join order.
  a.send('challengeRoom',{challenge,seat:1,principal:'principal-away'});
  const first=(await a.receive('room',m=>!!m.room)).room;
  assert.equal(first.seats.length,1);
  assert.equal(first.mode,'challenge');

  third.send('challengeRoom',{challenge,seat:1,principal:'principal-third'});
  assert.match((await third.receive('error')).text,/seat is already taken/i);

  b.send('challengeRoom',{challenge,seat:0,principal:'principal-home'});
  const joined=(await b.receive('room',m=>m.room?.seats.length===2)).room;
  assert.equal(joined.code,first.code);
  assert.equal(joined.id,first.id);

  // Reconnect: the same seat returns the same room instead of a new one.
  a.send('challengeRoom',{challenge,seat:1,principal:'principal-away'});
  assert.equal((await a.receive('room',m=>!!m.room)).room.id,first.id);

  a.send('ready');b.send('ready');
  await a.receive('frame',m=>m.match===first.id);

  b.send('leave');
  const result=(await a.receive('final')).result;
  assert.equal(result.mode,'challenge');
  assert.equal(result.challenge,challenge);
  assert.equal(result.reason,'forfeit');
  assert.deepEqual(result.seatPrincipals,['principal-home','principal-away']);
  assert.deepEqual(result.players.slice(0,2),[b.profile.id,a.profile.id]);

  const res=await fetch('http://127.0.0.1:'+port+'/result?challenge='+encodeURIComponent(challenge));
  assert.equal(res.status,200);
  const body=await res.json();
  assert.equal(body.ok,true);
  assert.equal(body.result.id,result.id);
  assert.deepEqual(body.result.score,result.score);

  // A rematch is a new attempt; the endpoint returns the latest meeting.
  // Drop queued publishes from the first meeting so the waits below only
  // match the new room.
  a.drain();b.drain();
  a.send('challengeRoom',{challenge,seat:1,principal:'principal-away'});
  const rematchRoom=(await a.receive('room',m=>m.room?.id&&m.room.id!==first.id)).room;
  b.send('challengeRoom',{challenge,seat:0,principal:'principal-home'});
  await a.receive('room',m=>m.room?.id===rematchRoom.id&&m.room.seats.length===2);
  a.send('ready');b.send('ready');
  await a.receive('frame',m=>m.match===rematchRoom.id);
  a.send('leave');
  const rematch=(await b.receive('final')).result;
  assert.notEqual(rematch.id,result.id);
  const latest=await (await fetch('http://127.0.0.1:'+port+'/result?challenge='+encodeURIComponent(challenge))).json();
  assert.equal(latest.result.id,rematch.id);
});

test('challenge rooms stay separate from free rooms and arcade runs',async t=>{
  const {client,port}=await fixture(t);
  const a=await client(),b=await client();
  a.send('challengeRoom',{challenge:'chal-sep-1',seat:0,principal:'p1'});
  const room=(await a.receive('room',m=>!!m.room)).room;
  // A free room create while seated is refused.
  a.send('create');
  assert.match((await a.receive('error')).text,/current room|Leave/i);
  // Arcade runs never expose a challenge field.
  b.send('arcade');await b.receive('frame');
  b.send('arcadeSubmit');
  const arcade=(await b.receive('final')).result;
  assert.equal(arcade.challenge,null);
  // The challenge room has no result until it is played.
  const res=await fetch('http://127.0.0.1:'+port+'/result?challenge=chal-sep-1');
  assert.equal(res.status,404);
  assert.equal(room.mode,'challenge');
});
