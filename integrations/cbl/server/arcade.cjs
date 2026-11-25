'use strict';
const {randomBytes}=require('node:crypto');
const CPU='cbl-cpu';
function cpuInput(g){
  const p=g.p[g.control[1]],goal={x:78,y:265},offense=g.holder!=null&&(g.holder>>1)===1;
  const target=(g.version>=3&&g.flight?.dunk&&g.flight.player<2?g.flight.hoop:null)||g.board||(!offense&&g.holder!=null?g.p[g.holder]:goal);
  const near=Math.hypot(p.x-goal.x,p.y-goal.y)<110;
  const x=Math.sign(target.x-p.x),y=Math.abs(target.y-p.y)>8?Math.sign(target.y-p.y):0;
  let action=null;
  if(g.tickNumber%12===0){
    if(g.inbound?.team===1&&g.inbound.t>.85)action='pass';
    else if(g.board||g.flight)action='shoot';
    else if(!g.inbound&&!g.opening&&g.version>=2&&!p.recharge&&Math.hypot(target.x-p.x,target.y-p.y)>180)action='burst';
    else if(!g.inbound&&!g.opening)action=offense?(near?'dunk':g.shot<16?'shoot':null):'dunk';
  }
  return {x,y,action};
}
function cupStore(db){
  db.exec('CREATE TABLE IF NOT EXISTS cups(code TEXT PRIMARY KEY,seats TEXT NOT NULL,size INTEGER NOT NULL)');
  const read=code=>{const row=db.prepare('SELECT * FROM cups WHERE code=?').get(code);return row&&{...row,seats:JSON.parse(row.seats)};};
  function create(id,size){
    if(![4,8].includes(size))throw Error('Choose four or eight entrants.');
    const code=randomBytes(4).toString('hex').toUpperCase();
    db.prepare('INSERT INTO cups VALUES(?,?,?)').run(code,JSON.stringify([id]),size);return code;
  }
  function enroll(code,id,leave=false){
    const c=read(code);if(!c)throw Error('Tournament unavailable.');
    if(c.seats.length>=c.size)throw Error('The bracket is locked.');
    const seats=leave?c.seats.filter(v=>v!==id):[...new Set([...c.seats,id])];
    if(seats.length)db.prepare('UPDATE cups SET seats=? WHERE code=?').run(JSON.stringify(seats),code);
    else db.prepare('DELETE FROM cups WHERE code=?').run(code);
  }
  function bracket(c){
    let seats=c.seats.slice(),round=0;const fixtures=[];
    if(seats.length!==c.size)return {fixtures,champion:null};
    const played=db.prepare("SELECT data FROM results WHERE json_extract(data,'$.cup')=? ORDER BY rowid").all(c.code).map(r=>JSON.parse(r.data));
    while(seats.length>1){
      const next=[];for(let i=0;i<seats.length;i+=2){
        const key=round+'-'+(i/2),pair=seats.slice(i,i+2),win=played.find(r=>r.fixture===key&&r.winner)?.winner||null;
        fixtures.push({key,pair,win});next.push(win);
      }
      seats=next;round++;
    }
    return {fixtures,champion:seats[0]};
  }
  return {read,create,enroll,bracket,list:id=>db.prepare('SELECT DISTINCT c.code FROM cups c,json_each(c.seats) j WHERE j.value=? ORDER BY c.rowid DESC LIMIT 20').all(id).map(v=>read(v.code))};
}
module.exports={CPU,cpuInput,cupStore};
