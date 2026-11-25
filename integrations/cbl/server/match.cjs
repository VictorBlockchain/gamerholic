'use strict';
const rules=require('../../../public/cbl/court-rules.js');
const {demoAttrs,demoCard}=require('./lineup.cjs');
const {randomInt}=require('node:crypto');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const hoops=[{x:842,y:265},{x:78,y:265}];
const teams=['Volt','Heat'];
const mate=i=>i^1;
const team=i=>i>>1;

const actions=new Set(['shoot','dunk','glass','lob','pass','scheme','burst',...rules.handles]);
function move(p,x,y,dt){
  const length=Math.hypot(x,y);
  if(length>.01){
    // Collection speed also sets the base stride, not just the sprint.
    const stride=238*(0.86+0.28*((p.attrs&&p.attrs.speed)||50)/99);
    p.x=clamp(p.x+x/Math.max(1,length)*dt*stride*rules.boostFactor(p),41,879);
    p.y=clamp(p.y+y/Math.max(1,length)*dt*stride*rules.boostFactor(p),88,439);
    p.pose=Math.sin(p.x*.11+p.y*.11)*3;
  }else p.pose=0;
}
function seek(p,x,y,dt){if(Math.hypot(x-p.x,y-p.y)>7)move(p,x-p.x,y-p.y,dt);}
class Match{
  /** `players` entries are lineup cards ({id,name,image,attrs}) or legacy roster ids. */
  constructor(players,seed=randomInt(1,0xffffffff),version=5){
    this.version=version;
    this.seed=seed;this.rng=seed;this.tickNumber=0;
    this.p=players.map((entry,i)=>{
      const card=entry&&typeof entry==='object'?entry:demoCard(entry,i);
      const attrs=card.attrs&&typeof card.attrs==='object'?card.attrs:demoAttrs(card.id);
      return {id:card.id,name:card.name||'',image:card.image||null,attrs,
        x:[594,410,660,570][i],y:[265,340,230,346][i],pose:0};
    });
    this.control=[0,2];this.axis=[[0,0],[0,0]];this.scheme=[0,0];this.cool=[0,0];
    this.score=[0,0];this.stats=teams.map(()=>({threes:0,blocks:0,steals:0,boards:0}));
    this.time=300;this.shot=24;this.age=0;this.period=0;this.serial=0;
    this.opening=true;this.holder=0;this.note('Volt shoots for first possession.','start');
  }
  random(){
    let n=this.rng;n^=n<<13;n^=n>>>17;n^=n<<5;this.rng=n>>>0;return this.rng/4294967296;
  }
  note(text,sound){this.message=text;this.sound=sound;this.serial++;}
  give(i,fresh=true){this.holder=i;this.control[team(i)]=i;if(fresh)this.shot=24;}
  inboundFor(side){
    const i=side*2,sign=side?-1:1;
    if(this.version>=5)this.p.forEach(p=>p.handle=null);
    this.opening=false;this.flight=null;this.board=null;this.lob=null;this.holder=null;
    this.control[side]=i;this.shot=24;
    Object.assign(this.p[i],{x:side?883:37,y:265});
    Object.assign(this.p[i+1],{x:side?730:190,y:330});
    this.p.forEach((p,n)=>{if(team(n)!==side){p.x=this.p[i].x+sign*(n%2?285:215);p.y=n%2?340:190;}});
    this.inbound={team:side,passer:i,receiver:i+1,t:0};
    this.note(teams[side]+' inbound. Slide along the baseline and pass.','pass');
  }
  release(i,kind,oop=false){
    const side=team(i),p=this.p[i],hoop=hoops[side],r=dist(p,hoop);
    const dunk=kind==='dunk'||kind==='glass';
    if(dunk&&!oop&&r>125)return;
    const pressure=this.p.some((q,n)=>team(n)!==side&&dist(q,p)<76);
    const three=this.opening||(!dunk&&kind!=='euro'&&(this.version>=5?rules.beyondArc(p,side):((p.x-hoop.x)/232)**2+((p.y-hoop.y)/177)**2>1));
    this.flight={player:i,x:p.x,y:p.y-29,hoop,t:0,dunk,glass:kind==='glass',oop,
      style:Math.floor(this.random()*3),jumper:dunk||three?null:Math.floor(this.random()*3),points:three?3:2};
    if(kind==='stepback'||kind==='euro'){this.flight.finish=kind;this.flight.jumper=kind==='euro'?2:0;}
    if(!dunk&&this.version>=2)this.flight.contact=rules.contact(p.id,this.tickNumber);
    // Shooting is the attribute the board cares about: a low-shoot baller
    // clanks open looks; a high-shoot baller hits them. Dunks roll on Dunk.
    const attrs=p.attrs||{};
    const shoot=Number.isFinite(attrs.shoot)?attrs.shoot:50;
    const dunkSkill=Number.isFinite(attrs.dunk)?attrs.dunk:50;
    this.made=dunk
      ?this.random()<clamp(.58+.38*dunkSkill/99-r*.001-(pressure?.18:0),.18,.97)
      :this.random()<clamp(.30+.62*shoot/99-r*.0012-(pressure?.15:0),.08,.95);
    this.holder=null;this.lob=null;this.note(teams[side]+(dunk?' attacks the rim!':' shoots!'),dunk&&!(this.version>=3)?'dunk':'shot');
  }
  command(side,key){
    if(this.done||!actions.has(key))return;
    const ballHandler=this.p[this.control[side]];
    if(rules.handles.includes(key)){
      if(this.version<5||this.opening||this.highlight||this.inbound||this.holder!==this.control[side])return;
      const defenders=this.p.filter((_,i)=>team(i)!==side).sort((a,b)=>dist(a,ballHandler)-dist(b,ballHandler));
      if(rules.startHandle(ballHandler,key,side,this.axis[side][1],defenders[0])){
        this.note(key==='cross'?(ballHandler.handle.wrap?'Behind the back!':'Crossover!'):key==='euro'?'Euro step!':'Step-back!','pass');
      }else if(key==='euro'&&!ballHandler.handle&&!ballHandler.handleWait)this.note('Drive closer for the Euro step.','tick');
      return;
    }
    if(this.version>=5&&ballHandler.handle&&this.holder===this.control[side])return;
    if(key==='burst'){
      if(this.version>=2&&!this.opening&&!this.inbound&&!this.highlight&&!this.flight?.dunk)rules.burst(this.p[this.control[side]]);
      return;
    }
    if(key==='scheme'){this.scheme[side]=(this.scheme[side]+1)%3;return;}
    if(this.cool[side]>0||this.highlight)return;
    this.cool[side]=.16;
    const i=this.control[side],p=this.p[i];
    if(this.opening){if(!side&&key==='shoot'&&!this.flight)this.release(i,'shoot');return;}
    if(this.inbound){
      const b=this.inbound;
      if(b.team===side&&key==='pass'){
        const a=this.p[b.passer],c=this.p[b.receiver],dx=c.x-a.x,dy=c.y-a.y;
        const stop=this.p.findIndex((q,n)=>{
          const f=((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy||1);
          return team(n)!==side&&f>.15&&f<.95&&Math.hypot(q.x-a.x-dx*f,q.y-a.y-dy*f)<21;
        });
        this.inbound=null;this.give(stop>=0?stop:b.receiver);
        if(stop>=0)this.stats[1-side].steals++;
        this.note(stop>=0?'Inbound intercepted!':'Ball is live.','pass');
      }else if(b.team!==side&&key==='pass')this.control[side]=mate(i);
      return;
    }
    if(this.lob){
      if(this.lob.side===side&&key==='dunk'&&Math.abs(this.lob.t-.73)<.15)this.release(i,'dunk',true);
      return;
    }
    if(this.board){
      if(key==='shoot'&&(this.version>=4?rules.withinReach(p,this.board,true):this.board.t>.23&&dist(p,this.board)<70))this.reboundTo(i);
      return;
    }
    if(this.flight){
      const f=this.flight;
      if(key!=='shoot'||team(f.player)===side)return;
      const odds=f.dunk?(this.version>=3?rules.dunkBlockOdds(f,p,this.p[f.player]):0):
        f.t<(f.contact?.length ? .30:.58)&&dist(p,this.p[f.player])<77?.65:0;
      if(f.dunk&&odds>0)f.contested=true;
      if(odds>0&&this.random()<odds){
        this.flight=null;this.give(i);this.stats[side].blocks++;
        this.beat('block',i,f.player);
      }
      return;
    }
    if(this.holder===i){
      if(key==='pass'){this.give(mate(i),false);this.note(teams[side]+' passes.','pass');}
      else if(key==='lob'){
        if(dist(p,hoops[side])>420)return;
        this.lob={side,t:0,window:.30,from:{x:p.x,y:p.y-30},target:{x:hoops[side].x+(side?62:-62),y:295}};
        this.control[side]=mate(i);this.holder=null;this.note('Alley-oop! Time the catch.','pass');
      }else this.release(i,key);
    }else if(key==='pass'){this.control[side]=mate(i);}
    else if(key==='dunk'&&this.holder!=null&&team(this.holder)!==side&&dist(p,this.p[this.holder])<62){
      const victim=this.holder;this.cool[side]=.7;
      // Attack strips guards with poor Defense; good hands rarely lose it.
      const attack=(p.attrs&&p.attrs.attack)||50;
      const defense=(this.p[victim].attrs&&this.p[victim].attrs.defense)||50;
      if(this.random()<clamp(.22+.34*attack/99-.20*defense/99,.06,.72)){
        this.give(i);this.stats[side].steals++;this.beat('steal',i,victim);
      }
    }
  }
  beat(type,i,opponent){
    this.highlight={type,defender:i,opponent,t:0};this.note(teams[team(i)]+(type==='block'?' blocks it!':' steals it!'),type);
  }
  reboundTo(i){
    const offensive=team(i)===this.board.side;
    this.board=null;this.give(i);this.shot=offensive?14:24;this.stats[team(i)].boards++;
    this.highlight={type:'board',team:team(i),x:this.p[i].x,y:this.p[i].y,t:0};
    this.note(teams[team(i)]+' grabs the rebound.','board');
  }
  finishShot(){
    const f=this.flight,side=team(f.player);this.flight=null;
    if(this.opening){this.inboundFor(this.made?0:1);return;}
    if(this.made){
      this.score[side]+=f.points;if(f.points===3)this.stats[side].threes++;
      if(this.time>0)this.inboundFor(1-side);
      if(f.points===3)this.highlight={type:'three',team:side,x:f.hoop.x,y:f.hoop.y,t:0};
      this.note(teams[side]+' +'+f.points,f.dunk&&this.version>=3?'dunk':f.points===3?'three':'swish');
    }else if(this.time>0){
      this.board=this.version>=4?rules.looseBall(f,side,this.random()*2-1):{fromX:f.contact?f.hoop.x+(side?34:-34):f.hoop.x,fromY:f.hoop.y+(f.contact?6:0),side,t:0,x:f.hoop.x+(side?85:-85),y:clamp(f.y,150,375),hoop:f.hoop};
      this.note('Off the rim! Rebound the ball.','rim');
    }
  }
  tick(dt){
    if(this.done)return;
    if(this.version>=2)this.p.forEach(p=>rules.recover(p,dt));
    if(this.version>=5)this.p.forEach((p,i)=>{
      if(this.holder!==i)p.handle=null;
      p.handleWait=Math.max(0,(p.handleWait||0)-dt);
    });
    this.tickNumber++;this.age+=dt;this.cool=this.cool.map(v=>v-dt);
    if(this.highlight){
      this.highlight.t+=dt/.6;if(this.highlight.t>=1)this.highlight=null;return;
    }
    if(this.opening&&!this.flight&&this.age>=8)this.release(0,'shoot');
    if(!this.opening&&!this.inbound)this.time=Math.max(0,this.time-dt);
    if(this.flight){
      if(!this.opening&&(!this.flight.dunk||this.version>=3)){
        const defending=1-team(this.flight.player),i=this.control[defending];
        move(this.p[i],...this.axis[defending],dt);
      }
      this.flight.t+=dt/(this.flight.dunk?1.55:this.flight.contact?rules.duration(this.flight.contact):1.04);
      if(this.flight.contact&&this.flight.t>=.76)this.flight.made=this.made;
      if(this.flight.t>=1)this.finishShot();
    }else if(this.time>0&&!this.opening){
      for(let s=0;s<2;s++){
        const i=this.control[s],p=this.p[i],q=this.p[mate(i)],a=this.axis[s];
        if(this.inbound?.team===s){
          move(p,0,a[1],dt);seek(q,s?730:190,clamp(p.y+(p.y<265?64:-64),115,410),dt);
        }else{
          if(!p.handle)move(p,a[0],a[1],dt);
          const threat=this.p[this.holder]||this.p[this.control[1-s]];
          if(this.board)seek(q,this.board.x,this.board.y,dt*.8);
          else if(this.holder!=null&&team(this.holder)===s)seek(q,clamp(p.x+(s?-95:95),125,795),p.y<265?345:185,dt);
          else if(this.scheme[s]===2)seek(q,threat.x,threat.y,dt*.85);
          else seek(q,this.scheme[s]===1?(s?740:180):this.p[mate(this.control[1-s])].x,this.p[mate(this.control[1-s])].y,dt*.8);
        }
      }
      if(this.inbound){if((this.inbound.t+=dt)>=5)this.inboundFor(1-this.inbound.team);}
      else if(this.board){
        if(this.version>=4){
          rules.rollBall(this.board,dt);
          const i=rules.pickupIndex(this.p,this.board);
          if(i>=0)this.reboundTo(i);
        }else if((this.board.t+=dt)>=.85){
          const closest=this.p.reduce((best,p,i)=>dist(p,this.board)<dist(this.p[best],this.board)?i:best,0);
          this.reboundTo(closest);
        }
      }else{
        this.shot-=dt;
        if(this.lob){
          const l=this.lob;l.t+=dt;seek(this.p[this.control[l.side]],l.target.x,l.target.y,dt*2);
          if(l.t>1)this.inboundFor(1-l.side);
        }
        if(this.shot<=0)this.inboundFor(1-(this.lob?.side??team(this.holder)));
        else if(this.holder!=null&&this.p[this.holder].handle){
          const key=rules.advanceHandle(this.p[this.holder],dt);
          if(key==='stepback'||key==='euro')this.release(this.holder,key);
        }
      }
    }
    if(this.time===0&&!this.flight)this.done=true;
  }
  snapshot(){
    const {control,scheme,score,stats,time,shot,age,holder,opening,flight,inbound,lob,board,highlight,message,sound,serial}=this;
    // Attributes/images/names travel once in the room payload, not 15×/second.
    const p=this.p.map(({id,x,y,pose,burst,recharge,handle,hand,handleWait})=>
      ({id,x,y,pose,burst,recharge,handle,hand,handleWait}));
    return {p,control,scheme,score,stats,time,shot,age,holder,opening,flight,inbound,lob,board,highlight,message,sound,serial};
  }
}
module.exports={Match,actions};
