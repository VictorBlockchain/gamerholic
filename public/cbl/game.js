'use strict';
const $ = id => document.getElementById(id);
const MATCH_SECONDS=300, SHOT_SECONDS=24, INBOUND_SECONDS=5;
const sounds={
  start:[[590,880,.13],[880,1047,.16,.13]],
  pass:[[360,175,.10]],
  shot:[[450,220,.12]],
  swish:[[860,320,.18,'triangle']],
  rim:[[240,145,.15,'square'],[410,260,.10,.04]],
  dunk:[[128,49,.28,'triangle'],[480,190,.13,.03]],
  three:[[523,523,.10],[659,659,.11,.09],[784,1047,.23,.18]],
  steal:[[380,760,.14,'triangle']],
  block:[[195,72,.22,'triangle']],
  board:[[145,65,.13]],
  tick:[[880,880,.06]],
  countdown:[[1047,1047,.08],[1319,1319,.08,.1]],
  buzzer:[[170,140,.38,'sawtooth']],
  final:[[182,144,.6,'sawtooth']]
};
let audio,muted=false;
function unlockAudio(){
  if(muted)return;
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return;
  try{
    audio??=new Audio();
    if(audio.state==='suspended')audio.resume().catch(()=>{});
  }catch{}
}
function playSound(name){
  if(muted||audio?.state!=='running')return;
  for(const [from,to,length,offsetOrWave=0] of sounds[name]){
    const wave=typeof offsetOrWave==='string'?offsetOrWave:'sine';
    const time=audio.currentTime+(typeof offsetOrWave==='number'?offsetOrWave:0);
    const tone=audio.createOscillator(), gain=audio.createGain();
    tone.type=wave;
    tone.frequency.setValueAtTime(from,time);
    tone.frequency.exponentialRampToValueAtTime(to,time+length);
    gain.gain.setValueAtTime(.001,time);
    gain.gain.exponentialRampToValueAtTime(wave==='sawtooth'?.04:.09,time+.014);
    gain.gain.exponentialRampToValueAtTime(.001,time+length);
    tone.connect(gain);gain.connect(audio.destination);
    tone.start(time);tone.stop(time+length);
  }
}
$('sound').onclick=()=>{
  muted=!muted;
  $('sound').setAttribute('aria-pressed',String(!muted));
  $('sound').textContent=muted?'Sound off':'Sound on';
  if(!muted){unlockAudio();playSound('tick');}
};
const court = $('court').getContext('2d');
const portrait = $('portrait').getContext('2d');
const labels = ['Jump','Shoot','Dunk','Block','Speed','Attack','Defense'];
const shells = ['#ffe6a0','#a9dcff','#d9b8ff','#ffb2c4','#aff4d8','#ffd3ad','#e9eefc','#cfec8e','#ffab8d','#a4bcff'];
const jerseys = ['#6845e9','#146bc1','#a52a61','#20544a','#9f430e','#171b37','#94501e','#6a3188','#32597a','#236728'];
const accents = ['#edff76','#ff9dba','#89f8ff','#f9b05e','#eabaff'];
const extendedAccents=['#ffdc8d','#95e5c8','#c2b5ff','#fdbbca','#a9dbff'];
const shoeColors=['#f8f7ff','#ff658b','#74ffee','#ffc76f','#36415f','#bdff70'];
const hairNames=['Bald','High top','Curls','Mohawk','Side sweep'];
const clamp = (n,min,max) => Math.max(min,Math.min(n,max));
const rosterSize=10000;
function appearance(id) {
  // Mixed-radix trait assignment gives each ID its own combination.
  const expanded=id>3000;
  const n=expanded?((id-3001)*997+431)%7000:((id-1)*997+431)%3000;
  return { shell:shells[n%10], jersey:jerseys[Math.floor(n/10)%10],
    accent:(expanded?extendedAccents:accents)[Math.floor(n/100)%5], head:Math.floor(n/500)%3, eyes:Math.floor(n/1500)%2,
    headband:(n%7)<3, sleeve:Math.floor(n/7)%3, shoes:shoeColors[Math.floor(n/21)%6],
    highTop:Math.floor(n/19)%2, goggles:Math.floor(n/13)%3, wrist:Math.floor(n/11)%2, hair:Math.floor(n/17)%5 };
}
function bot(id) {
  const tokens = labels.map((_,i)=>1+((Math.imul(id+i*137,0x45d9f3b)>>>9)%95));
  const look=appearance(id);
  return {id, look, tokens, stats:tokens.map(n=>Math.round(35+65*n/(n+35)))};
}
// Collection attributes arrive as lowercase keys from the platform lineup.
const attributeKeys=['jump','shoot','dunk','block','speed','attack','defense'];
/** The XFT portrait belongs in the picker. Animate its design on court. */
function attachCard(player,card) {
  if(!card?.attrs)return player;
  const look=appearance(card.characterId??(1+(player.id-1)%rosterSize));
  const tokens=attributeKeys.map(key=>Number.isFinite(card.attrs[key])?card.attrs[key]:50);
  return {...player, name:card.name||player.name, look, attrs:card.attrs,
    tokens,
    stats:tokens.map(n=>Math.round(35+65*n/(n+35)))};
}
function round(ctx,x,y,w,h,r,fill,stroke) {
  ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}
}
function drawBot(ctx,player,x,y,scale,pose=0,flip=1,slam=null,emotion=null) {
  const {look}=player;
  ctx.save();ctx.translate(x,y);ctx.scale(scale*flip,scale);
  if(slam?.lean)ctx.rotate(slam.lean);
  const edge='#17152e';
  round(ctx,-18,-25+pose,15,25,6,look.shell,edge);
  round(ctx,3,-25-pose,15,25,6,look.shell,edge);
  for(const side of [-1,1]){
    const shoeX=side===-1?-22:2;
    const shoeY=-side*pose;
    const upper=look.highTop?13:9;
    round(ctx,shoeX,shoeY-upper,20,upper,4,look.shoes,edge);
    round(ctx,shoeX+1,shoeY-3,18,3,1.5,'#fff1e5');
    round(ctx,shoeX+5,shoeY-upper+3,9,2,1,'#ffffff75');
  }
  for(const side of [-1,1]){
    ctx.save();
    ctx.translate(side*17,-44+side*pose);
    if(slam)ctx.rotate(side*(side===1?slam.reach:slam.off));
    round(ctx,side===1?-2:-12,-5,14,26,6,look.shell,edge);
    if(look.sleeve===(side===1?1:2))round(ctx,side===1?-2:-12,-4,14,15,5,look.jersey,edge);
    round(ctx,side===1?0:-10,-1,3,10,1.5,'#ffffff45');
    if(look.wrist)round(ctx,side===1?-2:-12,12,14,5,2,look.accent,edge);
    ctx.restore();
  }
  round(ctx,-18,-52,36,31,8,look.jersey,edge);
  round(ctx,-15,-42,4,16,2,'#ffffff25');
  round(ctx,11,-42,4,16,2,'#00000025');
  round(ctx,-5,-40,10,8,3,look.accent,edge);
  if(look.headband){
    round(ctx,18,-83,13,6,3,look.accent,edge);
    ctx.save();ctx.translate(26,-79);ctx.rotate(-.44);
    round(ctx,-2,-1,6,13,2,look.accent,edge);
    ctx.restore();
  }
  const shell=ctx.createLinearGradient(-24,-80,22,-48);
  shell.addColorStop(0,'#fff9ec');
  shell.addColorStop(.28,look.shell);
  shell.addColorStop(.72,look.shell);
  shell.addColorStop(1,look.shell+'dc');
  round(ctx,-24,-86,48,39,12,look.shell,edge);
  round(ctx,-22,-84,44,35,10,shell);
  round(ctx,-18,-52,35,3,1.5,'#21183325');
  const hair='#29203e', sheen='#59476a';
  if(look.hair===1){
    round(ctx,-20,-101,38,19,5,hair,edge);
    round(ctx,-17,-98,30,3,1.5,sheen);
  }
  if(look.hair===2){
    for(const [x,y,w] of [[-25,-94,14],[-17,-100,17],[-7,-104,19],[6,-100,17],[16,-94,14]]){
      round(ctx,x,y,w,w,Math.floor(w/2),hair,edge);
      round(ctx,x+4,y+3,Math.floor(w/2),3,1.5,sheen);
    }
  }
  if(look.hair===3){
    round(ctx,-7,-105,14,23,5,look.jersey,edge);
    round(ctx,-4,-102,4,15,2,'#ffffff60');
  }
  if(look.hair===4){
    ctx.save();ctx.translate(-9,-90);ctx.rotate(-.23);
    round(ctx,-18,-7,35,15,7,hair,edge);
    round(ctx,-14,-4,23,3,1.5,sheen);
    ctx.restore();
  }
  if(look.head===0)round(ctx,-22,-87,7,9,3,look.accent,edge);
  if(look.head===1){
    round(ctx,-28,-78,7,15,3,look.accent,edge);
    round(ctx,21,-78,7,15,3,look.accent,edge);
  }
  if(look.head===2)round(ctx,15,-87,10,7,2,look.accent,edge);
  if(look.headband)round(ctx,-23,-82,46,6,3,look.accent,edge);
  for(const eye of [-11,11]){
    if(emotion==='grin'||emotion==='three'){
      ctx.strokeStyle=edge;ctx.lineWidth=3;ctx.beginPath();ctx.arc(eye,-66,4,Math.PI,2*Math.PI);ctx.stroke();continue;
    }
    round(ctx,eye-4,-73,8,slam?16:look.eyes?8:15,4,edge);
    round(ctx,eye,-72,2.5,3,1,'white');
  }
  if(look.goggles===1){
    round(ctx,-26,-73,52,16,5,'#92e9ff55',edge);
    round(ctx,-20,-70,30,2,1,'#ffffffc0');
  }
  if(look.goggles===2){
    round(ctx,-21,-74,19,16,6,'#fac6ff46',edge);
    round(ctx,2,-74,19,16,6,'#fac6ff46',edge);
    round(ctx,-3,-69,6,3,1,edge);
    round(ctx,-17,-71,10,2,1,'#ffffffb0');
    round(ctx,6,-71,10,2,1,'#ffffffb0');
  }
  if(emotion){
    ctx.lineCap='round';ctx.lineWidth=2.7;ctx.strokeStyle=edge;
    if(emotion==='slam'||emotion==='steal'||emotion==='block'){
      for(const side of [-1,1]){
        ctx.beginPath();ctx.moveTo(side*17,-75);ctx.lineTo(side*6,-71+(side===1&&emotion==='steal'?-4:0));ctx.stroke();
      }
    }
    if(emotion==='slam'){
      round(ctx,-7,-58,14,9,4,edge);round(ctx,-4,-57,8,2,1,'#fff9df');round(ctx,-3,-53,6,2,1,'#ff868d');
    }else{
      ctx.beginPath();ctx.moveTo(-7,-56);ctx.quadraticCurveTo(0,-47,emotion==='steal'?9:7,-57);ctx.stroke();
    }
  }else round(ctx,slam?-6:-4,-55,slam?12:8,slam?5:2.5,2,edge);
  ctx.restore();
}
let selected=1;
function renderRoster(){
  const player=bot(selected);
  $('pick').value=selected;
  $('stats').innerHTML=labels.map((name,i)=>'<div class="stat" title="'+player.stats[i]+' / 100 gameplay rating"><span>'+name+'</span><meter min="0" max="100" value="'+player.stats[i]+'" aria-label="'+name+' rating"></meter><span aria-label="'+player.tokens[i]+' simulated tokens">'+player.tokens[i]+'</span></div>').join('');
  const look=player.look;
  $('traits').textContent=[hairNames[look.hair],look.headband&&'Headband',
    look.sleeve&&(look.sleeve===1?'Right sleeve':'Left sleeve'),look.goggles&&'Protective eyewear',
    look.wrist&&'Wristbands',look.highTop&&'High-tops'].filter(Boolean).join(' · ');
  portrait.clearRect(0,0,240,162);
  drawBot(portrait,player,120,149,1.06);
}
function select(id){
  if(!Number.isFinite(id))return;
  selected=clamp(Math.trunc(id),1,rosterSize);renderRoster();
  if(state==='ready') setup();
}
$('prev').onclick=()=>select(selected===1?rosterSize:selected-1);
$('next').onclick=()=>select(selected===rosterSize?1:selected+1);
$('pick').onchange=()=>{select($('pick').valueAsNumber);$('pick').value=selected;};
$('save').onclick=()=>{
  const image=document.createElement('canvas');image.width=512;image.height=512;
  drawBot(image.getContext('2d'),bot(selected),256,458,3.28);
  const link=document.createElement('a');link.href=image.toDataURL();link.download='cbl-bot-'+selected+'.png';link.click();
};
const hoops=[{x:78,y:265},{x:842,y:265}];
const keys=new Set();
const stickAxis={x:0,y:0};
let state='ready', players, controlled, holder, flight, score, time, streak, cooldown, cpuTimer, possession, shotLimit, highlight, lob, inbound, rebound, opening=false, defense='pressure', elapsed=0;
let passFlight=null, nextTrick=0;
const passNames={chest:'Chest pass',bounce:'Bounce pass',wrap:'Behind-the-back pass',hook:'Hook pass'};
function startPass(from,receiver,trick){
  const styles=['bounce','wrap','hook'];
  const style=trick?styles[nextTrick++%styles.length]:'chest';
  passFlight={from:{x:from.x,y:from.y},receiver,style,t:0,
    duration:Math.min(.66,.32+distance(from,receiver)/980)+(trick?.12:0)};
  holder=null;
  playSound('pass');
  announce(passNames[style]+'!');
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const basketFor=team=>hoops[1-team];
function announce(message){$('status').textContent=message;}
function scoreboard(){
  $('home').textContent='VOLT '+score[0]+(streak[0]>=3?' · ON FIRE':'');
  $('away').textContent='HEAT '+score[1]+(streak[1]>=3?' · ON FIRE':'');
  const seconds=Math.ceil(time);
  $('clock').textContent=state==='finished'?'FINAL':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
function updatePossessionClock(){
  const count=Boolean(inbound&&inbound.travel===undefined);
  const shot=Math.max(0,Math.ceil(shotLimit-possession));
  const remaining=count?Math.max(0,Math.ceil(INBOUND_SECONDS-inbound.t)):0;
  const live=state==='playing'&&!opening&&time>0;
  $('shot-timer').hidden=count;
  $('inbound-timer').hidden=!count;
  const clock=count?$('inbound-clock'):$('shot-clock');
  const text=count?String(remaining):live&&!inbound?String(shot).padStart(2,'0'):'–';
  if(clock.textContent!==text)clock.textContent=text;
  $('shot-timer').classList.toggle('urgent',live&&!inbound&&!flight&&!rebound&&shot<=5);
  $('inbound-timer').classList.toggle('urgent',count&&remaining<=2);
}
const cpuLevels={
  rookie:{pace:.78,shot:-.12,stealRate:.45,stealDelay:1.8,space:34,burst:false},
  pro:{pace:1,shot:0,stealRate:1,stealDelay:1.15,space:29,burst:true},
  allstar:{pace:1.16,shot:.12,stealRate:1.4,stealDelay:.8,space:24,burst:true}
};
let cpuLevel=cpuLevels.pro;
function setup(){
  nextTrick=0;
  dunkCount=0;
  celebration=null;$('reaction-card').hidden=true;
  opening=false;
  players=[selected,selected%rosterSize+1,((selected+647)%rosterSize)+1,((selected+1831)%rosterSize)+1].map((id,i)=>({...bot(id),team:i<2?0:1,x:0,y:0,pose:0}));
  score=[0,0];streak=[0,0];time=MATCH_SECONDS;cooldown=0;jumperCount=0;callDefense('pressure',false);resetPlay(0);scoreboard();
}
function resetShotClock(limit=SHOT_SECONDS){
  possession=0;
  shotLimit=limit;
}
function advanceShotClock(dt){
  const before=Math.ceil(shotLimit-possession);
  possession+=dt;
  const after=Math.ceil(shotLimit-possession);
  if(after<=0){
    playSound('buzzer');
    return true;
  }
  if(after<before&&after<=5)playSound(after<=3?'countdown':'tick');
  return false;
}
function resetPlay(team){
  [[285,238],[360,352],[635,238],[560,352]].forEach(([x,y],i)=>Object.assign(players[i],{x,y,pose:0}));
  holder=players[team*2];controlled=players[0];flight=null;highlight=null;lob=null;inbound=null;rebound=null;passFlight=null;cpuTimer=.75;resetShotClock();
}
function move(player,dx,dy,dt){
  const magnitude=Math.hypot(dx,dy);
  const speed=(126+player.stats[4]*1.65)*CourtRules.boostFactor(player);
  if(magnitude>0){
    player.x=clamp(player.x+dx/magnitude*speed*dt,55,865);
    player.y=clamp(player.y+dy/magnitude*speed*dt,101,429);
    player.pose=Math.sin(elapsed*23)*3;
  } else player.pose=0;
}
function seek(player,target,dt,stop=14){
  if(distance(player,target)>stop) move(player,target.x-player.x,target.y-player.y,dt);
  else player.pose=0;
}
const dunkStyles=['TOMAHAWK','WINDMILL','DOUBLE CLUTCH','360 SLAM','ELBOW HANG','CRADLE SLAM','FREE-THROW FLIGHT'];
const freeThrowLine=[712,208];
let dunkCount=0;
const jumpStyles=['FADEAWAY','TURNAROUND FADEAWAY','ONE-FOOT JUMPER'];
let jumperCount=0;
function jumpPose(shot){
  const air=Math.sin(Math.PI*clamp(shot.t/.63,0,1));
  const side=shot.player.team===0?1:-1;
  if(shot.finish==='reverse'){
    const sweep=smooth(shot.t/.46);
    const lane=shot.y+29<shot.hoop.y?1:-1;
    return {dx:(shot.hoop.x-shot.x+side*22)*sweep,dy:lane*32*sweep-air*33,legs:air*10,
      face:sweep<.5?side:-side,reach:air*3.4,off:.8,lean:-lane*air*.3};
  }
  if(shot.finish==='euro')return {dx:side*air*20,dy:-air*32,legs:air*13,face:side,
    reach:1.2+air*2.4,off:.5+air*.55,lean:air*.25};
  const turning=shot.jumper===1&&shot.t<.17;
  const oneFoot=shot.jumper===2;
  return {dx:side*air*(oneFoot?12:-26),dy:-air*(26+shot.player.stats[0]*.24),
    legs:air*(oneFoot?10:3),face:turning?-side:side,
    reach:air*3.5,off:air*(oneFoot?1.1:2.8),lean:air*(oneFoot?.22:-.27)};
}
const smooth=n=>{n=clamp(n,0,1);return n*n*(3-2*n);};
function dunkGroundPoint(shot){
  const travel=smooth((shot.t-.12)/.55);
  const side=shot.player.team===0?1:-1;
  const x=shot.x+(shot.hoop.x-side*(shot.style===4?18:27)-shot.x)*travel;
  const y=shot.y+29+(shot.hoop.y+72-shot.y-29)*travel;
  return {x,y,side,travel};
}
function dunkPose(f){
  const t=clamp(f.t,0,1),{x,y:groundY,side,travel}=dunkGroundPoint(f);
  const free=f.style===6, elbow=f.style===4;
  const rise=Math.sin(Math.PI*.68*clamp((t-.05)/.56,0,1));
  const hang=smooth((t-.53)/.14)*(1-smooth((t-(elbow?.91:.82))/(elbow?.09:.18)));
  const airborneY=groundY
    -rise*(67+f.player.stats[0]*.27+(free?28:0))*(1-smooth((t-.81)/.19));
  const y=airborneY+(f.hoop.y+(elbow?48:51)-airborneY)*hang;
  const swing=f.style===1?Math.PI*2*smooth((t-.17)/.46):
    f.style===2?2.9*smooth((t-.08)/.30)-2.5*smooth((t-.37)/.16):
    f.style===5?-1.25*Math.sin(Math.PI*clamp(t/.44,0,1)):2.9*smooth((t-.11)/.34);
  const reach=swing+((elbow?3.32:3.85)-swing)*smooth((t-(f.style===5?.40:.55))/(f.style===5?.22:.13));
  const spin=f.style===3?Math.cos(2*Math.PI*smooth((t-.15)/.43)):1;
  const turn=Math.sign(spin||1)*Math.max(.32,Math.abs(spin));
  return {x,y,side,reach,off:f.style===2?reach*.85:free?-.8:1.2,
    legs:free?Math.sin(Math.PI*travel)*18:Math.sin(t*10)*6,turn};
}
function shoot(player,dunk,oop=false,glass=false,finish=null){
  const hoop=basketFor(player.team);
  const range=distance(player,hoop);
  const freeThrow=dunk&&!oop&&!glass&&player.team===0
    &&Math.abs(player.x-freeThrowLine[0])<=14&&Math.abs(player.y-hoop.y)<=25;
  if(finish==='reverse'&&range>125){announce('Drive closer for the reverse layup.');return;}
  if(dunk&&!oop&&!freeThrow&&range>(glass?100:76)+player.stats[2]*.35+player.stats[0]*.45){if(player.team===0)announce('Get closer to the rim to dunk.');return;}
  const defenders=players.filter(p=>p.team!==player.team);
  const pressure=Math.min(...defenders.map(p=>distance(p,player)))<75;
  const odds=.36+(player.team===1?cpuLevel.shot:0)+player.stats[1]*.006-range*.0011-(pressure?.13:0)+(streak[player.team]>=3?.17:0);
  const made=dunk||Math.random()<clamp(odds,.08,.98);
  const style=freeThrow?6:dunk?player.team===0&&!oop&&!glass?dunkCount++%6:(player.id+score[player.team])%3:0;
  if(dunk)announce(glass?'OFF THE GLASS!':oop?'ALLEY-OOP!':dunkStyles[style]+'!');
  const side=player.team===0?1:-1;
  const three=finish!=='euro'&&finish!=='reverse'&&CourtRules.beyondArc(player,player.team);
  const jumper=finish==='euro'||finish==='reverse'?2:finish==='stepback'?0:!dunk&&!three?jumperCount++%jumpStyles.length:null;
  if(jumper!==null)announce(teamName(player.team)+' · '+(finish==='stepback'?'STEP-BACK':finish==='euro'?'EURO STEP LAYUP':finish==='reverse'?'REVERSE LAYUP':jumpStyles[jumper]));
  if(!dunk)playSound('shot');
  flight={player,style,oop,glass,jumper,finish,x:player.x,y:player.y-29,hoop,dunk,t:0,
    contact:dunk?null:CourtRules.contact(player.id,Math.floor(elapsed*60)),made,points:!dunk&&three?3:2};
  holder=null;
}
function teamName(team){return team===0?'Volt':'Heat';}
function finishShot(){
  const shot=flight,team=shot.player.team;
  flight=null;
  if(!shot.dunk)playSound(shot.made?(shot.points===3?'three':'swish'):'rim');
  if(opening){
    opening=false;
    const firstTeam=shot.made?0:1;
    startInbound(firstTeam,hoops[firstTeam]);
    announce(shot.made?'Three is good! Volt inbounds first. Move along the baseline and press J or tap Pass.':
      'The opening three misses. Heat inbounds first.');
    if(shot.made)highlight={type:'three',team,x:shot.hoop.x,y:shot.hoop.y,t:0,duration:.78};
    return;
  }
  if(shot.made){
    celebrate(shot.player,shot.dunk?'slam':shot.points===3?'three':'bucket');
    score[team]+=shot.points;streak[team]++;streak[1-team]=0;
    announce(teamName(team)+(shot.glass?' dunks off the glass!':shot.oop?' finishes the alley-oop!':shot.dunk?' throws it down!':shot.points===3?' hits a three!':' scores!'));
    if(time>0)startInbound(1-team,shot.hoop);
    if(shot.points===3)highlight={type:'three',team,x:shot.hoop.x,y:shot.hoop.y,t:0,duration:.78};
  }else{
    streak[team]=0;
    if(time>0){
      rebound=CourtRules.looseBall(shot,team,Math.random()*2-1);
      announce('Off the rim! Get in range for the rebound.');
    }
  }
  scoreboard();
}
function startInbound(team,hoop){
  const passer=players[team*2], receiver=players[team*2+1], side=team===0?1:-1;
  Object.assign(passer,{x:hoop.x-side*42,y:hoop.y+55,pose:0});
  Object.assign(receiver,{x:hoop.x+side*105,y:hoop.y+55,pose:0});
  inbound={team,passer,receiver,t:0};
  holder=null;
  controlled=team===0?passer:players[0];
  scoreboard();
  announce(team===0?'Volt inbound. Move up or down along the baseline, then press J or tap Pass.':'Heat baseline inbound.');
}
function inboundInterceptor(receiver=inbound.receiver){
  const {passer,team}=inbound;
  const dx=receiver.x-passer.x,dy=receiver.y-passer.y;
  const lengthSquared=dx*dx+dy*dy;
  let first=null;
  for(const player of players){
    if(player.team===team)continue;
    const along=((player.x-passer.x)*dx+(player.y-passer.y)*dy)/lengthSquared;
    if(along<.12||along>.93)continue;
    const gap=distance(player,{x:passer.x+dx*along,y:passer.y+dy*along});
    if(gap<12+player.stats[6]*.14&&(!first||along<first.along))first={player,along};
  }
  return first?.player;
}
function cutForInbound(dt){
  const {passer,receiver}=inbound;
  const preferred=clamp(passer.y+(265-passer.y)*.36,125,405);
  const routes=[preferred,preferred-72,preferred+72,preferred-140,preferred+140]
    .map(y=>({x:183,y:clamp(y,115,415)}));
  const priority=point=>Math.abs(point.y-preferred)*.55+distance(receiver,point)*.30+
    (inboundInterceptor(point)?180:0);
  routes.sort((a,b)=>priority(a)-priority(b));
  seek(receiver,routes[0],dt*.85,8);
}
function throwInbound(){
  inbound.interceptor=inboundInterceptor();
  inbound.travel=0;
  playSound('pass');
}
function passInbound(){
  const stopped=Boolean(inbound.interceptor);
  holder=inbound.interceptor??inbound.receiver;
  controlled=holder.team===0?holder:players.find(player=>player.team===0&&player!==inbound.passer);
  inbound=null;resetShotClock();cpuTimer=.75;
  scoreboard();
  announce(teamName(holder.team)+(stopped?' intercepts the inbound pass!':' inbounds the ball.'));
}
const calls={pressure:'Apply pressure',fallback:'Fall back',double:'Call double team'};
function callDefense(call,notify=true){
  defense=call;
  document.querySelectorAll('[data-defense]').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.dataset.defense===call));
  });
  if(notify)announce(calls[call]+' selected.');
}
function collectMiss(player){
  const fromRim=rebound.bounces===0;
  holder=player;
  const offensive=rebound.side===player.team;
  rebound=null;resetShotClock(offensive?14:SHOT_SECONDS);cpuTimer=.75;
  playSound(fromRim?'board':'pass');
  if(player.team===0)controlled=player;
  if(fromRim)highlight={type:'board',team:player.team,x:player.x,y:player.y-30,t:0,duration:.48};
  announce(teamName(player.team)+(fromRim?' grabs the rebound!':' picks up the loose ball.'));
}
function updateRebound(dt){
  const board=rebound;
  const airborne=board.bounces===0;
  CourtRules.rollBall(board,dt);
  if(airborne&&board.bounces>0)announce('Loose ball! Chase it down.');
  for(const p of players)if(p!==controlled)seek(p,board,dt*.84,12);
  const index=CourtRules.pickupIndex(players,board,board.bounces===0);
  if(index>=0)collectMiss(players[index]);
}
function besideAttacker(defender,point,team){
  const forward=team===0?1:-1;
  return (defender.x-point.x)*forward>=-18&&distance(defender,point)<=36;
}
function practiceDunkBlockOdds(shot,defender){
  if(shot.contested||shot.t<.17||shot.t>.61)return 0;
  const team=shot.player.team;
  const point=dunkGroundPoint(shot);
  if(!besideAttacker(defender,point,team))return 0;
  const gap=distance(defender,point);
  if(gap<=15&&shot.t>=.36&&shot.t<=.49)return 1;
  return clamp(.54+(defender.stats[3]-shot.player.stats[2])*.006+(1-gap/36)*.18,.05,.95);
}
function contestSlam(defender){
  const odds=practiceDunkBlockOdds(flight,defender);
  if(!odds)return;
  flight.contested=true;
  if(Math.random()>=odds)return;
  const attacker=flight.player;
  flight=null;holder=defender;if(defender.team===0)controlled=defender;
  resetShotClock();cpuTimer=.75;cooldown=.6;
  startHighlight('block',defender,attacker);
  announce(teamName(defender.team)+' stuffs the dunk!');
}
function action(type){
  if(window.leagueGame){
    const phase=controllerPhase(window.leagueGame.side);
    const legacy={block:'shoot',steal:'dunk',switch:'pass'};
    if(type==='trickpass'||type==='reverse')return;
    if(phase==='defense'&&type==='burst')leagueInput(type);
    else if(phase==='defense'&&legacy[type])leagueInput(legacy[type]);
    else if(phase!=='defense'&&phase!=='waiting'&&!legacy[type])leagueInput(type);
    return;
  }
  if(state!=='playing')return;
  if(inbound){
    if(type==='pass'&&inbound.team===0&&inbound.travel===undefined)throwInbound();
    return;
  }
  if(highlight||passFlight)return;
  if(CourtRules.handles.includes(type)){
    if(holder!==controlled||opening||inbound)return;
    const defenders=players.filter(p=>p.team!==controlled.team).sort((a,b)=>distance(a,controlled)-distance(b,controlled));
    const y=stickAxis.y+Number(keys.has('s')||keys.has('arrowdown'))-Number(keys.has('w')||keys.has('arrowup'));
    if(CourtRules.startHandle(controlled,type,controlled.team,y,defenders[0])){
      announce(type==='cross'?(controlled.handle.wrap?'Behind the back!':'Crossover!'):type==='stepback'?'Step-back!':'Euro step!');
      playSound('pass');
    }else if(type==='euro'&&!controlled.handle&&!controlled.handleWait)announce('Drive closer for the Euro step.');
    return;
  }
  if(controlled.handle&&holder===controlled)return;
  if(flight?.dunk){
    if(type==='block'&&flight.player.team!==controlled.team)contestSlam(controlled);
    return;
  }
  if(type==='burst'){if(!opening&&!inbound)CourtRules.burst(controlled);return;}
  if(opening){
    if(type==='shoot'&&!flight)shoot(controlled,false);
    return;
  }
  const mate=players.find(p=>p.team===0&&p!==controlled);
  if(lob){
    if(type==='dunk')finishLob();
    return;
  }
  if(type==='lob'){
    if(holder!==controlled)return;
    const hoop=basketFor(0);
    if(distance(controlled,hoop)>420){
      announce('Cross half court and move closer to the rim to lob.');
      return;
    }
    const target={x:hoop.x-68,y:hoop.y+30};
    playSound('pass');
    lob={receiver:mate,target,t:0,from:{x:controlled.x+20,y:controlled.y-26},
      start:{x:mate.x,y:mate.y},window:.12+mate.stats[0]*.0015};
    holder=null;
    announce('Lob up! Press K or tap Dunk when the meter turns green.');
    return;
  }
  if(holder===controlled){
    if(type==='pass'||type==='trickpass'){startPass(controlled,mate,type==='trickpass');return;}
    if(type==='reverse'){shoot(controlled,false,false,false,'reverse');return;}
    if(['shoot','dunk','glass'].includes(type))shoot(controlled,type!=='shoot',false,type==='glass');
    return;
  }
  if(type==='switch'){controlled=mate;return;}
  if(cooldown>0)return;
  if(type==='block'&&flight?.player.team===1&&flight.t<.30&&besideAttacker(controlled,{x:flight.x,y:flight.y+29},1)){
    cooldown=.6;
    if(Math.random()<.40+controlled.stats[3]*.006){
      startHighlight('block',controlled,flight.player);
      flight=null;holder=controlled;resetShotClock();announce('Blocked! Volt takes possession.');
    } else announce('Heat gets the shot away.');
  }
  if(type==='steal'&&holder?.team===1&&besideAttacker(controlled,holder,holder.team)){
    cooldown=.7;
    if(Math.random()<clamp(.32+(controlled.stats[6]-holder.stats[5])*.013,.12,.75)){
      startHighlight('steal',controlled,holder);
      holder=controlled;resetShotClock();announce('Steal!');
    }
    else announce('Heat holds on to the ball.');
  }
}
function inCatchWindow(){
  return Math.abs(lob.t-.73)<=lob.window/2;
}
function missLob(){
  resetPlay(1);
  announce('Lob missed. Heat ball.');
}
function finishLob(){
  if(!inCatchWindow()){missLob();return;}
  const receiver=lob.receiver;
  lob=null;
  controlled=receiver;
  shoot(receiver,true,true);
}
function startHighlight(type, defender, opponent){
  celebrate(defender,type);
  playSound(type);
  highlight={type,defender,opponent,t:0};
}
function update(dt){
  players.forEach(p=>{
    CourtRules.recover(p,dt);p.handleWait=Math.max(0,(p.handleWait||0)-dt);
    if(p!==holder)p.handle=null;
  });
  if(opening){
    if(flight){
      flight.t+=dt/CourtRules.duration(flight.contact);
      if(flight.t>=1)finishShot();
    }
    return;
  }
  const dx=stickAxis.x+Number(keys.has('arrowright')||keys.has('d'))-Number(keys.has('arrowleft')||keys.has('a'));
  const dy=stickAxis.y+Number(keys.has('arrowdown')||keys.has('s'))-Number(keys.has('arrowup')||keys.has('w'));
  if(highlight){
    highlight.t+=dt/(highlight.duration??(highlight.type==='block'?.64:.48));
    if(highlight.t>=1)highlight=null;
    // The camera effect can stay on screen while normal play resumes.
    if(!inbound&&!flight&&!holder&&!rebound)return;
  }
  if(flight?.dunk){
    if(flight.player!==controlled)move(controlled,dx,dy,dt);
    if(flight.player.team===0){
      const guards=players.filter(p=>p.team===1);
      const point=dunkGroundPoint(flight);
      const near=guards.find(guard=>besideAttacker(guard,point,flight.player.team));
      if(near&&flight.t>=.32)contestSlam(near);
      if(!flight)return;
    }
    const previous=flight.t;
    flight.t+=dt/(flight.style===6?1.86:flight.style===4?2.05:flight.glass?1.85:1.55);
    if(flight.glass&&previous<.35&&flight.t>=.35)playSound('rim');
    if(previous<.67&&flight.t>=.67)playSound('dunk');
    if(flight.t>=1)finishShot();
    return;
  }
  if(inbound){
    const countBefore=Math.ceil(INBOUND_SECONDS-inbound.t);
    inbound.t+=dt;
    const countAfter=Math.ceil(INBOUND_SECONDS-inbound.t);
    if(inbound.team===0&&inbound.travel===undefined&&countAfter>=1&&countAfter<=2&&countAfter<countBefore)playSound('countdown');
    if(inbound.travel!==undefined){
      inbound.travel+=dt/.32;
      if(inbound.travel>=1)passInbound();
    }else if(inbound.team===1&&inbound.t>=.85)throwInbound();
    else if(inbound.t>=INBOUND_SECONDS){
      const hoop=basketFor(1);
      startInbound(1,hoop);
      playSound('buzzer');
      announce('Five-second violation. Heat ball.');
    }else if(inbound.team===0){
      const {passer,receiver}=inbound;
      passer.y=clamp(passer.y+dy*(135+passer.stats[4])*dt,90,440);
      passer.pose=dy*Math.sin(inbound.t*23)*3;
      const defender=players[2];
      seek(defender,{x:96,y:receiver.y},dt*.55,6);
      cutForInbound(dt);
    }else {
      move(controlled,dx,dy,dt);
    }
    return;
  }
  elapsed+=dt;time=Math.max(0,time-dt);cooldown-=dt;
  if(!controlled.handle)move(controlled,dx,dy,dt);
  if(passFlight){
    if(time<=0){passFlight=null;}
    else if(advanceShotClock(dt)){
      passFlight=null;startInbound(1,hoops[1]);announce('Shot clock violation. Heat inbounds.');
      return;
    }else{
      const pass=passFlight;
      const before=pass.t;
      pass.t+=dt/pass.duration;
      if(pass.style==='bounce'&&before<.53&&pass.t>=.53)playSound('pass');
      if(pass.t>=1){holder=pass.receiver;controlled=holder;passFlight=null;playSound('pass');}
      scoreboard();
      return;
    }
  }
  if(lob){
    lob.t+=dt/1.15;
    const progress=smooth(lob.t/.65);
    const {receiver,start,target}=lob;
    receiver.x=start.x+(target.x-start.x)*progress;
    receiver.y=start.y+(target.y-start.y)*progress;
    receiver.pose=Math.sin(elapsed*23)*3*(1-progress);
    if(time>0&&advanceShotClock(dt)){
      lob=null;startInbound(1,hoops[1]);announce('Shot clock violation. Heat inbounds.');return;
    }
    else if(lob.t>.73+lob.window/2||time===0)missLob();
    else {scoreboard();return;}
  }
  if(rebound){
    if(time===0)rebound=null;else updateRebound(dt);
  }else if(flight){
    flight.t+=dt/CourtRules.duration(flight.contact);
    if(flight.t>=1)finishShot();
  } else if(time>0){
    if(advanceShotClock(dt)){
      const other=1-holder.team;
      startInbound(other,hoops[other]);
      announce('Shot clock violation. '+(other===0?'Volt inbounds.':'Heat inbounds.'));
      scoreboard();
      return;
    }
    const hoop=basketFor(holder.team);
    const mate=players.find(p=>p.team===0&&p!==controlled);
    if(holder===mate)seek(mate,hoop,dt,100);
    else if(holder.team===0)seek(mate,{x:clamp(controlled.x+85,180,740),y:controlled.y<265?360:178},dt);
    else if(defense==='double')seek(mate,holder,dt,29);
    else if(defense==='fallback')seek(mate,{x:155,y:clamp(holder.y,202,330)},dt,22);
    else {
      const mark=distance(controlled,holder)>117?holder:players.find(p=>p.team===1&&p!==holder);
      seek(mate,mark,dt,35);
    }

    const rivals=players.slice(2);
    if(holder.team===1){
      if(cpuLevel.burst&&distance(holder,hoop)>220)CourtRules.burst(holder);
      seek(holder,hoop,dt*cpuLevel.pace,83);
      seek(rivals.find(p=>p!==holder),{x:300,y:holder.y<265?350:175},dt);
      if(distance(holder,hoop)<155||possession>3.4)shoot(holder,distance(holder,hoop)<97&&Math.random()<dt*4);
    } else {
      if(cpuLevel.burst&&distance(rivals[0],holder)>190)CourtRules.burst(rivals[0]);
      seek(rivals[0],holder,dt*.87*cpuLevel.pace,cpuLevel.space);
      seek(rivals[1],players.find(p=>p.team===0&&p!==holder),dt*.76*cpuLevel.pace,cpuLevel.space+15);
      cpuTimer-=dt;
      if(cpuTimer<0&&besideAttacker(rivals[0],holder,holder.team)){
        cpuTimer=cpuLevel.stealDelay;
        if(Math.random()<cpuLevel.stealRate*clamp(.22+(rivals[0].stats[6]-holder.stats[5])*.01,.08,.45)){
          startHighlight('steal',rivals[0],holder);
          holder=rivals[0];resetShotClock();announce('Heat steals the ball.');
        }
      }
    }
    if(holder?.handle){
      const finish=CourtRules.advanceHandle(holder,dt);
      if(finish==='stepback'||finish==='euro')shoot(holder,false,false,false,finish);
    }
  }
  if(time===0&&!flight&&!rebound&&!highlight){
    state='finished';
    playSound('final');
  
    announce(score[0]===score[1]?'Tie game.':score[0]>score[1]?'Volt wins!':'Heat wins!');
    showFinal();
  }
  scoreboard();
}
function drawCrossBall(player){
  const {t,wrap}=player.handle;
  const swing=Math.cos(Math.PI*t);
  const direction=(player.team===0?1:-1)*(player.hand||1);
  basketball(player.x+direction*24*swing,player.y-9-18*Math.abs(swing)-(wrap?12*Math.sin(Math.PI*t):0));
}
function line(draw,color='#f9deff90',width=3){
  court.beginPath();draw(court);court.strokeStyle=color;court.lineWidth=width;court.stroke();
}
function ellipse(x,y,rx,ry,color){
  court.beginPath();court.ellipse(x,y,rx,ry,0,0,Math.PI*2);court.fillStyle=color;court.fill();
}
let celebration=null;
const reactions={
  slam:['RIM ROCKER','slam'],three:['FROM DEEP','three'],bucket:['BUCKET','grin'],
  steal:['PICKPOCKET','steal'],block:['DENIED','block']
};
let crowdBuffer=null;
function cheer(kind){
  if(muted||audio?.state!=='running')return;
  if(!crowdBuffer){
    crowdBuffer=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
    const samples=crowdBuffer.getChannelData(0);
    let prev=0;
    for(let i=0;i<samples.length;i++){
      prev=.74*prev+.26*(Math.random()*2-1);
      samples[i]=prev*(.82+.18*Math.sin(i/audio.sampleRate*29));
    }
  }
  const source=audio.createBufferSource(),band=audio.createBiquadFilter(),gain=audio.createGain();
  const t=audio.currentTime,volume=kind==='slam'||kind==='three'?.19:.12;
  source.buffer=crowdBuffer;band.type='bandpass';band.frequency.setValueAtTime(740,t);
  band.frequency.linearRampToValueAtTime(1200,t+.22);band.Q.value=.65;
  gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(volume,t+.15);
  gain.gain.exponentialRampToValueAtTime(.001,t+.94);
  source.connect(band);band.connect(gain);gain.connect(audio.destination);source.start();
}
function celebrate(player,kind){
  if(!player||!reactions[kind])return;
  cheer(kind);
  celebration={player,kind,start:performance.now()};
  const card=$('reaction-card');
  card.hidden=false;card.dataset.team=String(player.team);
  card.lastElementChild.textContent=reactions[kind][0];
}
function reactionPose(kind,t){
  const pulse=Math.sin(Math.PI*t),wave=Math.sin(Math.PI*4*t);
  if(kind==='slam')return {reach:2.55+.4*wave,off:2.55-.4*wave,lean:.07*wave};
  if(kind==='three')return {reach:3.05,off:.45,lean:-.1*pulse};
  if(kind==='steal'||kind==='block')return {reach:1.9+.55*wave,off:.6,lean:.10*pulse};
  return {reach:1.35+.65*wave,off:1.35-.65*wave,lean:.08*wave};
}
function drawCourt(){
  const c=court;
  c.fillStyle='#151321';c.fillRect(0,0,920,530);
  const gentle=document.body.classList.contains('gentle');
  const now=gentle?0:performance.now()/1000;
  const crowd=celebration&&!gentle?Math.max(0,1-(performance.now()-celebration.start)/1700):0;
  for(let row=0;row<2;row++){
    const base=row?493:27;
    for(let i=0;i<45;i++){
      const x=12+i*20+(row?7:0),wave=(1+Math.sin(now*(crowd?8:2.3)-i*.55+row))/2;
      const y=base+Math.sin(i*3.83)*4-wave*(1+crowd*8);
      c.fillStyle=['#615277','#997393','#547782','#7b6e9e','#ae875e'][i%5];
      c.fillRect(x,y,9,10);c.fillStyle='#b4a3ad';c.fillRect(x+2,y-5,5,5);
      if(wave>.67){c.fillRect(x-3,y-2-crowd*5,3,7);c.fillRect(x+9,y-3-crowd*5,3,7);}
    }
    const y=row?474:54;
    c.fillStyle='#292638';c.fillRect(30,y,860,5);
    for(let i=0;i<38;i++){
      c.globalAlpha=.24+.55*(1+Math.sin(now*2-i*.22))/2;
      c.fillStyle=crowd?(celebration.player.team?'#ff97ae':'#dfff6d'):(i%7<4?'#9992ca':'#afce76');
      c.fillRect(33+i*22.5,y+1,17,2);
    }
    c.globalAlpha=1;
  }
  round(c,33,69,854,400,16,'#562f89');
  round(c,33,65,854,400,16,'#764ab0');
  for(let i=0;i<12;i++){c.fillStyle=i%2?'#ffffff08':'#00000009';c.fillRect(48,77+i*31.5,824,31.5);}
  const light=c.createLinearGradient(48,80,860,440);
  light.addColorStop(0,'#ffe6bc18');light.addColorStop(.45,'#fff0ed03');light.addColorStop(1,'#95caff19');
  c.fillStyle=light;c.fillRect(48,80,824,370);
  // The sideline LEDs leave a narrow colored reflection on the floor.
  for(const edge of [82,443]){
    c.fillStyle='#d1c2ff29';c.fillRect(50,edge,820,3);
    if(crowd>0){
      const sweep=(now*150)%800;
      c.fillStyle=celebration.player.team?'#ffa4b8':'#dcff88';
      c.globalAlpha=.45*crowd;c.fillRect(50+sweep,edge,Math.min(68,820-sweep),3);c.globalAlpha=1;
    }
  }
  c.fillStyle='#9671cf';c.fillRect(47,189,161,152);c.fillStyle='#ae689e';c.fillRect(712,189,161,152);
  c.strokeStyle='#f9deffb0';c.lineWidth=3;c.strokeRect(47,80,826,370);
  c.strokeRect(47,189,161,152);c.strokeRect(712,189,161,152);
  for(const [i,x] of freeThrowLine.entries()){
    const start=i===0?Math.PI/2:-Math.PI/2;
    line(g=>g.arc(x,265,50,start,start+Math.PI),'#f9deff88',2);
  }
  line(g=>{g.moveTo(460,80);g.lineTo(460,450);});
  line(g=>g.arc(460,265,68,0,Math.PI*2));
  line(g=>g.ellipse(47,265,242,177,0,-Math.PI/2,Math.PI/2));
  line(g=>g.ellipse(873,265,242,177,0,Math.PI/2,3*Math.PI/2));
  line(g=>{g.moveTo(417,236);g.lineTo(503,236);g.lineTo(503,276);g.lineTo(460,311);g.lineTo(417,276);g.closePath();},'#ead5ff80',2);
  c.font='italic 950 36px system-ui';c.textAlign='center';c.fillStyle='#ead5ff90';c.fillText('CBL',460,279);
  for(const hoop of hoops){
    const x=hoop.x,side=x<460?-1:1;
    round(c,x+side*20-4,244,8,42,3,'#d6e6ff','#211932');
    const ripple=flight?.hoop.x===x&&flight.made&&!flight.dunk?Math.sin(Math.PI*clamp((flight.t-.84)/.16,0,1)):0;
    for(let i=-1;i<=1;i++)line(g=>{g.moveTo(x+i*10,265);g.lineTo(x+i*(5+3*ripple),277+9*ripple);},'#fff9',1.5);
    line(g=>g.ellipse(x,265,14,8,0,0,Math.PI*2),'#ffba71',4);
  }
}
let previousShotPhase=0;
function render(){
  const reactionTime=celebration?(performance.now()-celebration.start)/1500:1;
  if(celebration&&reactionTime>=1){celebration=null;$('reaction-card').hidden=true;}
  let swagger=null;
  if(celebration){
    const {player,kind}=celebration;
    swagger=reactionPose(kind,document.body.classList.contains('gentle')?.48:reactionTime);
    const face=$('reaction-face').getContext('2d');
    face.clearRect(0,0,118,104);
    drawBot(face,player,59,134,1.2,0,1,swagger,reactions[kind][1]);
  }
  if(!flight||flight.dunk)previousShotPhase=0;
  const f=flight?.dunk?flight:null;
  const pose=f?dunkPose(f):null;
  const beat=highlight;
  const emphasis=beat?smooth(beat.t/.23)*(1-smooth((beat.t-.62)/.38)):0;
  const jumperCam=flight&&!flight.dunk&&flight.contact?
    smooth((flight.t-.13)/.34)*(1-smooth((flight.t-.91)/.09)):0;
  const focus=document.body.classList.contains('gentle')?0:f?smooth(f.t/.22)*(1-smooth((f.t-.81)/.19)):Math.max(emphasis,jumperCam);
  const impact=f?Math.max(0,1-Math.abs(f.t-.67)/.12):0;
  const zoom=1+focus*(f?1.65:1.25);
  const view = arenaView(court, {controlled, holder, flight, inbound, rebound, beat, focus});
  court.save();
  if(jumperCam&&focus){
    court.translate(460,265);court.scale(1+focus*.98,1+focus*.98);
    court.translate(-460-(flight.hoop.x-460)*focus,-265+24*focus);
  }
  if(f){
    const targetX=clamp(pose.x,95,825), targetY=clamp(pose.y-38,120,410);
    court.translate(460+Math.sin(f.t*175)*impact*7,265);
    // Sideline tracking, a baseline tilt, and a tighter rim-side angle.
    const angle=(f.style??0)%3;
    const side=pose.side;
    const roll=[-.065, .15, -.19][angle]*side*focus;
    const scale=1+focus*[1.22,.94,1.5][angle];
    court.rotate(roll);
    court.transform(1,0,[0,-.14,.18][angle]*side*focus,1,0,0);
    court.scale(scale,scale);
    court.translate(-460+(460-targetX+side*[0,32,-19][angle])*focus,
      -265+(265-targetY+[0,14,-9][angle])*focus);
  }
  if(beat){
    const {defender,opponent,t}=beat;
    const x=beat.x??(defender.x+opponent.x)/2;
    const y=beat.y??((defender.y+opponent.y)/2-39);
    court.translate(460+Math.sin(t*90)*emphasis*3,265);
    court.scale(zoom,zoom);
    court.translate(-460+(460-x)*focus,-265+(265-y)*focus);
  }
  drawCourt();
  for(const p of [...players].sort((a,b)=>a.y-b.y)){
    if(p===f?.player)continue;
    if(p.burst>0){
      for(let n=0;n<3;n++)ellipse(p.x-12+n*12,p.y+5,12,3,n%2?'#fafdad':'#6ef5da');
    }
    const color=p.team===0?'#dcff6d':'#ff8faa';
    ellipse(p.x,p.y,23,9,p===controlled?'#e4ff6b':'#24163380');
    const jumper=flight?.player===p&&flight.jumper!=null?jumpPose(flight):null;
    const leap=!jumper&&flight?.player===p?Math.sin(Math.min(1,flight.t)*Math.PI)*(12+p.stats[0]*.19):0;
    const defender=beat?.defender===p;
    const opponent=beat?.opponent===p;
    const face=defender?Math.sign(beat.opponent.x-p.x)||1:p.team===0?1:-1;
    const lunge=defender&&beat.type==='steal'?face*emphasis*14:0;
    const boardJump=beat?.type==='board'&&p===holder?emphasis*24:0;
    const jump=defender&&beat.type==='block'?emphasis*(20+p.stats[0]*.24):0;
    const reaction=boardJump?{reach:2.95,off:2.95}:defender?{reach:emphasis*(beat.type==='block'?3.3:1.35),off:.4}:
      opponent?{reach:-emphasis*.8,off:emphasis}:null;
    const star=celebration?.player===p;
    const h=p===holder?p.handle:null;
    const feint=h?Math.sin(2*Math.PI*h.t):0;
    const dribblePose=h?{reach:.65+feint*.65,off:.65-feint*.65,lean:h.lane*feint*.18}:null;
    if(h?.wrap&&h.t>.23&&h.t<.77)drawCrossBall(p);
    const drawX=p.x+lunge+(jumper?.dx??0),drawY=p.y-leap-jump-boardJump+(jumper?.dy??0);
    if(p===controlled)fadeScoreOverPlayer(court,drawX,drawY);
    drawBot(court,p,drawX,drawY,
      .74,jumper?.legs??p.pose,jumper?.face??face,jumper??reaction??dribblePose??(star?swagger:null),defender?beat.type:star?reactions[celebration.kind][1]:null);
    if(p!==controlled){court.fillStyle=color;court.fillRect(p.x-9,p.y+7,18,3);}
  }
  if(beat?.defender){
    const {defender,opponent,t,type}=beat;
    const block=type==='block';
    const pop=Math.sin(t*Math.PI);
    const x=opponent.x+(defender.x-opponent.x)*smooth(t)+pop*(block?24:9);
    const y=opponent.y+(defender.y-opponent.y)*smooth(t)-10-pop*(block?78:27);
    for(let i=0;i<7;i++){
      const angle=i*Math.PI*2/7,radius=12+20*t;
      line(g=>{g.moveTo(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius);
        g.lineTo(x+Math.cos(angle)*(radius+12),y+Math.sin(angle)*(radius+12));},
        block?'#a9faff':'#faff8a',2*emphasis);
    }
    basketball(x,y);
  }else if(beat?.type==='three'){
    const {x,y,t}=beat;
    for(let i=0;i<9;i++){
      const angle=i*Math.PI*2/9,radius=14+48*t;
      ellipse(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius,4,4,i%2?'#eaff83':'#fff');
    }

  }else if(passFlight){
    drawPassTrail(passFlight.t,t=>passPoint(passFlight,t));
  }else if(rebound?.z!=null){
    const b=rebound;
    ellipse(b.x,b.y+3,Math.max(5,10-b.z*.07),3,'#25153677');
    court.save();court.translate(b.x,b.y-b.z);court.rotate(b.spin);basketball(0,0);court.restore();
  }else if(rebound){
    const t=clamp(rebound.t/.68,0,1);
    line(g=>g.ellipse(rebound.x,rebound.y,22,10,0,0,Math.PI*2),'#eaff83',3);
    const sx=rebound.fromX??rebound.hoop.x,sy=rebound.fromY??rebound.hoop.y;
    basketball(sx+(rebound.x-sx)*t,sy+(rebound.y-sy)*t-Math.sin(Math.PI*t)*42);
  }else if(inbound){
    const {passer,receiver}=inbound;
    const target=inbound.interceptor??receiver;
    const t=clamp(inbound.travel??0,0,1);
    if(inbound.travel===undefined){
      const blocked=inbound.team===0&&inboundInterceptor();
      const color=blocked?'#ff99ad':'#eaff83';
      if(inbound.team===0)line(g=>{
        g.moveTo(passer.x,passer.y);g.lineTo(receiver.x,receiver.y);
      },color,2);
      line(g=>g.ellipse(receiver.x,receiver.y,23,9,0,0,Math.PI*2),color,3);
    }
    const point=u=>[passer.x+(target.x-passer.x)*u,passer.y+(target.y-passer.y)*u-22-Math.sin(Math.PI*u)*31];
    if(inbound.travel===undefined)basketball(...point(t));
    else drawPassTrail(t,point);
  }else if(lob){
    const t=clamp(lob.t/.88,0,1);
    drawPassTrail(t,u=>[lob.from.x+(lob.target.x-lob.from.x)*u,
      lob.from.y+(lob.target.y-38-lob.from.y)*u-Math.sin(u*Math.PI)*110]);
  }else if(holder){
    const bounce=state==='playing'?Math.abs(Math.sin(elapsed*12))*17:0;
    const h=holder.handle,side=holder.team===0?1:-1,hand=holder.hand||1;
    if(h?.key==='cross'){
      if(!h.wrap||h.t<=.23||h.t>=.77)drawCrossBall(holder);
    }else if(h?.key==='euro')basketball(holder.x+side*17,holder.y-36-Math.sin(Math.PI*h.t)*9);
    else basketball(holder.x+side*hand*22,holder.y-9-bounce);
  }
  if(f){
    if(f.player===controlled)fadeScoreOverPlayer(court,pose.x,pose.y);
    ellipse(pose.x,Math.max(pose.y,f.hoop.y+34),22,8,'#2116339c');
    court.save();
    court.translate(pose.x,pose.y);
    court.scale(pose.turn,1);
    drawBot(court,f.player,0,0,.84,pose.legs,pose.side,pose,f.t<.72?'slam':'grin');
    court.restore();
    if(f.glass&&f.t<.61){
      const glassX=f.hoop.x+pose.side*20, glassY=f.hoop.y-11;
      const handX=pose.x+pose.side*21, handY=pose.y-59;
      if(f.t<.35){
        const t=smooth(f.t/.35);
        basketball(f.x+(glassX-f.x)*t,f.y+(glassY-f.y)*t-Math.sin(t*Math.PI)*94);
      }else{
        const t=smooth((f.t-.35)/.26);
        basketball(glassX+(handX-glassX)*t,glassY+(handY-glassY)*t-Math.sin(t*Math.PI)*23);
        const flash=Math.max(0,1-(f.t-.35)/.12);
        if(flash)line(g=>g.ellipse(glassX,glassY,9+20*(1-flash),9+20*(1-flash),0,0,Math.PI*2),'#eaff83',2);
      }
    }else if(f.t<.67){
      const handX=f.glass?pose.x+pose.side*21:pose.x+pose.side*pose.turn*(14-20*Math.sin(pose.reach));
      const handY=f.glass?pose.y-59:pose.y-37+18*Math.cos(pose.reach);
      const release=f.glass?smooth((f.t-.61)/.06):smooth((f.t-.53)/.14);
      basketball(handX+(f.hoop.x-handX)*release,handY+(f.hoop.y-handY)*release);
    } else {
      basketball(f.hoop.x,f.hoop.y+49*smooth((f.t-.67)/.27));
    }
    if(impact>0){
      for(let i=0;i<12;i++){
        const angle=i*Math.PI/6,radius=15+(1-impact)*42;
        line(g=>{g.moveTo(f.hoop.x+Math.cos(angle)*radius,f.hoop.y+Math.sin(angle)*radius);
          g.lineTo(f.hoop.x+Math.cos(angle)*(radius+18),f.hoop.y+Math.sin(angle)*(radius+18));},
          i%2?'#fff5ab':'#ffae51',2);
      }
    }
  }else if(flight){
    const shot=flight,release=shot.jumper===null?0:.22;
    const t=clamp((shot.t-release)/(1-release),0,1);
    if(shot.contact){
      const hit=shot.contact==='bank'?.45:.58;
      if(previousShotPhase<hit&&t>=hit&&(shot.contact!=='swish'||shot.made===false))playSound('rim');
      if(shot.contact==='roll'&&previousShotPhase<.72&&t>=.72)playSound('rim');
    }
    previousShotPhase=t;
    const hand=release?jumpPose({...shot,t:Math.min(shot.t,release)}):null;
    const fromX=shot.x+(hand?.dx??0),fromY=shot.y+(hand?hand.dy-14:0);
    const arc=shot.finish==='reverse'?36:shot.finish==='euro'?66:shot.points===3?146:117;
    const point=u=>{
      const {x,y}=shot.hoop,side=shot.player.team===0?1:-1;
      if(!shot.contact)return [fromX+(x-fromX)*u,fromY+(y-fromY)*u-Math.sin(u*Math.PI)*arc];
      const approach=shot.contact==='bank'?.45:.58;
      const bankX=x+side*19,bankY=y-18;
      if(u<approach){
        const a=u/approach,tx=shot.contact==='bank'?bankX:x-side*9,ty=shot.contact==='bank'?bankY:y;
        return [fromX+(tx-fromX)*a,fromY+(ty-fromY)*a-Math.sin(a*Math.PI)*arc];
      }
      if(shot.contact==='bank'&&u<.60){
        const a=(u-approach)/(.60-approach);return [bankX+(x-bankX)*a,bankY+(y-bankY)*a-10*Math.sin(Math.PI*a)];
      }
      if(u<.80){
        const a=(u-(shot.contact==='bank'?.60:approach))/(.80-(shot.contact==='bank'?.60:approach));
        if(shot.contact==='roll')return [x-side*10*Math.cos(a*Math.PI*3)*(1-a),y-5*Math.abs(Math.sin(a*Math.PI*3))];
        return [x-side*9*(1-a)*(shot.contact==='bank'?0:1),y-3*Math.sin(a*Math.PI)];
      }
      const a=Math.min(1,(u-.80)/.16);
      return shot.made?[x,y+34*a*a]:[x-side*34*a,y-21*Math.sin(Math.PI*a)+6*a];
    };
    if(shot.points===3)for(let i=5;i>=1;i--){
      const [x,y]=point(Math.max(0,t-i*.025));
      ellipse(x,y,3+(6-i)*.6,3+(6-i)*.6,i%2?'#fcdb82':'#ff8a49');
    }
    const ball=point(t);
    basketball(...ball);
    if(t>=.80&&t<.97&&shot.made){
      line(c=>{c.moveTo(shot.hoop.x-11,shot.hoop.y+2);c.quadraticCurveTo(shot.hoop.x,shot.hoop.y+13,shot.hoop.x+11,shot.hoop.y+2);},'#ffb065',3);
    }
  }
  court.restore();
  // The broadcast graphics stay anchored to the screen as the camera follows play.
  overlayView(court, view);
  if(opening){
    round(court,24,view.bannerY,312,37,8,'#191429ed');
    court.fillStyle='#e5ff6e';
    court.textAlign='left';
    court.font='italic 900 20px system-ui';
    court.fillText('SHOOT FOR FIRST POSSESSION',37,view.bannerY+26);
  }
  court.save();
  court.translate(0,view.calloutY-410);
  if(lob){
    round(court,284,385,352,66,12,'#191429ef');
    round(court,304,427,312,8,4,'#695b7b');
    round(court,304+312*(.73-lob.window/2),427,312*lob.window,8,4,'#e5ff6e');
    round(court,300+312*lob.t,422,8,18,4,'white');
    court.fillStyle=inCatchWindow()?'#e5ff6e':'white';
    court.textAlign='center';
    court.font='900 22px system-ui';
    court.fillText(inCatchWindow()?'DUNK NOW!':'TIME THE CATCH',460,414);
  }
  court.restore();
  if(flight?.jumper!=null){
    court.save();
    court.globalAlpha=1-smooth((flight.t-.66)/.34);
    round(court,24,view.bannerY,301,37,8,'#191429ed');
    court.fillStyle='#e5ff6e';
    court.textAlign='left';
    court.font='italic 900 20px system-ui';
    court.fillText(flight.finish==='stepback'?'STEP-BACK '+(flight.points===3?'THREE':'JUMPER'):flight.finish==='euro'?'EURO STEP LAYUP':flight.finish==='reverse'?'REVERSE LAYUP':jumpStyles[flight.jumper],37,view.bannerY+26);
    court.restore();
  }
  if(f||beat){
    court.save();
    court.globalAlpha=focus;
    round(court,28,view.calloutY,457,88,12,'#191429ef');
    court.fillStyle=(f?.player.team??beat.defender?.team??beat.team)===0?'#e5ff6e':'#ff9eb8';
    court.textAlign='left';
    court.font='italic 950 46px system-ui';
    court.fillText(f?(f.glass?'OFF THE GLASS!':f.oop?'ALLEY-OOP!':dunkStyles[f.style]):({block:'REJECTED!',steal:'PICKPOCKET!',three:'FROM DOWNTOWN!',board:'BIG BOARD!'})[beat.type],48,view.calloutY+61);
    court.restore();
  }
}
function passPoint(pass,t){
  const {from,receiver,style}=pass;
  const arc=Math.sin(Math.PI*t);
  let x=from.x+(receiver.x-from.x)*t;
  let y=from.y+(receiver.y-from.y)*t-30;
  if(style==='bounce')y+=30*(t<.53?t/.53:(1-t)/.47);
  else if(style==='hook')y-=62*arc;
  else if(style==='wrap'){x-=Math.sin(2*Math.PI*t)*22;y-=22*arc;}
  else y-=13*arc;
  return [x,y];
}
function drawPassTrail(progress,point){
  for(let i=4;i>=1;i--){
    const t=progress-i*.038;
    if(t>0)ellipse(...point(t),9-i,9-i,'rgba(255, 223, 131, '+(.62-i*.1)+')');
  }
  const [x,y]=point(clamp(progress,0,1));
  ellipse(x,y,11,11,'#fff0a7');
  basketball(x,y);
}
function basketball(x,y){
  ellipse(x,y,9,9,'#22182b');ellipse(x,y,7.5,7.5,'#ff9f3f');
  line(g=>{g.moveTo(x-6,y+4);g.quadraticCurveTo(x+1,y+1,x+5,y-5);g.moveTo(x-6,y-4);g.quadraticCurveTo(x,y-2,x+5,y+5);},'#864a36',1.3);
}
function startPractice(){
  keys.clear();releaseStick();elapsed=0;
  cpuLevel=cpuLevels[$('difficulty').value]??cpuLevels.pro;
  unlockAudio();playSound('start');
  $('start').blur();state='playing';setup();
  opening=true;
  showMatch();
  scoreboard();
  Object.assign(controlled,{x:594,y:265});
  announce('Shoot for first possession. Press Space or tap Shoot. Make it for Volt ball. Miss and Heat gets it.');

}
$('start').onclick=startPractice;
const actions={u:'reverse',g:'trickpass',x:'block',f:'steal',q:'switch',c:'cross',v:'stepback',b:'euro',shift:'burst',' ':'shoot',k:'dunk',j:'pass',l:'lob',o:'glass'};
const directions=['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'];
window.addEventListener('keydown',event=>{
  if(event.target.closest('input, textarea, select, dialog') || (event.target.closest('button')&&event.key===' '))return;
  const key=event.key.toLowerCase();
  if(directions.includes(key)||key in actions)event.preventDefault();
  if(directions.includes(key))keys.add(key);
  if(!event.repeat&&key in actions)action(actions[key]);
});
window.addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()));
window.addEventListener('blur',()=>keys.clear());
setup();renderRoster();
let previous=performance.now();
let accumulator=0;
const step=1/60;
function frame(now){
  const delta=Math.max(0, Math.min(.25,(now-previous)/1000));
  previous=now;
  if(window.leagueGame){
    if(state==='playing'){animateLeague();render();updateActionLabels();}
  }else if(state==='playing'){
    accumulator+=delta;
    while(accumulator>=step && state==='playing'){update(step);accumulator-=step;}
    render();
    updateActionLabels();
  }else accumulator=0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
