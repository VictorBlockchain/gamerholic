'use strict';
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {Match}=require('./match.cjs');
function replay({result,inputs}){
  if(![1,2,3,4,5].includes(result.version)||!Array.isArray(inputs)||!Number.isSafeInteger(result.ticks)||result.ticks<0||result.ticks>200000)throw Error('Unsupported replay.');
  const digest=createHash('sha256').update(JSON.stringify(inputs)).digest('hex');
  if(digest!==result.inputDigest)throw Error('Input digest mismatch.');
  const g=new Match(result.lineups.flat(),result.seed,result.version);
  let cursor=0;
  for(let step=0;step<=result.ticks;step++){
    while(inputs[cursor]?.step===step){
      const {side,x,y,action}=inputs[cursor++];g.axis[side]=[x,y];if(action)g.command(side,action);
    }
    if(step<result.ticks)g.tick(1/30);
  }
  if(cursor!==inputs.length||JSON.stringify(g.score)!==JSON.stringify(result.score)||JSON.stringify(g.stats)!==JSON.stringify(result.stats))throw Error('Simulation result mismatch.');
  return {id:result.id,score:g.score,stats:g.stats,ticks:result.ticks};
}
if(require.main===module)console.log(replay(JSON.parse(fs.readFileSync(process.argv[2],'utf8'))));
module.exports={replay};
