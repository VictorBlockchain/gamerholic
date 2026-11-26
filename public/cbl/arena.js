'use strict';

let arenaSize, cameraX, seats;
const touchCourt=matchMedia('(pointer: coarse)');
function measureArena(canvas){
  const width=canvas.clientWidth, height=canvas.clientHeight;
  const density=Math.min(window.devicePixelRatio||1,2);
  const pixelWidth=Math.max(1,Math.round(width*density)),pixelHeight=Math.max(1,Math.round(height*density));
  if(canvas.width!==pixelWidth || canvas.height!==pixelHeight){
    canvas.width=pixelWidth;
    canvas.height=pixelHeight;
  }
  arenaSize={width,height,density};
  cameraX=null;
}
function stands(ctx,width,height){
  if(!seats){
    const tile=document.createElement('canvas');
    tile.width=64;tile.height=48;
    const t=tile.getContext('2d');
    t.fillStyle='#1d192d';t.fillRect(0,0,64,48);
    for(let i=0;i<8;i++){
      const x=(i%4)*16+Math.floor(i/4)*7,y=Math.floor(i/4)*24;
      t.fillStyle=['#453751','#4c3b5c','#35304c','#504057'][i%4];
      t.beginPath();t.roundRect(x,y+5,9,13,4);t.fill();
    }
    seats=ctx.createPattern(tile,'repeat');
  }
  ctx.fillStyle=seats;ctx.fillRect(0,0,width,height);
  const shade=ctx.createLinearGradient(0,0,0,height);
  shade.addColorStop(0,'#0d0c17cc');shade.addColorStop(.5,'#0d0c1700');shade.addColorStop(1,'#0d0c17ef');
  ctx.fillStyle=shade;ctx.fillRect(0,0,width,height);
}
function arenaView(ctx,{controlled,holder,flight,inbound,rebound,beat,focus}){
  if(!arenaSize)measureArena(ctx.canvas);
  const {width,height,density}=arenaSize;
  ctx.setTransform(density,0,0,density,0,0);
  stands(ctx,width,height);
  const portrait=height>width;
  const touchLandscape=!portrait&&touchCourt.matches;
  const gutter=touchLandscape?Math.min(230,width*.29):0;
  const scale=portrait?Math.min(height/650,width/465):Math.min((width-gutter)/876,height/485);
  const span=width/scale;
  const ball=flight?flight.x+(flight.hoop.x-flight.x)*Math.min(1,flight.t):
    (holder?.x??inbound?.passer.x??rebound?.x??controlled.x);
  const target=portrait?Math.max(span/2,Math.min(920-span/2,controlled.x*.35+ball*.65)):460;
  cameraX=cameraX===null?target:cameraX+(target-cameraX)*.14;
  // The existing cinematic transform places its subject at world center.
  const center=cameraX+(460-cameraX)*focus;
  const offset=document.body.classList.contains('lefty')?1:-1;
  ctx.translate(width/2+offset*gutter*.14*(1-focus),height*(portrait?.46:.50));
  ctx.scale(scale,scale);
  ctx.translate(-center,-265);
  const hudScale=Math.min(width/920,height/530);
  return {density,hudScale,width,height,bannerY:portrait?6:75,calloutY:portrait?405:340};
}
function overlayView(ctx,{density,hudScale,width,height}){
  ctx.setTransform(density*hudScale,0,0,density*hudScale,
    density*(width-920*hudScale)/2,density*(height-530*hudScale)/2);
}
