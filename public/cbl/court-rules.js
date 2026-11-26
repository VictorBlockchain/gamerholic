'use strict';
const CourtRules=(()=>{
  function speedTokens(id){return 1+((Math.imul(id+4*137,0x45d9f3b)>>>9)%95);}
  /** Collection attribute (1..99) when the lineup carries one, else the legacy id-derived value. */
  function attr(p,key,index){const v=p&&p.attrs?p.attrs[key]:null;return Number.isFinite(v)?v:speedTokens(p.id+index*137-4*137);}
  function boostFactor(p){return p.burst>0?1.34+.52*attr(p,'speed',0)/95:1;}
  function burst(p){
    if(p.recharge>0)return;
    p.burst=.75+.30*attr(p,'speed',0)/95;
    p.recharge=4;
  }
  function recover(p,dt){
    p.burst=Math.max(0,(p.burst||0)-dt);
    p.recharge=Math.max(0,(p.recharge||0)-dt);
  }
  function contact(id,sequence){return ['swish','roll','bank'][Math.abs(id+sequence)%3];}
  function duration(kind){return kind==='roll'?2.15:kind==='bank'?1.93:1.7;}
  function dunkBlockOdds(shot,defender,attacker){
    if(!shot.dunk||shot.t<.17||shot.t>.61||shot.contested)return 0;
    const travel=Math.min(1,Math.max(0,(shot.t-.12)/.55));
    const x=shot.x+(shot.hoop.x-shot.x)*travel;
    const y=shot.y+29+(shot.hoop.y-shot.y-29)*travel;
    const gap=Math.hypot(defender.x-x,defender.y-y);
    // Jump raises the reach; block vs dunk decides the contest.
    const reach=48+attr(defender,'jump',0)*.26;
    if(gap>reach)return 0;
    if(gap<reach*.55&&shot.t>=.36&&shot.t<=.49)return 1;
    const block=attr(defender,'block',3),dunk=attr(attacker,'dunk',2);
    return Math.max(.05,Math.min(.95,.58+(block-dunk)*.006+(1-gap/reach)*.18));
  }
  function looseBall(shot,side,variation){
    const dir=side?1:-1;
    const speed=shot.points===3?235:180;
    return {side,t:0,x:shot.hoop.x+34*dir,y:shot.hoop.y+54,z:48,
      vx:dir*(speed+30*variation),vy:Math.max(-140,Math.min(140,(shot.y-shot.hoop.y)*.52+variation*120)),
      vz:-45,bounces:0,spin:0};
  }
  function rollBall(b,dt){
    b.t+=dt;
    b.x+=b.vx*dt;b.y+=b.vy*dt;
    for(const [axis,vel,min,max] of [['x','vx',55,865],['y','vy',101,429]]){
      if(b[axis]<min||b[axis]>max){
        b[axis]=Math.max(min,Math.min(max,b[axis]));
        b[vel]*=-.63;
      }
    }
    if(b.z>0||b.vz!==0){
      b.vz-=480*dt;b.z+=b.vz*dt;
      if(b.z<=0){
        b.z=0;b.vz=Math.abs(b.vz)*.57;b.bounces++;
        if(b.vz<30)b.vz=0;
        b.vx*=.88;b.vy*=.88;
      }
    }
    const speed=Math.hypot(b.vx,b.vy);
    if(speed){
      b.spin+=Math.sign(b.vx||b.vy)*speed*dt/9;
      const factor=Math.max(0,1-(b.z===0&&b.vz===0?76:12)*dt/speed);
      b.vx*=factor;b.vy*=factor;
    }
  }
  function withinReach(player,b,jump=false){
    // Jump extends standing and leaping reach, so a high-jump baller collects
    // loose balls a low-jump baller cannot.
    const jumpAttr=attr(player,'jump',0);
    const height=jump?44+jumpAttr*.30:20+jumpAttr*.06;
    const radius=jump?30+jumpAttr*.085:20+jumpAttr*.06;
    return b.t>.12&&b.z<=height&&Math.hypot(player.x-b.x,player.y-b.y)<=radius;
  }
  function pickupIndex(players,b,jump=false){
    let nearest=-1,gap=Infinity;
    players.forEach((p,i)=>{
      const d=Math.hypot(p.x-b.x,p.y-b.y);
      if(d<gap&&withinReach(p,b,jump)){nearest=i;gap=d;}
    });
    return nearest;
  }
  const handles=['cross','stepback','euro'];
  function beyondArc(p,side){
    const baseline=side?47:873;
    return (Math.max(0,(baseline-p.x)*(side?-1:1))/242)**2+((p.y-265)/177)**2>1;
  }
  function startHandle(p,key,side,axisY,defender){
    if(!handles.includes(key)||p.handle||p.handleWait>0)return false;
    const hoopX=side?78:842,dx=hoopX-p.x,dy=265-p.y,range=Math.hypot(dx,dy);
    if(key==='euro'&&range>185)return false;
    let lane=Math.abs(axisY)>.2?Math.sign(axisY):Math.sign(p.y-defender.y)||(p.hand||1);
    if(p.y<145)lane=1;if(p.y>388)lane=-1;
    const wrap=key==='cross'&&p.hand===-1;
    p.handle={key,wrap,t:0,x:p.x,y:p.y,lane,dx:dx/(range||1),dy:dy/(range||1),
      drive:Math.min(119,Math.max(0,range-30)),side,span:key==='euro'?.62:key==='stepback'?.43:.34};
    p.handleWait=key==='cross'?.53:.8;
    return true;
  }
  function advanceHandle(p,dt){
    const h=p.handle;
    h.t=Math.min(1,h.t+dt/h.span);
    const t=h.t,e=t*t*(3-2*t),forward=h.side?-1:1;
    let x=h.x,y=h.y;
    if(h.key==='cross'){
      x+=forward*(h.wrap?21:15)*e;
      y+=h.lane*(82*e-17*Math.sin(Math.PI*t));
    }else if(h.key==='stepback'){
      const retreat=94*e-10*Math.sin(Math.PI*t);
      x-=h.dx*retreat;y-=h.dy*retreat;
    }else{
      x+=h.dx*h.drive*e;
      y+=h.dy*h.drive*e+h.lane*37*Math.sin(2*Math.PI*t);
    }
    p.x=Math.max(55,Math.min(865,x));p.y=Math.max(101,Math.min(429,y));
    p.pose=Math.sin(2*Math.PI*t)*5;
    if(t<1)return null;
    p.handle=null;
    if(h.key==='cross')p.hand=-(p.hand||1);
    return h.key;
  }
  return {handles,beyondArc,startHandle,advanceHandle,looseBall,rollBall,withinReach,pickupIndex,dunkBlockOdds,speedTokens,boostFactor,burst,recover,contact,duration};
})();
if(typeof module!=='undefined')module.exports=CourtRules;
