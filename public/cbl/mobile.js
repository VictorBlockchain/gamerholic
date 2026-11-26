'use strict';

const stick=$('stick');
const knob=stick.firstElementChild;
const menu=$('menu');
const rotatedCourt=matchMedia('(orientation: portrait) and (pointer: coarse)');
rotatedCourt.addEventListener('change',releaseStick);
const actionButtons=Object.fromEntries(Array.from(document.querySelectorAll('[data-action]'),button=>[button.dataset.action,button]));
let finger=null;

function releaseStick(){
  const pointer=finger;
  finger=null;
  if(pointer!==null && stick.hasPointerCapture(pointer))stick.releasePointerCapture(pointer);
  stickAxis.x=0;
  stickAxis.y=0;
  knob.style.transform='';
}
function steer(event){
  if(event.pointerId!==finger)return;
  const box=stick.getBoundingClientRect();
  const radius=stick.clientWidth*.3;
  const across=event.clientX-box.left-box.width/2;
  const down=event.clientY-box.top-box.height/2;
  const x=(rotatedCourt.matches?down:across)/radius;
  const y=(rotatedCourt.matches?-across:down)/radius;
  const length=Math.hypot(x,y);
  const limit=Math.max(1,length);
  stickAxis.x=length>.16?x/limit:0;
  stickAxis.y=length>.16?y/limit:0;
  knob.style.transform='translate('+stickAxis.x*radius+'px,'+stickAxis.y*radius+'px)';
}
stick.onpointerdown=event=>{
  if(finger!==null || state!=='playing')return;
  event.preventDefault();
  finger=event.pointerId;
  stick.setPointerCapture(finger);
  steer(event);
};
stick.onpointermove=steer;
stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=event=>{
  if(event.pointerId===finger)releaseStick();
};

// Each thumb has its own pointer. Track the stick independently from action taps.
function bindControl(button,activate){
  button.onpointerdown=event=>{
    if(event.button!==0)return;
    event.preventDefault();
    activate();
  };
  button.onclick=event=>{if(event.detail===0)activate();};
}
for(const [key,button] of Object.entries(actionButtons))bindControl(button,()=>action(key));
const moves=$('moves');
const controls=moves.parentElement;
let skillsOpen=false;
bindControl(moves,()=>{
  skillsOpen=!skillsOpen;
  updateActionLabels();
});
function updateActionLabels(){
  const side=window.leagueGame?.side??0;
  const ownInbound=inbound?.team===side;
  const hasBall=holder&&controlled===holder&&!opening&&!inbound&&!flight;
  if(!hasBall)skillsOpen=false;
  const offRim=!window.leagueGame&&!flight&&rebound?.bounces===0;
  const layout=inbound?(ownInbound?'inbound':'waiting'):opening?'opening':offRim?'rebound':skillsOpen?'skills':'play';
  updatePossessionClock();
  controls.dataset.layout=layout;
  moves.hidden=!hasBall;
  $('scheme').hidden=layout!=='play'||Boolean(hasBall);
  moves.setAttribute('aria-expanded',String(skillsOpen));
  moves.textContent=skillsOpen?'Back':'Moves';
  for(const [key,button] of Object.entries(actionButtons)){
    button.hidden=layout==='inbound'?key!=='pass':
      layout==='waiting'?true:layout==='opening'?key!=='shoot':
      layout==='rebound'?key!=='rebound':
      layout==='skills'?!CourtRules.handles.includes(key):key==='rebound'||CourtRules.handles.includes(key);
  }
  const boardReady=offRim&&CourtRules.withinReach(controlled,rebound,true);
  actionButtons.rebound.disabled=!boardReady;
  actionButtons.rebound.classList.toggle('board-ready',boardReady);
  actionButtons.cross.textContent=controlled?.hand===-1?'Wrap':'Cross';
  const attacking=(opening&&side===0)||Boolean(lob)||holder?.team===side||ownInbound||flight?.player.team===side;
  const canContest=flight?.dunk&&flight.player.team!==side&&CourtRules.dunkBlockOdds(flight,controlled,flight.player)>0;
  actionButtons.shoot.classList.toggle('contest',Boolean(canContest));
  const remaining=controlled?.recharge||0;
  $('burst').disabled=remaining>0;
  actionButtons.pass.disabled=ownInbound&&inbound.travel!==undefined;
  const names={burst:controlled?.burst>0?'Turbo!':remaining>0?Math.ceil(remaining)+'s':'Burst',shoot:window.leagueGame&&rebound?'Rebound':attacking?'Shoot':'Block',pass:ownInbound||attacking?'Pass':'Switch',dunk:attacking?'Dunk':'Steal'};
  for(const [key,name] of Object.entries(names)){
    if(actionButtons[key].textContent!==name)actionButtons[key].textContent=name;
  }
}
const schemes=['pressure','fallback','double'];
const schemeNames={pressure:'Pressure',fallback:'Fall back',double:'Double team'};
$('scheme').onclick=()=>{
  if(window.leagueGame){leagueInput('scheme');return;}
  const next=schemes[(schemes.indexOf(defense)+1)%schemes.length];
  callDefense(next);
  $('scheme').textContent=schemeNames[next];
};

function showMatch(){
  skillsOpen=false;
  $('lobby').hidden=true;
  $('match').hidden=false;
  $('pause').hidden=false;
  $('scheme').textContent=schemeNames[defense];
  document.body.classList.add('live');
  window.scrollTo(0,0);
  previous=performance.now();
  accumulator=0;
  updateActionLabels();
}
function updateMenuScore(){
  $('menu-volt').textContent=score[0];$('menu-heat').textContent=score[1];
  $('menu-clock').textContent=$('clock').textContent;
}
function showMenu(title,copy,finished){
  keys.clear();
  releaseStick();
  $('playbook').open=false;
  $('leave').dataset.confirm='';
  $('leave').textContent=window.leagueGame?'Forfeit match':'Back to roster';
  $('menu-title').textContent=title;
  $('menu-copy').textContent=copy;
  $('resume').hidden=finished;
  updateMenuScore();
  if(!menu.open)menu.showModal();
  if(!finished)$('resume').focus();
}
function pauseMatch(){
  if(state!=='playing')return;
  if(window.leagueGame){showMenu('Courtside','Live match · Clock running',false);return;}
  state='paused';
  showMenu('Timeout','Practice · Paused',false);
}
function showFinal(){
  showMenu($('status').textContent,'Final horn',true);
}
function resumeMatch(){
  if(window.leagueGame){menu.close();return;}
  if(state!=='paused')return;
  menu.close();
  previous=performance.now();
  accumulator=0;
  state='playing';
}
$('pause').onclick=pauseMatch;
$('resume').onclick=resumeMatch;
menu.oncancel=event=>{event.preventDefault();resumeMatch();};
$('leave').onclick=()=>{
  if(window.leagueGame){leagueLeave();return;}
  menu.close();
  state='ready';
  $('match').hidden=true;
  $('pause').hidden=true;
  $('lobby').hidden=false;
  document.body.classList.remove('live');
  setup();
  $('start').focus();
};
window.addEventListener('blur',pauseMatch);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseMatch();});

const courtElement=$('court');
new ResizeObserver(()=>{
  if($('match').hidden)return;
  measureArena(courtElement);
  render();
}).observe(courtElement);
const expand=$('expand');
expand.hidden=!document.fullscreenEnabled;
expand.onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{expand.textContent='Full screen unavailable';}
};
document.addEventListener('fullscreenchange',()=>{
  expand.textContent=document.fullscreenElement?'Exit full screen':'Full screen';
});
