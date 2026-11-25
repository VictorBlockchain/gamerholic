'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createServer}=require('node:net');
const WebSocket=require('ws');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(check){for(let i=0;i<300;i++){const r=check();if(r)return r;await sleep(30);}throw Error('Timed out awaiting service event');}
async function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cbl-lineup-test-')),probe=createServer();
  probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
  const origin='http://127.0.0.1:'+port;
  const proc=spawn(process.execPath,[path.join(__dirname,'service.cjs')],{env:{...process.env,PORT:String(port),CBL_DATA:dir,CBL_LEDGER:'off'},stdio:['ignore','pipe','pipe']});
  await once(proc.stdout,'data');
  const sockets=[];
  t.after(async()=>{for(const ws of sockets)ws.terminate();if(proc.exitCode===null&&proc.signalCode===null){const dead=once(proc,'exit');proc.kill();await dead;}fs.rmSync(dir,{recursive:true,force:true});});
  async function client(){
    const ws=new WebSocket('ws://127.0.0.1:'+port+'/court',{origin});
    const received=[];sockets.push(ws);ws.on('message',raw=>received.push(JSON.parse(raw)));ws.on('error',()=>{});
    await once(ws,'open');const send=(op,v={})=>ws.send(JSON.stringify({op,...v}));
    const receive=(type,predicate=()=>true)=>wait(()=>{const i=received.findIndex(m=>m.type===type&&predicate(m));return i>=0?received.splice(i,1)[0]:null;});
    const drain=()=>received.splice(0,received.length);
    send('hello',{});const session=(await receive('session')).token;const profile=(await receive('profile')).profile;
    return {send,receive,drain,session,profile,ws};
  }
  return {client,port};
}
const card=(id,name,attrs)=>({id,name,image:'https://cdn.example/player-'+id+'.png',
  attrs:{jump:50,shoot:50,dunk:50,block:50,speed:50,attack:50,defense:50,...attrs}});

test('a paid arcade run carries the platform lineup into the match',async t=>{
  const {client}=await fixture(t);
  const a=await client();
  const lineup=[card(101,'Ada',{shoot:95,speed:88}),card(102,'Bo',{shoot:20,speed:30})];
  a.send('arcade',{attempt:'sess_lineup_1',lineup});
  const room=(await a.receive('room',m=>m.room?.mode==='arcade')).room;
  assert.equal(room.seats[0].players.length,2);
  assert.equal(room.seats[0].players[0].name,'Ada');
  assert.equal(room.seats[0].players[0].attrs.shoot,95);
  assert.equal(room.seats[0].players[0].image,'https://cdn.example/player-101.png');
  assert.equal(room.seats[1].players.length,2,'the CPU still brings two All-Stars');

  await a.receive('frame');
  a.send('arcadeSubmit');
  const result=(await a.receive('final')).result;
  assert.equal(result.mode,'arcade');
  assert.equal(result.cards.length,4);
  assert.deepEqual(result.cards.slice(0,2).map(c=>c.name),['Ada','Bo']);
  assert.equal(result.cards[0].attrs.shoot,95);
  assert.equal(result.cards[2].id!==result.cards[3].id,true);
});

test('demo runs never enter the CBL board',async t=>{
  const {client}=await fixture(t);
  const a=await client();
  a.send('arcade',{demo:true,lineup:[card(301,'Demo A'),card(302,'Demo B')]});
  const room=(await a.receive('room',m=>m.room?.mode==='arcade'&&m.room.seats[0].players)).room;
  assert.equal(room.seats[0].players[0].name,'Demo A');
  await a.receive('frame');
  a.send('arcadeSubmit');
  const result=(await a.receive('final')).result;
  assert.equal(result.demo,true);
  a.send('refresh');
  const board=(await a.receive('profile',m=>Array.isArray(m.profile.highScores))).profile.highScores;
  assert.deepEqual(board,[]);
});

test('a bad lineup is refused before a match exists',async t=>{
  const {client}=await fixture(t);
  const a=await client();
  a.send('arcade',{lineup:[card(1,'One')]});
  assert.match((await a.receive('error')).text,/two valid players/i);
  a.send('arcade',{lineup:[card(5,'Same'),card(5,'Same')]});
  assert.match((await a.receive('error')).text,/two valid players/i);
  // Nothing was created: the player can still start a normal run.
  a.send('arcade',{lineup:[card(6,'Six'),card(7,'Seven')]});
  assert.ok((await a.receive('room',m=>m.room?.mode==='arcade')).room);
});

test('heads-up seats each send their own two players',async t=>{
  const {client}=await fixture(t);
  const [a,b]=await Promise.all([client(),client()]);
  const chal='chal-lineup-1';
  a.send('challengeRoom',{challenge:chal,seat:0,principal:'pa',
    lineup:[card(201,'Home G',{speed:99}),card(202,'Home W',{dunk:99})]});
  await a.receive('room',m=>!!m.room);
  b.send('challengeRoom',{challenge:chal,seat:1,principal:'pb',
    lineup:[card(203,'Away G',{block:99}),card(204,'Away W',{shoot:99})]});
  const room=(await a.receive('room',m=>m.room?.seats.length===2)).room;
  assert.deepEqual(room.seats[0].players.map(p=>p.name),['Home G','Home W']);
  assert.deepEqual(room.seats[1].players.map(p=>p.name),['Away G','Away W']);
  a.send('ready');b.send('ready');
  await a.receive('frame');
  b.send('leave');
  const result=(await a.receive('final')).result;
  // Seat order, not join order: home lineup first, then away.
  assert.deepEqual(result.cards.map(c=>c.name),['Home G','Home W','Away G','Away W']);
  assert.deepEqual(result.seatPrincipals,['pa','pb']);
});
