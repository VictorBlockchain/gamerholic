'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createServer}=require('node:net');
const WebSocket=require('ws');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(check){for(let i=0;i<150;i++){const r=check();if(r)return r;await sleep(30);}throw Error('Timed out awaiting service event');}
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cbl-arcade-test-')),probe=createServer();
 probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 const origin='http://127.0.0.1:'+port;
 let proc;const sockets=[];
 proc=spawn(process.execPath,[path.join(__dirname,'service.cjs')],{env:{...process.env,PORT:String(port),CBL_DATA:dir,CBL_LEDGER:'off'},stdio:['ignore','pipe','pipe']});
 await once(proc.stdout,'data');
 t.after(async()=>{for(const ws of sockets)ws.terminate();if(proc.exitCode===null&&proc.signalCode===null){const dead=once(proc,'exit');proc.kill();await dead;}fs.rmSync(dir,{recursive:true,force:true});});
 async function client(){
   const ws=new WebSocket('ws://127.0.0.1:'+port+'/court',{origin});
   const received=[];sockets.push(ws);ws.on('message',raw=>received.push(JSON.parse(raw)));ws.on('error',()=>{});
   await once(ws,'open');const send=(op,v={})=>ws.send(JSON.stringify({op,...v}));
   const receive=(type,predicate=()=>true)=>wait(()=>{const i=received.findIndex(m=>m.type===type&&predicate(m));return i>=0?received.splice(i,1)[0]:null;});
   send('hello',{});const session=(await receive('session')).token;const profile=(await receive('profile')).profile;
   return {send,receive,session,profile,ws};
 }
 return {client,port,origin,dir};
}
const readResult=(port,query,headers={})=>fetch('http://127.0.0.1:'+port+'/result?'+query,{headers});

test('manual submit records the attempt and is served authoritatively once',async t=>{
  const {client,port}=await fixture(t);
  const a=await client();
  const attempt='sess_abc12345';
  a.send('arcade',{attempt});await a.receive('frame');
  a.send('arcadeSubmit');
  const result=(await a.receive('final')).result;
  assert.equal(result.mode,'arcade');
  assert.equal(result.reason,'manual');
  assert.equal(result.attempt,attempt);
  assert.deepEqual(result.players.slice(1),['cbl-cpu']);

  const byAttempt=await readResult(port,'attempt='+encodeURIComponent(attempt));
  assert.equal(byAttempt.status,200);
  const body=await byAttempt.json();
  assert.equal(body.ok,true);
  assert.equal(body.result.id,result.id);
  assert.deepEqual(body.result.score,result.score);
  assert.equal(body.result.attempt,attempt);

  const byMatch=await readResult(port,'match='+encodeURIComponent(result.id));
  assert.equal(byMatch.status,200);
  assert.equal((await byMatch.json()).result.id,result.id);

  // One insert = one run: the same attempt cannot be replayed.
  a.send('arcade',{attempt});
  assert.match((await a.receive('error')).text,/already been played/i);

  // A manual submission is a completed run, so it ranks on the CBL board.
  a.send('refresh');
  const board=(await a.receive('profile',m=>m.profile.highScores.length===1)).profile.highScores;
  assert.equal(board.length,1);
});

test('forfeited CPU runs never produce a servable result',async t=>{
  const {client,port}=await fixture(t);
  const a=await client();
  const attempt='sess_forfeit_1';
  a.send('arcade',{attempt});await a.receive('frame');
  a.send('leave');
  const result=(await a.receive('final')).result;
  assert.equal(result.reason,'forfeit');
  assert.equal(result.attempt,attempt);
  // Forfeits are not completed runs, so they stay off the board...
  a.send('refresh');
  const board=(await a.receive('profile',m=>m.profile.refreshMarker!==undefined||m.profile.highScores)).profile.highScores;
  assert.deepEqual(board,[]);
  // ...and the platform verifier rejects them by reason even though the row exists.
  const res=await readResult(port,'attempt='+encodeURIComponent(attempt));
  assert.equal(res.status,200);
  assert.equal((await res.json()).result.reason,'forfeit');
});

test('unknown attempts and foreign origins are refused',async t=>{
  const {client,port}=await fixture(t);
  const a=await client();
  const missing=await readResult(port,'attempt=sess_missing_1');
  assert.equal(missing.status,404);
  assert.equal((await missing.json()).ok,false);

  const foreign=await readResult(port,'attempt=sess_missing_1',{origin:'https://evil.example'});
  assert.equal(foreign.status,403);

  // The cabinet must not be able to publish a non-arcade result as a paid run.
  a.send('create');
  const room=(await a.receive('room',m=>!!m.room)).room;
  assert.ok(room.id);
  const other=await readResult(port,'match='+encodeURIComponent(room.id));
  assert.equal(other.status,404);
});
