'use strict';
const http=require('node:http');
const path=require('node:path');
const fs=require('node:fs');
const {randomBytes,randomUUID,createHash,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const {execFile}=require('node:child_process');
const {DatabaseSync}=require('node:sqlite');
const {WebSocketServer,WebSocket}=require('ws');
const {CPU,cpuInput,cupStore}=require('./arcade.cjs');
const {demoCard,normalizeLineup,publicCard}=require('./lineup.cjs');
const {Match,actions}=require('./match.cjs');
const derive=promisify(scrypt),run=promisify(execFile);
const root=path.resolve(__dirname,'..'),port=Number(process.env.PORT||8518);
const season=Number(process.env.CBL_SEASON||1);
if(!Number.isSafeInteger(season)||season<1)throw Error('CBL_SEASON must be a positive integer');
const store=process.env.CBL_DATA||path.join(root,'.cbl');
fs.mkdirSync(store,{recursive:true,mode:0o700});
const db=new DatabaseSync(path.join(store,'league.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,handle TEXT UNIQUE,secret TEXT,lineup TEXT,rating INTEGER DEFAULT 1000);
 CREATE TABLE IF NOT EXISTS ratings(season INTEGER,user TEXT,rating INTEGER,PRIMARY KEY(season,user));
 CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY,user TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY,a TEXT,b TEXT,data TEXT NOT NULL,settled INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS result_a ON results(a); CREATE INDEX IF NOT EXISTS result_b ON results(b);
 CREATE TABLE IF NOT EXISTS preferences(user TEXT PRIMARY KEY,invites INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS inputs(match TEXT,step INTEGER,side INTEGER,x REAL,y REAL,action TEXT);
 CREATE INDEX IF NOT EXISTS input_match ON inputs(match,step);
 CREATE TABLE IF NOT EXISTS reports(match TEXT,user TEXT,reason TEXT,PRIMARY KEY(match,user));`);
const sql=q=>db.prepare(q),hash=v=>createHash('sha256').update(v).digest('hex');
const rating=(id,s=season)=>sql('SELECT rating FROM ratings WHERE season=? AND user=?').get(s,id)?.rating??1000;
const user=id=>{const u=sql('SELECT id,name,handle,lineup FROM users WHERE id=?').get(id);return {...u,rating:rating(id)};};
const peers=new Map(), rooms=new Map(), queue=new Map(), rematches=new Map();
for(const {data} of sql('SELECT data FROM rooms').all()){
  const r=JSON.parse(data);
  if(r.game)r.game=Object.assign(Object.create(Match.prototype),r.game);
  if(r.game){
    sql('DELETE FROM inputs WHERE match=? AND step>=?').run(r.id,r.game.tickNumber??0);
    r.game.axis=[[0,0],[0,0]];
    for(let side=0;side<2;side++)logInput(r,side,0,0,null);
  }
  rooms.set(r.code,r);
}
const active=id=>[...rooms.values()].find(r=>r.seats.includes(id));
const send=(ws,data)=>{if(ws?.readyState===WebSocket.OPEN&&ws.bufferedAmount<256000)ws.send(JSON.stringify(data));};
const tell=(id,data)=>send(peers.get(id),data);
function logInput(r,side,x,y,action){
  sql('INSERT INTO inputs VALUES(?,?,?,?,?,?)').run(r.id,r.game.tickNumber,side,x,y,action);
}
function save(r){sql('INSERT OR REPLACE INTO rooms VALUES(?,?)').run(r.code,JSON.stringify(r));}
function lobby(r){
  return {code:r.code,id:r.id,mode:r.mode,ready:r.ready,
    seats:r.seats.map((id,i)=>{const u=user(id);
      return {id,name:u.name,lineup:JSON.parse(u.lineup),
        players:(r.seatCards&&r.seatCards[i]?r.seatCards[i].map(publicCard):null)};}),
    started:!!r.game};
}
/** Legacy lineup (two roster ids on the CBL profile) → demo cards. */
function userLineupCards(id){
  const u=user(id);
  let ids=[1,2];
  try{const parsed=JSON.parse(u.lineup);if(Array.isArray(parsed)&&parsed.length===2)ids=parsed;}catch{}
  return [demoCard(ids[0],0),demoCard(ids[1],1)];
}
function publish(r){const room=lobby(r);r.seats.forEach(id=>tell(id,{type:'room',room}));}
const cups=cupStore(db);
sql('INSERT OR IGNORE INTO users(id,name,lineup) VALUES(?,?,?)').run(CPU,'CBL All-Stars','[29,81]');
function cupView(c){
  const names=Object.fromEntries(c.seats.map(id=>[id,user(id).name]));
  return {...c,...cups.bracket(c),names};
}
function notifyCup(code){const c=cups.read(code);if(c)c.seats.forEach(id=>publicProfile(id));}
function highScores(){
  return sql(`SELECT json_extract(data,'$.names[0]') name, json_extract(data,'$.score[0]') points,
    json_extract(data,'$.score[0]')-json_extract(data,'$.score[1]') margin FROM results
    WHERE json_extract(data,'$.mode')='arcade' AND json_extract(data,'$.reason') IN ('final','manual')
      AND coalesce(json_extract(data,'$.demo'),0)=0
    ORDER BY points DESC,margin DESC,rowid LIMIT 25`).all();
}
function standings(){return sql('SELECT u.name,r.rating FROM ratings r JOIN users u ON u.id=r.user WHERE r.season=? ORDER BY r.rating DESC,u.name LIMIT 30').all(season);}
function profile(id){
  const u=user(id),record={friendly:[0,0,0],ranked:[0,0,0]},seasonRecord={friendly:[0,0,0],ranked:[0,0,0]};
  const history=sql('SELECT data,settled FROM results WHERE a=? OR b=? ORDER BY rowid DESC LIMIT 20').all(id,id).map(row=>({...JSON.parse(row.data),settled:!!row.settled}));
  for(const row of sql('SELECT json_extract(data,\'$.season\') season,json_extract(data,\'$.mode\') mode, json_extract(data,\'$.winner\') winner, count(*) n FROM results WHERE a=? OR b=? GROUP BY season,mode,winner').all(id,id)){
    if(!record[row.mode])continue;
    const col=row.winner===null?2:row.winner===id?0:1;record[row.mode][col]+=row.n;
    if(row.season===season)seasonRecord[row.mode][col]+=row.n;
  }
  return {...u,cups:cups.list(id).map(cupView),highScores:highScores(),season,seasonRecord,invites:sql('SELECT invites FROM preferences WHERE user=?').get(id)?.invites!==0,lineup:JSON.parse(u.lineup),history,record,standings:standings()};
}
const publicProfile=id=>tell(id,{type:'profile',profile:profile(id)});
function finish(r,winner,reason){
  const g=r.game;
  const result={id:r.id,season:r.season??1,version:g.version??1,mode:r.mode,cup:r.cup??null,fixture:r.fixture??null,attempt:r.attempt??null,challenge:r.challenge??null,seatPrincipals:r.seatPrincipals??null,seed:g.seed,ticks:g.tickNumber,inputDigest:hash(JSON.stringify(sql('SELECT step,side,x,y,action FROM inputs WHERE match=? ORDER BY rowid').all(r.id))),players:r.seats,names:r.names,lineups:r.lineups,score:g.score,stats:g.stats,cards:r.cards??null,demo:r.demo===true,winner,reason,at:Date.now()};
  db.exec('BEGIN IMMEDIATE');
  try{
    const added=sql('INSERT OR IGNORE INTO results(id,a,b,data) VALUES(?,?,?,?)').run(r.id,...r.seats,JSON.stringify(result)).changes;
    if(added&&r.mode==='ranked'){
      const [a,b]=r.seats.map(id=>({id,rating:rating(id,result.season)})),expected=1/(1+10**((b.rating-a.rating)/400));
      const d=Math.round(24*((winner===null?.5:winner===a.id?1:0)-expected));
      const write=sql('INSERT OR REPLACE INTO ratings VALUES(?,?,?)');
      write.run(result.season,a.id,a.rating+d);write.run(result.season,b.id,b.rating-d);
    }
    sql('DELETE FROM rooms WHERE code=?').run(r.code);db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  rooms.delete(r.code);
  r.seats.filter(id=>id!==CPU).forEach(id=>{tell(id,{type:'final',result});publicProfile(id);});
  if(r.cup)notifyCup(r.cup);
}
function removeRoom(r){
  rooms.delete(r.code);sql('DELETE FROM rooms WHERE code=?').run(r.code);
  r.seats.forEach(id=>tell(id,{type:'room',room:null}));
}
function roomFor(id,mode='friendly',other,extra){
  const code=randomBytes(4).toString('hex').toUpperCase();
  // `extra` lets the caller attach the lineups before the first publish, so
  // the cabinet never briefly sees a room without its player cards.
  const r={code,id:randomUUID(),season,mode,seats:other?[id,other]:[id],ready:[],created:Date.now(),...(extra||{})};
  rooms.set(code,r);save(r);publish(r);return r;
}
function fail(message){throw new Error(message);}
function requireFree(id){if(active(id)||queue.has(id))fail('Leave your current room or queue first.');}
function session(ws,id){
  const token=randomBytes(32).toString('hex');
  sql('INSERT INTO sessions VALUES(?,?)').run(hash(token),id);
  send(ws,{type:'session',token});attach(ws,id);
}
function attach(ws,id){
  const old=peers.get(id);if(old&&old!==ws)old.close(4001,'Opened on another screen');
  if(ws.uid&&peers.get(ws.uid)===ws)peers.delete(ws.uid);
  ws.uid=id;peers.set(id,ws);publicProfile(id);
  const r=active(id);send(ws,{type:'room',room:r?lobby(r):null});
}
async function message(ws,m){
  if(!m||typeof m!=='object')return;
  if(!ws.uid){
    if(m.op!=='hello')return;
    const existing=typeof m.token==='string'&&sql('SELECT user FROM sessions WHERE digest=?').get(hash(m.token));
    if(existing){attach(ws,existing.user);return;}
    if(m.token){send(ws,{type:'expired'});return;}
    const id=randomUUID();sql('INSERT INTO users(id,name,lineup) VALUES(?,?,?)').run(id,'Baller '+id.slice(0,4),'[1,2]');session(ws,id);return;
  }
  const id=ws.uid,r=active(id);
  if(m.op==='input'){
    if(!r?.game||m.match!==r.id||!Number.isSafeInteger(m.seq)||m.seq<=ws.seq)return;
    ws.seq=m.seq;const side=r.seats.indexOf(id);
    const axis=[m.x,m.y].map(v=>Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0);
    const action=actions.has(m.action)?m.action:null;
    if(action||axis.some((v,i)=>v!==r.game.axis[side][i]))logInput(r,side,...axis,action);
    r.game.axis[side]=axis;
    if(action)r.game.command(side,action);
    return;
  }
  if(m.op==='invites'){
    sql('INSERT OR REPLACE INTO preferences VALUES(?,?)').run(id,m.enabled===true?1:0);publicProfile(id);return;
  }
  if(m.op==='logout'){
    requireFree(id);sql('DELETE FROM sessions WHERE digest=? AND user=?').run(hash(String(m.token)),id);
    send(ws,{type:'signedout'});return;
  }
  if(m.op==='replay'){
    const row=sql('SELECT data FROM results WHERE id=? AND (a=? OR b=?)').get(String(m.match),id,id);
    if(!row)fail('Replay unavailable.');
    const result=JSON.parse(row.data);
    const inputs=sql('SELECT step,side,x,y,action FROM inputs WHERE match=? ORDER BY rowid').all(m.match);
    send(ws,{type:'replay',result,inputs});return;
  }
  if(m.op==='refresh'){if(takeLimit('refresh:'+id,15,60000))publicProfile(id);return;}
  if(m.op==='account'||m.op==='login'){
    if(r||queue.has(id))fail('Leave the room before changing your account.');
    const handle=String(m.handle||'').toLowerCase();
    if(!/^[a-z0-9_]{3,24}$/.test(handle)||typeof m.password!=='string'||m.password.length<10||m.password.length>128)fail('Use a 3–24 character handle and a password of 10–128 characters.');
    if(!takeLimit('auth:'+ws.address,20,60000))fail('Too many sign-in attempts. Try again in a minute.');
    const existing=sql('SELECT * FROM users WHERE handle=?').get(handle);
    if(m.op==='account'){
      if(existing||user(id).handle)fail('This handle or account is already registered.');
      const salt=randomBytes(16).toString('hex'),key=await derive(m.password,salt,32);
      sql('UPDATE users SET handle=?,secret=? WHERE id=?').run(handle,salt+':'+key.toString('hex'),id);publicProfile(id);
    }else{
      const [salt,secret]=(existing?.secret||'missing:').split(':');
      const k=await derive(m.password,salt,32);
      if(!existing||!timingSafeEqual(k,Buffer.from(secret,'hex')))fail('Handle or password did not match.');
      session(ws,existing.id);
    }return;
  }
  if(m.op==='profile'){
    if(r?.game)fail('Finish the match before changing your lineup.');
    const name=String(m.name||'').trim(),line=m.lineup;
    if(!name||name.length>24||!Array.isArray(line)||line.length!==2||line[0]===line[1]||line.some(v=>!Number.isInteger(v)||v<1||v>10000))fail('Choose a name and two different roster IDs from 1 to 10,000.');
    sql('UPDATE users SET name=?,lineup=? WHERE id=?').run(name,JSON.stringify(line),id);publicProfile(id);
    if(r){r.ready=[];save(r);publish(r);}return;
  }
  if(m.op==='arcade'){
    requireFree(id);
    // Paid inserts arrive with the platform's attempt id. One attempt = one run:
    // a retry after the result exists is refused instead of replaying the insert.
    const attempt=typeof m.attempt==='string'&&/^[A-Za-z0-9:_-]{8,80}$/.test(m.attempt)?m.attempt:null;
    if(attempt&&sql("SELECT id FROM results WHERE json_extract(data,'$.attempt')=?").get(attempt))fail('This insert has already been played.');
    // The platform sends the two XFT players it validated; CPU practice uses
    // the All-Stars. A malformed lineup is refused rather than silently replaced.
    const human=m.lineup==null?null:normalizeLineup(m.lineup);
    if(m.lineup!=null&&!human)fail('Choose two valid players before inserting.');
    const seatCards=[human||userLineupCards(id),userLineupCards(CPU)];
    const cards=seatCards.flat();
    const run=roomFor(id,'arcade',CPU,{
      attempt,
      demo:m.demo===true&&!attempt,
      seatCards,
      cards,
      lineups:seatCards.map(cs=>cs.map(c=>c.id)),
      names:[user(id).name,user(CPU).name],
    });
    run.game=new Match(cards);run.absent=[0,0];save(run);publish(run);return;
  }
  if(m.op==='arcadeSubmit'){
    // Deliberate end-of-run: record the points so far and close the match with a
    // 'manual' reason (distinct from a forfeit/disconnect, which never ranks).
    if(r?.mode!=='arcade'||!r.game)fail('No arcade run in progress.');
    finish(r,null,'manual');return;
  }
  if(m.op==='challengeRoom'){
    // Heads Up launched from a platform challenge. The room code is derived from
    // the challenge id so both principals land in the same court without sharing
    // a code, and each seat is pinned by the platform's seat order.
    const raw=String(m.challenge||'');
    if(!/^[A-Za-z0-9:_-]{4,80}$/.test(raw))fail('Challenge unavailable.');
    const seat=m.seat===1?1:0;
    const principal=String(m.principal||'').slice(0,80);
    if(!takeLimit('challenge:'+id,20,60000))fail('Please wait a minute.');
    if(r){
      if(r.challenge===raw){send(ws,{type:'room',room:lobby(r)});return;}
      fail('Leave your current room first.');
    }
    if(queue.has(id))fail('Leave the queue first.');
    const code=challengeCode(raw);
    let room=rooms.get(code);
    if(!room){
      room={code,id:randomUUID(),season,mode:'challenge',challenge:raw,seats:[],seatIds:[null,null],seatPrincipals:[null,null],ready:[],created:Date.now()};
      rooms.set(code,room);
    }
    if(room.game)fail('That match has already started.');
    if(room.seatIds[seat]&&room.seatIds[seat]!==id)fail('That seat is already taken.');
    if(room.seatIds[1-seat]===id)fail('You already hold the other seat.');
    room.seatIds[seat]=id;
    if(principal)room.seatPrincipals[seat]=principal;
    // Each seat sends its own two XFT players; both are needed before ready.
    if(m.lineup!=null){
      const cards=normalizeLineup(m.lineup);
      if(!cards)fail('Choose two valid players for this match.');
      room.seatCards=room.seatCards||[null,null];
      room.seatCards[seat]=cards;
    }
    room.seats=[0,1].map(i=>room.seatIds[i]).filter(Boolean);
    save(room);publish(room);send(ws,{type:'room',room:lobby(room)});return;
  }
  if(['cupCreate','cupJoin','cupLeave','cupPlay'].includes(m.op)){
    requireFree(id);
    if(!takeLimit('cup:'+id,12,60000))fail('Please wait a minute.');
    const code=String(m.code||'').trim().toUpperCase();
    if(m.op==='cupCreate'){cups.create(id,m.size);publicProfile(id);return;}
    if(m.op==='cupJoin'||m.op==='cupLeave'){cups.enroll(code,id,m.op==='cupLeave');notifyCup(code);publicProfile(id);return;}
    const c=cups.read(code);if(!c)fail('Tournament unavailable.');
    const fixture=cups.bracket(c).fixtures.find(f=>!f.win&&f.pair.includes(id)&&f.pair.every(Boolean));
    if(!fixture)fail('Your next matchup is not ready.');
    const opponent=fixture.pair.find(v=>v!==id);requireFree(opponent);
    if(!peers.has(opponent))fail('Your opponent needs to be online.');
    const room=roomFor(fixture.pair[0],'tournament',fixture.pair[1]);room.cup=code;room.fixture=fixture.key;save(room);return;
  }
  if(m.op==='create'){if(!takeLimit('invite:'+id,12,60000))fail('Room creation limit reached. Try again in a minute.');requireFree(id);roomFor(id);return;}
  if(m.op==='join'){
    requireFree(id);const dest=rooms.get(String(m.code).trim().toUpperCase());
    if(!dest||dest.game||dest.seats.length!==1||dest.mode!=='friendly')fail('Room is full or unavailable.');
    dest.seats.push(id);save(dest);publish(dest);return;
  }
  if(m.op==='queue'){
    requireFree(id);
    if(!user(id).handle)fail('Register a profile before joining ranked.');
    queue.set(id,Date.now());send(ws,{type:'queued',since:Date.now()});return;
  }
  if(m.op==='leave'){
    queue.delete(id);send(ws,{type:'queued',since:null});
    if(r?.game){finish(r,r.seats.find(v=>v!==id),'forfeit');}
    else if(r)removeRoom(r);
    return;
  }
  if(m.op==='ready'&&r&&!r.game){
    if(r.seats.length!==2)fail('Wait for the other team.');
    r.ready=r.ready.includes(id)?r.ready.filter(v=>v!==id):[...r.ready,id];
    if(r.ready.length===2){
      const users=r.seats.map(user);r.names=users.map(u=>u.name);
      r.seatCards=[0,1].map(seat=>(r.seatCards&&r.seatCards[seat])||userLineupCards(r.seats[seat]));
      r.lineups=r.seatCards.map(cards=>cards.map(c=>c.id));
      r.cards=r.seatCards.flat();
      r.game=new Match(r.cards);r.absent=[0,0];
    }
    save(r);publish(r);return;
  }
  if(m.op==='rematch'){
    requireFree(id);
    const row=sql('SELECT data FROM results WHERE id=? AND (a=? OR b=?)').get(String(m.match),id,id);
    if(!row)fail('Match unavailable.');
    const prev=JSON.parse(row.data);if(!['friendly','ranked'].includes(prev.mode))fail('Start the next game from the lobby.');
    const other=prev.players.find(v=>v!==id);
    if(sql('SELECT invites FROM preferences WHERE user=?').get(other)?.invites===0)fail('Opponent has paused rematch invites.');
    if(active(other)||queue.has(other)||!peers.has(other))fail('Opponent unavailable.');
    const prior=rematches.get(m.match);
    if(prior?.id===other&&prior.expires>Date.now()){
      rematches.delete(m.match);roomFor(other,prev.mode,id);
    }else{
      rematches.set(m.match,{id,expires:Date.now()+60000});
      send(ws,{type:'notice',text:'Rematch requested for 60 seconds.'});
      tell(other,{type:'notice',text:'Your opponent requested a rematch. Tap Request rematch to accept.'});
    }
    return;
  }
  if(m.op==='report'){
    if(!sql('SELECT id FROM results WHERE id=? AND (a=? OR b=?)').get(String(m.match),id,id))fail('Select one of your completed matches.');
    const reason=String(m.reason||'').trim().slice(0,280);if(!reason)fail('Enter a report reason.');
    sql('INSERT OR REPLACE INTO reports VALUES(?,?,?)').run(m.match,id,reason);send(ws,{type:'notice',text:'Match report saved.'});
  }
}
/** Deterministic room code for a platform challenge (8 hex, uppercase). */
function challengeCode(challenge){
  return createHash('sha256').update('cbl-challenge:'+challenge).digest('hex').slice(0,8).toUpperCase();
}

const dist=path.resolve(root,'../../public/cbl');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const DEV_ORIGIN='http://uxrrr-q7777-77774-qaaaq-cai.localhost:8497';
function corsOrigin(req){
  const raw=req.headers.origin;
  if(!raw)return '';
  try{
    const url=new URL(raw);
    if(url.host===req.headers.host||origins.has(url.origin)||url.origin===DEV_ORIGIN)return url.origin;
  }catch{}
  return null;
}
function json(res,status,body,origin){
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  if(origin)headers['Access-Control-Allow-Origin']=origin;
  res.writeHead(status,headers).end(JSON.stringify(body));
}
/**
 * Authoritative result read for platform launches.
 * The Gamerholic arcade never trusts a browser-posted score: it asks this
 * service for the result recorded for the insert's attempt id (or match id),
 * and only an Arcade Run result can be returned.
 */
function serveResult(url,req,res,origin){
  if(!takeLimit('result:'+req.socket.remoteAddress,120,60000))return json(res,429,{ok:false,err:'Slow down.'},origin);
  const match=url.searchParams.get('match');
  const attempt=url.searchParams.get('attempt');
  const challenge=url.searchParams.get('challenge');
  if(!match&&!attempt&&!challenge)return json(res,400,{ok:false,err:'match, attempt or challenge required'},origin);
  let row;
  if(match)row=sql('SELECT data FROM results WHERE id=?').get(match);
  else if(attempt&&/^[A-Za-z0-9:_-]{8,80}$/.test(attempt))row=sql("SELECT data FROM results WHERE json_extract(data,'$.attempt')=? ORDER BY rowid DESC LIMIT 1").get(attempt);
  else if(challenge&&/^[A-Za-z0-9:_-]{4,80}$/.test(challenge))row=sql("SELECT data FROM results WHERE json_extract(data,'$.challenge')=? ORDER BY rowid DESC LIMIT 1").get(challenge);
  if(!row)return json(res,404,{ok:false,err:'No result for that match.'},origin);
  const result=JSON.parse(row.data);
  if(result.mode!=='arcade'&&result.mode!=='challenge')return json(res,404,{ok:false,err:'Not a completed match result.'},origin);
  json(res,200,{ok:true,result},origin);
}
const server=http.createServer((req,res)=>{
  if(req.url==='/health'){
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({ok:true,rooms:rooms.size,queued:queue.size,pending:sql('SELECT COUNT(*) n FROM results WHERE settled=0').get().n}));return;
  }
  let url;
  try{url=new URL(req.url||'/','http://court');}catch{res.writeHead(400).end();return;}
  if(url.pathname==='/result'){
    const origin=corsOrigin(req);
    if(origin===null){res.writeHead(403,{'Content-Type':'application/json'}).end(JSON.stringify({ok:false,err:'Origin not allowed'}));return;}
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{'Allow':'GET'}).end();return;}
    if(req.method==='HEAD'){res.writeHead(204,{'Cache-Control':'no-store'}).end();return;}
    serveResult(url,req,res,origin);return;
  }
  const file=(req.url||'/').split('?')[0];
  if(!/^\/(?:[a-zA-Z0-9.-]+)?$/.test(file)||file.startsWith('/.')){res.writeHead(404).end();return;}
  const name=path.join(dist,file==='/'?'index.html':file.slice(1));
  if(!mime[path.extname(name)]||!fs.existsSync(name)){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':mime[path.extname(name)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});fs.createReadStream(name).pipe(res);
});
const wss=new WebSocketServer({noServer:true,maxPayload:4096});
const buckets=new Map();
function takeLimit(key,max,windowMs){
  const now=Date.now();let entry=buckets.get(key);
  if(!entry||entry.until<=now){entry={n:0,until:now+windowMs};buckets.set(key,entry);}
  return ++entry.n<=max;
}
setInterval(()=>{for(const [k,v] of buckets)if(v.until<Date.now())buckets.delete(k);},60000);
const origins=new Set((process.env.CBL_ORIGINS||'').split(',').filter(Boolean));
server.on('upgrade',(req,socket,head)=>{
  let origin;try{origin=new URL(req.headers.origin);}catch{socket.destroy();return;}
  if(req.url!=='/court'||!(origin.host===req.headers.host||origins.has(origin.origin)||origin.origin==='http://uxrrr-q7777-77774-qaaaq-cai.localhost:8497')){socket.destroy();return;}
  if(!takeLimit('connect:'+req.socket.remoteAddress,100,60000)){socket.destroy();return;}
  wss.handleUpgrade(req,socket,head,ws=>{ws.address=req.socket.remoteAddress;wss.emit('connection',ws);});
});
wss.on('connection',ws=>{
  let start=Date.now(),count=0,busy=false,commands=0;
  ws.seq=-1;ws.alive=true;ws.on('pong',()=>ws.alive=true);ws.on('error',()=>{});
  ws.on('message',async raw=>{
    if(Date.now()-start>=1000){start=Date.now();count=0;commands=0;}
    if(++count>95){ws.close(1008);return;}
    if(busy)return;
    try{
      const m=JSON.parse(raw);if(m?.op!=='input'&&++commands>10)return;
      busy=true;await message(ws,m);
    }catch(e){send(ws,{type:'error',text:e.message.includes('SQLITE')?'Please retry.':e.message});}
    finally{busy=false;}
  });
  ws.on('close',()=>{
    if(peers.get(ws.uid)!==ws)return;
    peers.delete(ws.uid);queue.delete(ws.uid);
    const r=active(ws.uid);if(r?.game){const side=r.seats.indexOf(ws.uid);logInput(r,side,0,0,null);r.game.axis[side]=[0,0];}
  });
});
setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}},10000);
let last=performance.now(),remainder=0,frame=0;
setInterval(()=>{
  const now=performance.now();remainder+=Math.min((now-last)/1000,.5);last=now;
  while(remainder>=1/30){
    remainder-=1/30;frame++;
    for(const r of rooms.values()){
      if(!r.game){if(Date.now()-r.created>15*60000)removeRoom(r);continue;}
      const g=r.game;
      for(let i=0;i<2;i++)r.absent[i]=(r.seats[i]===CPU||peers.has(r.seats[i]))?0:r.absent[i]+1/30;
      if(Math.max(...r.absent)>=45){
        if(r.absent.every(v=>v>0)){removeRoom(r);continue;}
        finish(r,r.seats[r.absent[0]>=45?1:0],'disconnect');continue;
      }
      if(r.mode==='arcade'){
        const {x,y,action}=cpuInput(g);
        if(action||x!==g.axis[1][0]||y!==g.axis[1][1])logInput(r,1,x,y,action);
        g.axis[1]=[x,y];if(action)g.command(1,action);
      }
      g.tick(1/30);
      if(g.done){finish(r,g.score[0]===g.score[1]?null:r.seats[g.score[0]>g.score[1]?0:1],'final');continue;}
      if(frame%2===0)r.seats.forEach((id,i)=>tell(id,{type:'frame',match:r.id,side:i,s:g.snapshot(),away:r.absent[1-i]>0}));
      if(frame%30===0)save(r);
    }
  }
},16);
setInterval(()=>{
  for(const [id,v] of rematches)if(v.expires<Date.now())rematches.delete(id);
  for(const [id,since] of queue){
    if(!queue.has(id))continue;
    const rating=user(id).rating,range=100+Math.floor((Date.now()-since)/1000)*10;
    const other=[...queue.keys()].find(v=>v!==id&&Math.abs(rating-user(v).rating)<=range);
    if(other){queue.delete(id);queue.delete(other);roomFor(id,'ranked',other);}
  }
},1000);
let settling=false;
async function settle(){
  if(settling||process.env.CBL_LEDGER==='off')return;
  const row=sql('SELECT id,data FROM results WHERE settled=0 ORDER BY rowid LIMIT 1').get();if(!row)return;
  settling=true;
  try{
    const {stdout}=await run(process.env.DFX_BIN||'dfx',['canister','call','--network',process.env.CBL_NETWORK||'local','ledger','settle','('+JSON.stringify(row.id)+','+JSON.stringify(row.data)+')'],{cwd:root,timeout:20000,env:{...process.env,NO_COLOR:'1',TERM:'xterm-256color'}});
    if(stdout.trim()==='(true)')sql('UPDATE results SET settled=1 WHERE id=?').run(row.id);
  }catch(e){console.error('Ledger settlement pending for',row.id,e.code||'call failed');}
  finally{settling=false;}
}
setInterval(settle,3000);
server.listen(port,process.env.CBL_BIND||'127.0.0.1',()=>console.log('CBL court service listening on port',port));
