'use strict';

const stick=$('stick');
const knob=stick.firstElementChild;
const menu=$('menu');
const rotatedCourt=matchMedia('(orientation: portrait) and (pointer: coarse)');
rotatedCourt.addEventListener('change',releaseStick);
const actionButtons=Object.fromEntries(Array.from(document.querySelectorAll('[data-action]'),button=>[button.dataset.action,button]));
let finger=null;

const scoreOverlay=document.querySelector('.score');
function fadeScoreOverPlayer(ctx,x,y){
  if(!touchCourt.matches){
    scoreOverlay.classList.remove('over-player');
    return;
  }
  const canvas=ctx.canvas;
  const view=canvas.getBoundingClientRect();
  const hud=scoreOverlay.getBoundingClientRect();
  const transform=ctx.getTransform();
  function screenPoint(worldX,worldY){
    const point=transform.transformPoint({x:worldX,y:worldY});
    const u=point.x/canvas.width,v=point.y/canvas.height;
    return rotatedCourt.matches
      ?{x:view.right-v*view.width,y:view.top+u*view.height}
      :{x:view.left+u*view.width,y:view.top+v*view.height};
  }
  const head=screenPoint(x,y-74);
  const feet=screenPoint(x,y+5);
  const padding=22*Math.hypot(transform.a,transform.b)*canvas.clientWidth/canvas.width;
  scoreOverlay.classList.toggle('over-player',
    Math.min(head.x,feet.x)-padding<hud.right&&Math.max(head.x,feet.x)+padding>hud.left&&
    Math.min(head.y,feet.y)-padding<hud.bottom&&Math.max(head.y,feet.y)+padding>hud.top);
}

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
  if(state!=='playing')return;
  if(finger!==null){
    if(!event.isPrimary)return;
    releaseStick();
  }
  event.preventDefault();
  finger=event.pointerId;
  stick.setPointerCapture(finger);
  steer(event);
};
stick.onpointermove=steer;
function endStick(event){
  if(event.pointerId===finger)releaseStick();
}
stick.onlostpointercapture=endStick;
window.addEventListener('pointerup',endStick,true);
window.addEventListener('pointercancel',endStick,true);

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
const defenseActions=['burst','block','steal','switch'];
const attackActions=['burst','pass','shoot','lob','dunk','glass'];
function controllerPhase(side){
  if(inbound)return inbound.team===side?'inbound':'waiting';
  if(opening)return 'opening';
  return passFlight||lob||holder?.team===side||flight?.player.team===side?'attack':'defense';
}
function updateActionLabels(){
  const side=window.leagueGame?.side??0;
  const phase=controllerPhase(side);
  const canUseMoves=phase==='attack'&&holder===controlled;
  if(!canUseMoves)skillsOpen=false;
  const layout=skillsOpen?'skills':phase;
  updatePossessionClock();
  controls.dataset.layout=layout;
  moves.hidden=!canUseMoves;
  $('scheme').hidden=phase!=='defense';
  moves.setAttribute('aria-expanded',String(skillsOpen));
  moves.textContent=skillsOpen?'Back':'Moves';
  const visible=layout==='inbound'?['pass']:layout==='waiting'?[]:
    layout==='opening'?(side===0?['shoot']:[]):layout==='skills'?[...CourtRules.handles,...(!window.leagueGame?['trickpass','reverse']:[])]:
    layout==='defense'?defenseActions:attackActions;
  for(const [key,button] of Object.entries(actionButtons))button.hidden=!visible.includes(key);
  actionButtons.cross.textContent=controlled?.hand===-1?'Wrap':'Cross';
  const canContest=flight?.dunk&&flight.player.team!==side&&(window.leagueGame?CourtRules.dunkBlockOdds(flight,controlled,flight.player):practiceDunkBlockOdds(flight,controlled))>0;
  actionButtons.block.classList.toggle('contest',Boolean(canContest));
  const remaining=controlled?.recharge||0;
  $('burst').disabled=remaining>0;
  actionButtons.pass.disabled=Boolean(passFlight)||(phase==='inbound'&&inbound.travel!==undefined);
  const burstLabel=controlled?.burst>0?'Turbo!':remaining>0?Math.ceil(remaining)+'s':'Burst';
  if(actionButtons.burst.textContent!==burstLabel)actionButtons.burst.textContent=burstLabel;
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
  $('cpu-rematch').hidden=Boolean(window.leagueGame);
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
$('cpu-rematch').onclick=()=>{
  if(window.leagueGame)return;
  menu.close();
  startPractice();
};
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
window.addEventListener('blur',()=>{if(!touchCourt.matches)pauseMatch();});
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
