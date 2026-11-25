const test=require('node:test'),assert=require('node:assert/strict');
const {Match}=require('./match.cjs');
function play(seed){
  const g=new Match([1,2,3,4],seed),dt=1/30;
  for(let frame=0;frame<40000&&!g.done;frame++){
    if(frame%12===0)for(let side=0;side<2;side++){
      g.axis[side]=[side?-1:1,Math.sin(frame/30)];
      g.command(side,g.inbound?'pass':g.holder!=null&&g.p[g.holder].x>790?'dunk':'shoot');
    }
    g.tick(dt);
  }
  return g;
}
test('both teams finish regulation identically on replay',()=>{
  const a=play(93),b=play(93);
  assert.equal(a.done,true);assert.equal(a.time,0);assert.ok(a.score.every(v=>v>0));assert.deepEqual(a.snapshot(),b.snapshot());
});
test('offensive rebound grants 14 seconds and defensive rebound grants 24',()=>{
  const m=new Match([1,2,3,4]);m.board={side:1};m.reboundTo(3);assert.equal(m.shot,14);
  m.board={side:0};m.reboundTo(3);assert.equal(m.shot,24);
});
test('both baselines enforce five seconds with game clock stopped',()=>{
  const m=new Match([1,2,3,4]);m.inboundFor(1);m.axis[1]=[0,1];
  for(let i=0;i<149;i++)m.tick(1/30);
  assert.equal(m.p[2].y,439);assert.equal(m.time,300);m.tick(.1);assert.equal(m.inbound.team,0);
});
test('a made three released before the horn counts',()=>{
  const m=new Match([1,2,3,4]);m.opening=false;m.time=.01;m.command(0,'shoot');m.made=true;
  for(let i=0;i<90;i++)m.tick(1/30);
  assert.equal(m.done,true);assert.equal(m.score[0],3);
});
test('speed level scales burst travel for both seats and repeated presses respect recovery',()=>{
  const rules=require('../../../public/cbl/court-rules.js');
  const ids=Array.from({length:95},(_,i)=>i+1).sort((a,b)=>rules.speedTokens(a)-rules.speedTokens(b));
  const m=new Match([ids[0],2,ids.at(-1),4]);m.opening=false;
  for(const side of [0,1]){const p=m.p[side*2];p.x=400;m.axis[side]=[1,0];m.command(side,'burst');}
  m.tick(.1);assert.ok(m.p[2].x>m.p[0].x);assert.ok(m.p[0].x>423.8);
  const remaining=m.p[0].recharge;m.command(0,'burst');assert.equal(m.p[0].recharge,remaining);
});
test('defenders can stuff a dunk, alley-oop or glass finish before the rim',()=>{
  for(const side of [0,1])for(const [kind,oop] of [['dunk',false],['glass',false],['dunk',true]]){
    const g=new Match([1,2,3,4],123);g.opening=false;
    const shooter=side*2,guard=(1-side)*2,x=side?78:842;
    Object.assign(g.p[shooter],{x,y:265});Object.assign(g.p[guard],{x,y:265});
    g.release(shooter,kind,oop);g.flight.t=.42;g.command(1-side,'shoot');
    assert.equal(g.flight,null);assert.equal(g.holder,guard);assert.equal(g.stats[1-side].blocks,1);
    assert.deepEqual(g.score,[0,0]);assert.equal(g.highlight.type,'block');
  }
});
test('the rim finish is protected after release and outside reach',()=>{
  for(const [phase,gap,version] of [[.70,0,3],[.40,160,3],[.40,0,2]]){
    const g=new Match([1,2,3,4],123,version);g.opening=false;
    Object.assign(g.p[0],{x:842,y:265});Object.assign(g.p[2],{x:842-gap,y:265});
    g.release(0,'dunk');g.flight.t=phase;g.command(1,'shoot');
    assert.ok(g.flight);assert.equal(g.stats[1].blocks,0);
  }
});
test('a loose ball bounces, rolls to rest and stays loose until contact',()=>{
  const rules=require('../../../public/cbl/court-rules.js');
  const b=rules.looseBall({hoop:{x:842,y:265},points:3,y:340},0,.7);
  const start=b.x;let rolling=false;
  for(let i=0;i<420;i++){
    rules.rollBall(b,1/30);
    if(b.z===0&&b.vz===0&&Math.hypot(b.vx,b.vy)>5)rolling=true;
    assert.equal(rules.pickupIndex([{x:70,y:101}],b),-1);
  }
  assert.ok(b.bounces>1&&rolling&&b.x<start);assert.equal(Math.hypot(b.vx,b.vy,b.vz),0);
  assert.equal(rules.pickupIndex([{x:b.x,y:b.y}],b),0);
});
test('misses are recovered by the nearby player on either team',()=>{
  for(const i of [0,2]){
    const g=new Match([1,2,3,4],42);g.opening=false;g.release(0,'shoot');g.made=false;g.finishShot();
    for(const p of g.p)Object.assign(p,{x:70,y:110});
    g.board.t=2;g.tick(1/30);assert.equal(g.holder,null);
    Object.assign(g.board,{z:0,vz:0,vx:0,vy:0});Object.assign(g.p[i],{x:g.board.x,y:g.board.y});
    g.tick(1/30);assert.equal(g.holder,i);assert.equal(g.shot,i===0?14:24);
  }
});
test('step-back scores from release position on the drawn arc for either side',()=>{
 for(const side of [0,1])for(const [range,points] of [[170,3],[75,2]]){
   const g=new Match([1,2,3,4],123);g.opening=false;g.give(side*2);
   const hoop=side?78:842,dir=side?-1:1;
   Object.assign(g.p[side*2],{x:hoop-dir*range,y:265});g.command(side,'stepback');
   for(let tick=0;tick<15&&!g.flight;tick++)g.tick(1/30);
   assert.equal(g.flight.finish,'stepback');assert.equal(g.flight.points,points);
 }
});
test('handles change lanes and hands, chain into wrap, and Euro only gathers near the rim',()=>{
 const g=new Match([1,2,3,4],123);g.opening=false;g.give(0);const p=g.p[0];Object.assign(p,{x:500,y:240});
 g.command(0,'euro');assert.ok(!p.handle);
 g.axis[0]=[0,1];g.command(0,'cross');g.axis[0]=[0,0];
 for(let i=0;i<18;i++)g.tick(1/30);assert.equal(p.y,322);assert.equal(p.hand,-1);
 g.command(0,'cross');assert.equal(p.handle.wrap,true);
 for(let i=0;i<18;i++)g.tick(1/30);
 Object.assign(p,{x:712,y:265});g.command(0,'euro');
 for(let i=0;i<20&&!g.flight;i++)g.tick(1/30);
 assert.equal(g.flight.finish,'euro');assert.equal(g.flight.points,2);assert.equal(g.flight.dunk,false);
});
