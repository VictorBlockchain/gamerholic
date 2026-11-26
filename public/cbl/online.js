'use strict';
const online={profile:null,room:null,queue:null,tab:'play',result:null,serial:-1,page:1,filter:'',notice:'',seq:0};
// Hosted in the Gamerholic cabinet: paid Arcade Runs are gated by the platform
// (insert → attempt id), so the in-game button asks the parent instead of
// starting a free run behind its back.
const practiceOnly=true;
const hosted=!practiceOnly&&parent!==window&&new URLSearchParams(location.search).get('host')==='arcade';
let socket,retry,closedByReplacement=false,starterSlot=0;
const panel=$('hubpanel');
function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function loadPref(key){try{return localStorage.getItem('cbl.'+key);}catch{return null;}}
function pref(key,value){try{localStorage.setItem('cbl.'+key,value);}catch{}}
for(const key of ['gentle','lefty'])document.body.classList.toggle(key,loadPref(key)==='1');
function feedback(text){online.notice=text;$('feed').textContent=text;}
function transmit(op,fields={}){
  if(socket?.readyState!==WebSocket.OPEN){feedback('Court service offline. CPU practice is available.');return false;}
  socket.send(JSON.stringify({op,...fields}));return true;
}
function connect(){
  const local=location.hostname.endsWith('.localhost')||location.hostname==='localhost'||location.hostname==='127.0.0.1';
  let configured=null;
  try{
    const value=new URLSearchParams(location.search).get('court');
    if(value){const u=new URL(value);if(u.protocol==='ws:'||u.protocol==='wss:')configured=value;}
  }catch{}
  const endpoint=configured||document.querySelector('meta[name="cbl-service"]')?.content||
    (location.protocol==='file:'?null:local&&location.port==='3020'?'ws://127.0.0.1:8520/court':local&&location.port==='8497'?'ws://127.0.0.1:8518/court':(location.protocol==='https:'?'wss://':'ws://')+location.host+'/court');
  if(!endpoint){feedback('Open the hosted game for multiplayer.');return;}
  socket=new WebSocket(endpoint);
  socket.onopen=()=>transmit('hello',{token:loadPref('session')||null});
  socket.onmessage=e=>receive(JSON.parse(e.data));
  socket.onclose=e=>{
    online.queue=null;
    if(e.code===4001){closedByReplacement=true;feedback('Your account opened on another screen.');}
    else feedback('Reconnecting to the court service…');
    if(window.leagueGame)announce('Connection interrupted. Rejoining your match…');
    if(!closedByReplacement){clearTimeout(retry);retry=setTimeout(connect,1500);}
  };
}
function receive(m){
  if(m.type==='expired'){pref('session','');transmit('hello');}
  if(m.type==='signedout'){pref('session','');location.reload();return;}
  if(m.type==='replay'){
    const file=new Blob([JSON.stringify({result:m.result,inputs:m.inputs})],{type:'application/json'});
    const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='cbl-'+m.result.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  if(m.type==='session')pref('session',m.token);
  if(m.type==='profile'){
    const changed=JSON.stringify(online.profile)!==JSON.stringify(m.profile);
    online.profile=m.profile;
    if(changed){feedback('');if(!window.leagueGame)drawHub();}
  }
  if(m.type==='notice'||m.type==='error')feedback(m.text);
  if(m.type==='queued'){online.queue=m.since;drawHub();}
  if(m.type==='room'){
    online.room=m.room;online.queue=null;
    if(m.room){online.result=null;online.tab='play';}
    if(!m.room&&window.leagueGame){exitCourt();feedback('Match closed. Check your profile for the result.');}
    drawHub();
  }
  if(m.type==='frame')applyFrame(m);
  if(m.type==='final'){
    online.room=null;online.result=m.result;online.tab='play';exitCourt();drawHub();playSound('final');
    if(hosted)parent.postMessage({type:'cbl:final',result:{id:m.result.id,mode:m.result.mode,attempt:m.result.attempt??null,reason:m.result.reason,score:m.result.score,players:m.result.players,names:m.result.names,at:m.result.at}},location.origin);
  }
}
function exitCourt(){
  window.leagueGame=null;online.serial=-1;
  if(menu.open)menu.close();releaseStick();keys.clear();
  state='ready';$('match').hidden=true;$('pause').hidden=true;document.body.classList.remove('live');setup();
}
function leagueInput(actionName){
  const live=window.leagueGame;if(!live||menu.open)return;
  const key=(a,b)=>Number(keys.has(a)||keys.has(b));
  transmit('input',{match:live.id,seq:++online.seq,x:stickAxis.x+key('arrowright','d')-key('arrowleft','a'),
    y:stickAxis.y+key('arrowdown','s')-key('arrowup','w'),action:actionName});
}
setInterval(()=>{if(window.leagueGame){if(menu.open)transmit('input',{match:window.leagueGame.id,seq:++online.seq,x:0,y:0});else leagueInput();}},65);
function leagueLeave(){
  const button=$('leave');
  if(button.dataset.confirm==='yes'){transmit('leave');return;}
  button.dataset.confirm='yes';button.textContent='Confirm forfeit';
  $('menu-copy').textContent='Leaving awards the win to your opponent';
}
let previousPositions,latestPositions,snapshotTime,ballFrom,ballTo;
function animateLeague(){
  if(!previousPositions||!latestPositions)return;
  const f=clamp((performance.now()-snapshotTime)/(1000/15),0,1);
  if(rebound&&ballTo&&ballFrom){
    for(const key of ['x','y','z','spin'])rebound[key]=ballFrom[key]+(ballTo[key]-ballFrom[key])*f;
  }
  players.forEach((p,i)=>{
    const a=previousPositions[i],b=latestPositions[i];
    p.x=a.x+(b.x-a.x)*f;p.y=a.y+(b.y-a.y)*f;
  });
}
function applyFrame(m){
  const s=m.s;
  const same=window.leagueGame?.id===m.match;
  if(same&&flight&&s.score[flight.player.team]>score[flight.player.team]){
    celebrate(flight.player,flight.dunk?'slam':flight.points===3?'three':'bucket');
  }
  if(same&&s.highlight?.defender!=null&&s.serial!==online.serial){
    celebrate(players[s.highlight.defender],s.highlight.type);
  }
  if(!window.leagueGame||window.leagueGame.id!==m.match){
    if(menu.open)menu.close();
    window.leagueGame={id:m.match,side:m.side};state='playing';
    const seats=online.room?.seats||[];
    players=s.p.map((p,i)=>({...attachCard(bot(p.id),seats[i>>1]?.players?.[i%2]),...p,team:i>>1}));online.serial=-1;
    showMatch();panel.hidden=true;
  }
  previousPositions=players.map((p,i)=>Math.hypot(p.x-s.p[i].x,p.y-s.p[i].y)>75?s.p[i]:{x:p.x,y:p.y});
  latestPositions=s.p;snapshotTime=performance.now();
  for(let i=0;i<4;i++)Object.assign(players[i],{pose:s.p[i].pose,burst:s.p[i].burst,recharge:s.p[i].recharge,handle:s.p[i].handle,hand:s.p[i].hand,handleWait:s.p[i].handleWait});
  const ref=i=>i==null?null:players[i];
  controlled=ref(s.control[m.side]);holder=ref(s.holder);score=s.score;time=s.time;elapsed=s.age;
  opening=s.opening;shotLimit=24;possession=24-s.shot;streak=[0,0];
  flight=s.flight?{...s.flight,player:ref(s.flight.player)}:null;
  inbound=s.inbound?{...s.inbound,passer:ref(s.inbound.passer),receiver:ref(s.inbound.receiver)}:null;
  ballTo=s.board?.z!=null?s.board:null;
  ballFrom=same&&rebound?.z!=null?{...rebound}:ballTo;
  rebound=ballTo?{...ballTo}:s.board;lob=s.lob;highlight=s.highlight?{...s.highlight,defender:ref(s.highlight.defender),opponent:ref(s.highlight.opponent)}:null;
  defense=schemes[s.scheme[m.side]];$('scheme').textContent=schemeNames[defense];scoreboard();if(menu.open)updateMenuScore();
  if(online.serial!==s.serial){if(online.serial!==-1&&sounds[s.sound])playSound(s.sound);online.serial=s.serial;}
  const msg=(s.away?'Opponent reconnecting · ':'')+(m.side?'HEAT · ':'VOLT · ')+s.message;
  if($('status').textContent!==msg)announce(msg);
}
function tab(name){if(name==='locker'&&parent!==window)parent.postMessage({type:'cbl:locker'},location.origin);online.tab=name;online.result=null;feedback('');drawHub();if(['profile','league','cups'].includes(name))transmit('refresh');}
let portfolio={status:'Open CBL from the Gamerholic Arcade to see your linked XFTs.',items:[]};
window.addEventListener('message',e=>{
  if(parent===window||e.source!==parent||e.origin!==location.origin||e.data?.type!=='cbl:portfolio')return;
  portfolio=e.data;if(online.tab==='locker')drawHub();
});
let inspectedXft=null, inspectRequest=0;
const scout=$('scouting');
$('close-scout').onclick=()=>scout.close();
scout.onclose=()=>{inspectedXft=null;};
function traitsGrid(rows){
  return '<dl class="traits-grid">'+rows.map(([name,value])=>'<div><dt>'+esc(name)+'</dt><dd>'+(/^#[0-9a-f]{6}$/i.test(String(value))?'<i style="background:'+value+'"></i>':'')+esc(value)+'</dd></div>').join('')+'</dl>';
}
function scoutSheet(title,subtitle,picture,body){
  $('scout-body').innerHTML='<div class="scout-head">'+picture+'<div><small>'+esc(subtitle)+'</small><h2 id="scout-name">'+esc(title)+'</h2></div></div>'+body;
  if(!scout.open){scout.showModal();scout.scrollTop=0;}
}
function ownedSheet(x,detail){
  const src=detail?.image||x.imageUrl||'';
  const image=/^(https?:\/\/|data:image\/(?:png|jpeg|webp|gif);)/i.test(src)?'<img src="'+esc(src)+'" alt="" referrerpolicy="no-referrer">':'';
  scoutSheet(detail?.name||x.name,'Afta XFT · #'+x.tokenId,image,
    '<h3>Minted attributes</h3>'+(detail?.traits?.length?traitsGrid(detail.traits):'<p>'+esc(detail?.status||'Loading attributes…')+'</p>')+
    (detail?'<h3>Wallet skill tokens</h3>'+(detail.balances?.length?traitsGrid(detail.balances):'<p>Wallet skill balances unavailable.</p>'):''));
}
window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin||e.data?.type!=='cbl:detail'||!scout.open)return;
  const x=inspectedXft;
  if(x&&x.contract===e.data.contract&&x.tokenId===e.data.tokenId&&inspectRequest===e.data.request)ownedSheet(x,e.data.detail);
});
panel.addEventListener('click',e=>{
  const button=e.target.closest('[data-owned]');
  if(!button)return;
  const x=portfolio.items[Number(button.dataset.owned)];
  if(!x)return;
  inspectedXft=x;ownedSheet(x,null);
  parent.postMessage({type:'cbl:inspect',tokenId:x.tokenId,contract:x.contract,request:++inspectRequest},location.origin);
});
function ownedCards(){
  const items=Array.isArray(portfolio.items)?portfolio.items:[];
  return box('My Afta XFTs',esc(portfolio.status)+items.map((x,i)=>'<button class="owned-xft" data-owned="'+i+'"><strong>'+esc(x.name)+'</strong><small>#'+esc(x.tokenId)+' ›</small></button>').join(''));
}
function fieldAction(field,action){return '<div class="field-action">'+field+action+'</div>';}
function gameTicket(h,id){
  const outcome=h.winner==null?'Tie':h.winner===id?'Win':'Loss';
  return '<article class="game-ticket"><header><b>'+outcome+'</b><small>'+esc(h.mode==='tournament'?'Tourny':h.mode)+'</small></header>'+
    h.names.map((name,i)=>'<div class="ticket-team"><span>'+esc(name)+'</span><strong>'+esc(h.score[i])+'</strong></div>').join('')+
    '<footer><small>'+(h.settled?'On ICP':'Settlement pending')+'</small><div><button data-replay="'+esc(h.id)+'">Replay file</button><button data-report="'+esc(h.id)+'">Report</button></div></footer></article>';
}
$('run').onclick=()=>{
  unlockAudio();
  if(hosted){parent.postMessage({type:'cbl:insertRequest'},location.origin);return;}
  transmit('arcade');
};
window.addEventListener('keydown',e=>{if(e.code==='KeyT'&&!e.repeat&&state==='playing'&&!menu.open)$('scheme').click();});
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$('host').onclick=()=>{unlockAudio();transmit('create');};
$('rank').onclick=()=>{unlockAudio();transmit('queue');};
$('join').onclick=()=>{unlockAudio();transmit('join',{code:$('invite').value});};
$('invite').value=new URLSearchParams(location.search).get('room')||'';
function button(id,label,primary=false){return '<button id="'+id+'"'+(primary?' class="primary"':'')+'>'+esc(label)+'</button>';}
function box(title,body){return '<section class="panelbox"><h3>'+esc(title)+'</h3>'+body+'</section>';}
function bind(id,fn){const b=$(id);if(b)b.onclick=fn;}
function record(a){return a.join(' / ');}
// Keep the hub portraits on the same character renderer as the match.
function hubBanner(title,subtitle){
  return '<div class="hub-banner"><div><h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></div><canvas id="hub-art" width="240" height="132" aria-hidden="true"></canvas></div>';
}
function paintBanner(tab,p){
  const ctx=$('hub-art').getContext('2d');
  const lineup=p?.lineup||[1,2];
  if(tab==='locker'||tab==='profile'){
    if(tab==='locker')drawBot(ctx,bot(lineup[1]),165,132,.92,2,-1);
    drawBot(ctx,bot(lineup[0]),tab==='locker'?93:135,137,1.12,-2,1,{lean:-.07,reach:.85,off:.35},'grin');
    return;
  }
  if(tab==='cups'){
    ctx.lineWidth=7;ctx.strokeStyle='#ffb544';
    for(const x of [99,148]){ctx.strokeRect(x,30,29,30);}
    ctx.fillStyle='#9d571e';ctx.fillRect(116,109,43,8);
    ctx.fillStyle='#ffaf36';ctx.fillRect(131,70,12,28);ctx.fillRect(121,97,33,9);
    const gold=ctx.createLinearGradient(109,0,165,0);
    gold.addColorStop(0,'#e39127');gold.addColorStop(.38,'#fff4a4');gold.addColorStop(1,'#ffb534');
    ctx.fillStyle=gold;ctx.beginPath();ctx.moveTo(107,20);ctx.lineTo(168,20);ctx.quadraticCurveTo(167,76,138,79);ctx.quadraticCurveTo(111,74,107,20);ctx.fill();
    ctx.fillStyle='#fff6bc';ctx.fillRect(104,17,67,7);
    return;
  }
  const heights=[44,78,31];
  for(let i=0;i<3;i++){
    const x=58+i*44,y=118-heights[i];
    ctx.fillStyle=['#9286ae','#d9ff68','#b38765'][i];ctx.fillRect(x,y,41,heights[i]);
    ctx.fillStyle='#262135';ctx.font='italic bold 23px system-ui';ctx.fillText(['2','1','3'][i],x+12,y+25);
  }
}
function boardRows(rows,field,unit,empty){
  return rows.length?'<ol class="leaders">'+rows.map((row,i)=>'<li><span class="place">'+String(i+1).padStart(2,'0')+'</span><strong>'+esc(row.name)+'</strong><b>'+esc(row[field])+' <small>'+unit+'</small></b></li>').join('')+'</ol>':'<p class="empty-board">'+empty+'</p>';
}
function drawHub(){
  if(window.leagueGame||state==='playing'||state==='paused')return;
  const {profile:p,room:r,tab:t,result,queue}=online;
  document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===t)));
  const standard=t==='play'&&!r&&!queue&&!result;
  $('lobby').hidden=!standard;panel.hidden=standard;
  panel.dataset.screen=t;
  if(standard)return;
  const titles={cups:['Tournys','Single elimination · 4 or 8 players'],locker:['Locker room','Starting lineup & collection'],profile:[p?.name||'Player profile','Player profile'],league:['League boards','Season '+(p?.season??'—')]};
  const banner=titles[t]?hubBanner(...titles[t]):'';

  if(!p&&t==='locker'){panel.innerHTML=banner+ownedCards();paintBanner(t,p);return;}
  if(!p){panel.innerHTML=banner+'<p>Connecting to the league…</p>';if(banner)paintBanner(t,p);return;}
  if(t==='play'){
    if(result){
      const n=result.players.indexOf(p.id),stats=result.stats[n];
      const headline=result.winner===null?'Tie game':result.winner===p.id?'You won':'Final whistle';
      panel.innerHTML='<article class="result-ticket"><div class="timeout-top"><span class="league-shield">CBL</span><small>'+esc(result.reason==='final'?'FINAL HORN':result.reason.toUpperCase())+'</small></div><h2>'+headline+'</h2>'+
        '<div class="timeout-board"><div><small>'+esc(result.names[0])+'</small><b>'+result.score[0]+'</b></div><strong>FINAL</strong><div><small>'+esc(result.names[1])+'</small><b>'+result.score[1]+'</b></div></div>'+
        '<div class="statline">'+[[stats.threes,'Threes'],[stats.boards,'Boards'],[stats.blocks,'Blocks'],[stats.steals,'Steals']].map(([v,k])=>'<div><b>'+v+'</b><small>'+k+'</small></div>').join('')+'</div>'+
        (['ranked','friendly'].includes(result.mode)?button('rematch','Request rematch',true):'')+button('returnhub','Lobby')+'</article>';
      bind('rematch',()=>transmit('rematch',{match:result.id}));bind('returnhub',()=>tab('play'));return;
    }
    if(queue){panel.innerHTML='<h2>Finding an opponent</h2><p id="waittime"></p>'+button('cancelq','Cancel queue');bind('cancelq',()=>transmit('leave'));return;}
    if(r){
      const seat=r.seats.findIndex(s=>s.id===p.id);
      panel.innerHTML='<h2>'+esc(r.mode==='ranked'?'Ranked matchup':r.mode==='tournament'?'Tourny matchup':r.mode==='arcade'?'Arcade Run':'Private court')+'</h2>'+box('Room code','<b class="roomcode">'+esc(r.code)+'</b> '+button('copy','Copy invite'))+
        r.seats.map((s,i)=>box((i?'Heat · ':'Volt · ')+s.name,((s.players&&s.players.length)?'Lineup · '+s.players.map(p=>p.name).join(' + '):'Ballers '+s.lineup.join(' + '))+' · '+(r.ready.includes(s.id)?'Ready':'Choosing lineup'))).join('')+
        (r.seats.length===1?'<p>Waiting for the second team.</p>':button('ready',r.ready.includes(p.id)?'Cancel ready':'Ready up',true))+button('exitroom','Leave room');
      bind('copy',async()=>{const u=new URL(parent!==window&&location.pathname==='/cbl/index.html'?'/arcade/cbl/':location.href,location.href);u.searchParams.set('room',r.code);try{await navigator.clipboard.writeText(u.href);feedback('Invite link copied.');}catch{feedback(u.href);}});
      bind('ready',()=>{unlockAudio();transmit('ready');});bind('exitroom',()=>transmit('leave'));return;
    }
  }
  if(t==='profile'){
    const season=p.seasonRecord.ranked;
    panel.innerHTML=banner+'<div class="record-caption">Season '+esc(p.season)+' · Ranked record</div><div class="player-record">'+['Wins','Losses','Ties','Rating'].map((label,i)=>'<div><b>'+esc([...season,p.rating][i])+'</b><small>'+label+'</small></div>').join('')+'</div><div class="screen-grid">'+box('Player ID',fieldAction('<label>Display name <input id="display" maxlength="24" value="'+esc(p.name)+'"></label>',button('savename','Save name',true))+
      (p.handle?'<p>Signed in as '+esc(p.handle)+'</p>'+button('logout','Sign out'):'<details><summary>Account access</summary><div class="account-fields"><label>Handle <input id="handle" autocomplete="username"></label> <label>Password <input id="passcode" type="password" autocomplete="off"></label> '+button('register','Register this guest')+button('login','Sign in')+'</div></details>'))+
      box('Record book','<table class="record-book"><thead><tr><th>Competition</th><th>W</th><th>L</th><th>T</th></tr></thead><tbody>'+[['Season friendly',p.seasonRecord.friendly],['Lifetime ranked',p.record.ranked],['Lifetime friendly',p.record.friendly]].map(([key,vals])=>'<tr><th>'+key+'</th>'+vals.map(n=>'<td>'+esc(n)+'</td>').join('')+'</tr>').join('')+'</tbody></table>')+
      box('Recent games',p.history.length?'<div class="game-history">'+p.history.map(h=>gameTicket(h,p.id)).join('')+'</div>':'<div class="game-ticket empty-ticket">Play an online match to start your record.</div>')+
      box('Controls',button('hand',document.body.classList.contains('lefty')?'Left-handed':'Right-handed')+button('motion',document.body.classList.contains('gentle')?'Reduced zoom':'Arcade zoom')+button('invites',p.invites?'Rematch invites on':'Rematch invites off'))+'</div>';paintBanner(t,p);
    bind('logout',()=>transmit('logout',{token:loadPref('session')}));
    bind('invites',()=>transmit('invites',{enabled:!p.invites}));
    panel.querySelectorAll('[data-replay]').forEach(b=>b.onclick=()=>transmit('replay',{match:b.dataset.replay}));
    bind('savename',()=>transmit('profile',{name:$('display').value,lineup:p.lineup}));
    for(const [b,op] of [['register','account'],['login','login']])bind(b,()=>transmit(op,{handle:$('handle').value,password:$('passcode').value}));
    for(const [b,k] of [['hand','lefty'],['motion','gentle']])bind(b,()=>{pref(k,document.body.classList.toggle(k)?'1':'0');drawHub();});
    panel.querySelectorAll('[data-report]').forEach(b=>b.onclick=()=>{const reason=prompt('Describe what happened in this match.');if(reason)transmit('report',{match:b.dataset.report,reason});});return;
  }
  if(t==='cups'){
    panel.innerHTML=banner+'<div class="screen-grid">'+box('Host a tourny',fieldAction('<label>Bracket size <select id="cupsize"><option value="4">4 players</option><option value="8">8 players</option></select></label>',button('makecup','Create tourny',true)))+box('Join a tourny',fieldAction('<label>Tourny code <input id="cupcode" maxlength="8" placeholder="Enter code"></label>',button('joincup','Join tourny',true)))+
      (p.cups||[]).map(c=>box('Tourny '+c.code,esc(c.seats.map(id=>c.names[id]).join(' · '))+'<p>'+c.seats.length+' / '+c.size+' entrants</p>'+
        c.fixtures.map(f=>'<div class="fixture">'+f.pair.map(id=>'<span class="'+(id&&id===f.win?'advanced':'')+'">'+esc(c.names[id]||'TBD')+(id&&id===f.win?' ✓':'')+'</span>').join('<small>VS</small>')+'</div>').join('')+
        (c.champion?'<p>Champion · '+esc(c.names[c.champion])+'</p>':c.fixtures.some(f=>!f.win&&f.pair.includes(p.id)&&f.pair.every(Boolean))?'<button data-cupplay="'+c.code+'">Open matchup</button>':!c.fixtures.length?'<button data-cupleave="'+c.code+'">Withdraw</button>':''))).join('')+'</div>';paintBanner(t,p);
    bind('makecup',()=>transmit('cupCreate',{size:Number($('cupsize').value)}));
    bind('joincup',()=>transmit('cupJoin',{code:$('cupcode').value}));
    panel.querySelectorAll('[data-cupplay]').forEach(b=>b.onclick=()=>transmit('cupPlay',{code:b.dataset.cupplay}));
    panel.querySelectorAll('[data-cupleave]').forEach(b=>b.onclick=()=>transmit('cupLeave',{code:b.dataset.cupleave}));return;
  }
  if(t==='league'){
    panel.innerHTML=banner+'<div class="screen-grid">'+box('Arcade high scores',boardRows(p.highScores||[],'points','PTS','Finish a five-minute Arcade Run to post a score.'))+box('Ranked standings',boardRows(p.standings,'rating','RTG','Finish a ranked match to open the standings.'))+
      box('Rules','Two teams, five live minutes. Tied scores stand at the horn. Teams share base movement and shot ratings. Speed level determines burst strength. Leaving forfeits the match. Reconnect within 45 seconds to keep your seat.')+'</div>';paintBanner(t,p);return;
  }
  if(t==='locker'){
    panel.innerHTML=banner+'<div class="screen-grid">'+
      box('Starting lineup',p.lineup.map((id,i)=>button('slot'+i,(starterSlot===i?'Editing ':'')+(i?'Wing':'Guard')+' · '+id,starterSlot===i)).join(' '))+
      ownedCards()+'</div><label class="scout">Find loaners by ID or trait <input id="filter" maxlength="36" value="'+esc(online.filter)+'"></label><div id="collection"></div>';paintBanner(t,p);
    for(let i=0;i<2;i++)bind('slot'+i,()=>{starterSlot=i;drawHub();});
    $('filter').oninput=()=>{online.filter=$('filter').value;online.page=1;drawCards();};drawCards();
  }
}
function drawCards(){
  const p=online.profile,q=online.filter.toLowerCase().trim(),ids=[];
  for(let id=1;id<=rosterSize;id++){
    const look=appearance(id);
    const traits=[hairNames[look.hair],look.headband?'headband':'',look.goggles?'eyewear':'',look.sleeve?'sleeve':'',look.wrist?'wristband':''].join(' ').toLowerCase();
    if(!q||String(id)===q||traits.includes(q))ids.push(id);
  }
  const pages=Math.max(1,Math.ceil(ids.length/8)),part=ids.slice((online.page-1)*8,online.page*8);
  $('collection').innerHTML='<p>'+ids.length+' loaners · Page '+online.page+' of '+pages+'</p><div class="cards">'+part.map(id=>'<button class="card" data-id="'+id+'"><canvas width="160" height="112"></canvas>Baller '+id+'</button>').join('')+'</div>'+button('earlier','Previous')+button('later','Next')+'<div id="inspect"></div>';
  for(const card of $('collection').querySelectorAll('.card')){
    const id=Number(card.dataset.id),b=bot(id);drawBot(card.firstElementChild.getContext('2d'),b,80,104,.70);
    card.onclick=()=>{
      const row=collectionTraits.rows[id-1];
      const traits=row?collectionTraits.labels.map((name,i)=>[name,collectionTraits.values[i][row[i]]]).filter(([,value])=>value!=null):[];
      scoutSheet('Baller '+id,'Loaner · CBL collection','<canvas id="scout-face" width="140" height="132"></canvas>',
        button('equip','Equip as '+(starterSlot?'wing':'guard'),true)+'<h3>Practice tokens</h3>'+traitsGrid(labels.map((name,i)=>[name,b.tokens[i]]))+
        '<h3>Collection attributes</h3>'+traitsGrid(traits));
      drawBot($('scout-face').getContext('2d'),b,70,128,.94);
      bind('equip',()=>{const pair=p.lineup.slice();if(pair[1-starterSlot]===id)pair.reverse();else pair[starterSlot]=id;if(transmit('profile',{name:p.name,lineup:pair}))scout.close();});
    };
  }
  $('earlier').disabled=online.page===1;$('later').disabled=online.page===pages;
  bind('earlier',()=>{online.page--;drawCards();});bind('later',()=>{online.page++;drawCards();});
}
setInterval(()=>{if($('waittime')&&online.queue)$('waittime').textContent='Waiting '+Math.floor((Date.now()-online.queue)/1000)+' seconds';},500);
if(practiceOnly){
  document.body.classList.add('practice-only');
  for(const key of ['run','host','rank','invite','join'])$(key).disabled=true;
  for(const tab of document.querySelectorAll('[data-tab]:not([data-tab=play])'))tab.disabled=true;
  $('practice-notice').hidden=false;
}else connect();

if(parent!==window){
  const syncView=()=>parent.postMessage({type:'cbl:match',live:document.body.classList.contains('live')},location.origin);
  syncView();
  new MutationObserver(syncView).observe(document.body,{attributes:true,attributeFilter:['class']});
}
if(hosted){
  // Platform → cabinet: start a paid run bound to the insert's attempt id,
  // end a run early (manual submit), or return to the lobby after settlement.
  window.addEventListener('message',e=>{
    if(e.source!==parent||e.origin!==location.origin)return;
    if(e.data?.type==='cbl:insert'){
      const attempt=typeof e.data.attempt==='string'?e.data.attempt:'';
      const lineup=Array.isArray(e.data.lineup)?e.data.lineup:null;
      if(attempt)transmit('arcade',{attempt,lineup});
      else if(e.data.demo===true)transmit('arcade',{lineup,demo:true});
      else feedback('Insert was not bound to an attempt. Reopen the cabinet.');
    }
    if(e.data?.type==='cbl:probe'){
      // The platform asks before charging: can this cabinet start a run now?
      const connected=socket?.readyState===WebSocket.OPEN;
      const free=Boolean(online.profile)&&connected&&!online.room&&!online.queue&&!window.leagueGame;
      parent.postMessage({type:'cbl:ready',free},location.origin);
    }
    if(e.data?.type==='cbl:challenge'){
      const challenge=String(e.data.challenge||'');
      const lineup=Array.isArray(e.data.lineup)?e.data.lineup:null;
      if(challenge)transmit('challengeRoom',{challenge,seat:e.data.seat===1?1:0,principal:String(e.data.principal||''),name:String(e.data.name||''),lineup});
      else feedback('This heads-up match has no challenge id. Reopen it from the challenge page.');
    }
    if(e.data?.type==='cbl:notice')feedback(String(e.data.text||''));
    if(e.data?.type==='cbl:submit')transmit('arcadeSubmit');
    if(e.data?.type==='cbl:lobby'){online.result=null;online.tab='play';drawHub();}
  });
}
