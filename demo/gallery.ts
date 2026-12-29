import { exportTrackSvg, advanceSwitch, createSwitch, driveSwitch, targetIndex, type SwitchRuntimeState, type Vec2 } from '../src/index.js';
import { pick, t } from './lang.js';
import { yards, yardNetwork, traceRoute, type YardDrawing } from './itineraries.js';
import { paintLayout } from './view.js';

const ui = (id: string) => document.getElementById(id)!;
type Snapshot = { drawing: YardDrawing; switches: Record<string, number> };
type Vec = { x: number; y: number };
type Spot = { x: number; y: number; name: [string,string]; offset: number };
const platforms = [[68,137,-31],[2,65,0],[68,137,31]];
const spots: Record<string, Spot[]> = {
  'east-quay': [
    { x:-103, y:-20, name:['西端梯线','West ladder'], offset:-1 },
    { x:0, y:16, name:['外侧绕行','Outer loop'], offset:1 },
    { x:103, y:-20, name:['东端梯线','East ladder'], offset:-1 },
  ],
  northbank: [
    { x:-87, y:0, name:['交叉渡线','Scissors'], offset:-1 },
    { x:9, y:8, name:['曲线分支','Curved fans'], offset:1 },
    { x:100, y:-39, name:['尽头线','Terminals'], offset:-1 },
  ],
  'pine-ridge': [
    { x:-36, y:-12, name:['外置交分','Outside slip'], offset:-1 },
    { x:36, y:12, name:['可动心轨','Switch diamond'], offset:1 },
  ],
};

function extent(lines: YardDrawing['lines']) {
  const points=lines.flatMap(line=>line.points);
  const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
  const xmin=Math.min(...xs), ymin=Math.min(...ys);
  return {xmin, ymin, width:Math.max(...xs)-xmin, height:Math.max(...ys)-ymin};
}

export function createGallery(open: (data: Snapshot)=>void) {
  const canvas=ui('yardCanvas') as HTMLCanvasElement;
  const ctx=canvas.getContext('2d')!;
  const labels=document.createElement('div');
  labels.id='spotLabels';
  ui('yardStage').append(labels);
  const selectors: HTMLButtonElement[]=[];
  let current=0, choice=0, visible=false, initialized=false;
  let network: ReturnType<typeof yardNetwork>;
  let paths: ReturnType<typeof traceRoute>[];
  let machines: Record<string, SwitchRuntimeState>={};
  let timer=0, animation=0, lastTime=0;
  let zoom=1, center={x:0,y:0};
  const angle=-.098;
  const sin=Math.sin(angle), cos=Math.cos(angle);

  function view() {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    const box=extent(yards[current].drawing.lines);
    const margin=w<600?33:56;
    const width=box.width*cos+box.height*Math.abs(sin);
    const height=box.height*cos+box.width*Math.abs(sin);
    const base=Math.min((w-margin*2)/width, Math.max(90,h-(w<600?200:288))/height);
    const scale=base*zoom;
    const dx=w/2, dy=h/2-2;
    function project(p: Vec2) {
      const x=p.x-center.x, y=p.y-center.y;
      return {x:dx+scale*(x*cos-y*sin),y:dy+scale*(x*sin+y*cos)};
    }
    function delta(x:number,y:number) {
      return {x:(x*cos+y*sin)/scale,y:(-x*sin+y*cos)/scale};
    }
    return {w,h,scale,angle,origin:project({x:0,y:0}),project,delta,base};
  }
  function fit() {
    const b=extent(yards[current].drawing.lines);
    center={x:b.xmin+b.width/2,y:b.ymin+b.height/2};zoom=1;paint();
  }
  function magnify(factor:number,x=0,y=0) {
    const before=view().delta(x,y);
    zoom=Math.max(.65,Math.min(80,zoom*factor));
    const after=view().delta(x,y);
    center.x+=before.x-after.x;center.y+=before.y-after.y;paint();
  }
  // Presentation geometry follows the plate coordinates of each example.
  // It is deliberately separate from the centerlines used by the solver.
  function yardFurniture(v:ReturnType<typeof view>) {
    ctx.save();
    ctx.translate(v.origin.x,v.origin.y);
    ctx.rotate(v.angle);
    ctx.scale(v.scale,v.scale);
    if (yards[current].id==='northbank') {
      // Keep the middle platform clear of the trailing crossover.
      for (const [lo,hi,y] of platforms) {
        ctx.fillStyle='#354a55';
        ctx.fillRect(lo,y-6.1,hi-lo,12.2);
        ctx.fillStyle='#263c47';
        ctx.fillRect(lo+1,y-4.6,hi-lo-2,9.2);
        ctx.lineWidth=.23;
        ctx.strokeStyle='#af9f79';
        ctx.beginPath();
        for(const side of [-1,1]){
          ctx.moveTo(lo+.8,y+side*5.5);ctx.lineTo(hi-.8,y+side*5.5);
        }
        ctx.stroke();
        ctx.fillStyle='#6c818a';
        for(let x=lo+5;x<hi-2;x+=9)ctx.fillRect(x,y-.55,3,1.1);
      }
      // Transverse end beams.
      for(const y of [-39,-23,-8,8,23,39]){
        ctx.fillStyle='#19252b';ctx.fillRect(138.6,y-1.5,1.5,3);
        ctx.fillStyle='#d68657';ctx.fillRect(139.2,y-1.4,.5,2.8);
      }
    }
    ctx.restore();
  }
  function numberBoards(v:ReturnType<typeof view>) {
    if(v.scale<2.15 || current===2)return;
    const levels=current===0?[-20,-12.5,-5,2.5,10]:[-39,-23,-8,8,23,39];
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold 11px Consolas,monospace';
    const radius=Math.min(10,v.scale*3);
    const legs=paths[choice].legs;
    levels.forEach((y,i)=>{
      const pos=v.project({x:current===0?0:105,y});
      const active=current===0?legs.some(l=>l.line===(i===0?'lead':'track-'+(i+1)) &&
        l.from.pos.x<=0 && l.to.pos.x>=0):Math.abs(legs.at(-1)!.to.pos.y-y)<.01;
      ctx.beginPath();ctx.arc(pos.x,pos.y,radius,0,Math.PI*2);
      ctx.fillStyle=active?'#ff9e60':'#152733';
      ctx.strokeStyle=active?'#ffdaaf':'#79929f';ctx.lineWidth=1;
      ctx.fill();ctx.stroke();ctx.fillStyle=active?'#132331':'#e3ebef';
      ctx.fillText(String(i+1),pos.x,pos.y);
    });
  }
  function paint() {
    if (!visible || !initialized || !canvas.clientWidth || !canvas.clientHeight) return;
    const v=view(), path=paths[choice];
    const moving=Object.values(machines).some(m=>m.moving);
    const {dpr}=paintLayout(canvas,network,v,machines,true,true,false,moving || pointers.size>0);
    const points=path.points.map(v.project);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    yardFurniture(v);
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x,p.y);
    const width=Math.min(7,Math.max(v.scale*.11,v.w<550?1.75:2.75));
    ctx.strokeStyle='#fa772e44';ctx.lineWidth=width*3.4;ctx.stroke();
    ctx.strokeStyle=moving?'#f4ce90':'#ff8b42';
    ctx.lineWidth=width;
    if (moving)ctx.setLineDash([7,6]);
    ctx.stroke();ctx.setLineDash([]);
    let until=66;
    for (let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i],x=b.x-a.x,y=b.y-a.y,d=Math.hypot(x,y);
      if (d<.001) continue;
      while(until<d){
        ctx.save();ctx.translate(a.x+until*x/d,a.y+until*y/d);ctx.rotate(Math.atan2(y,x));
        ctx.fillStyle='#ffbe8b';ctx.beginPath();ctx.moveTo(5,0);ctx.lineTo(-5,-4);
        ctx.lineTo(-3,0);ctx.lineTo(-5,4);ctx.fill();ctx.restore();until+=114;
      }
      until-=d;
    }
    for(const [i,p] of [points[0],points.at(-1)!].entries()){
      ctx.beginPath();ctx.arc(p.x,p.y,v.w<550?9:12,0,Math.PI*2);
      ctx.fillStyle='#ff9b5f';ctx.fill();ctx.lineWidth=1;ctx.strokeStyle='#ffd2b5';ctx.stroke();
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#172833';
      ctx.font='bold 12px Consolas,monospace';ctx.fillText(i?'B':'A',p.x,p.y);
    }
    numberBoards(v);
    labels.hidden=zoom>1.35;
    if (!labels.hidden) spots[yards[current].id].forEach((spot,i)=>{
      const label=labels.children[i] as HTMLButtonElement;
      const p=v.project(spot);
      const x=Math.max(58,Math.min(v.w-58,p.x)), y=p.y+spot.offset*Math.min(96,v.h*.15);
      label.style.left=x+'px';label.style.top=y+'px';
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(x,y);ctx.lineWidth=1;
      ctx.strokeStyle='#bbcfd699';ctx.stroke();
      ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);ctx.fillStyle='#142530';ctx.fill();ctx.stroke();
    });
    ui('yardScale').textContent=v.scale.toFixed(1)+' px/m';
    ui('yardPercent').textContent=Math.round(zoom*100)+'%';
    ui('trackCue').textContent=moving?t('转换中','Switching'):t('进路','Route');
  }
  function advance(now:number){
    animation=0;
    if(!visible)return;
    for(const {node,nodeId} of network.devices) {
      advanceSwitch(machines[nodeId],node.routes!.length,Math.max(0,now-lastTime)/1000);
    }
    lastTime=now;paint();
    if(Object.values(machines).some(m=>m.moving))animation=requestAnimationFrame(advance);
  }
  function describe(){
    const station=yards[current], route=paths[choice];
    for(const [i,b] of Array.from(ui('yardRoutes').children).entries()) b.setAttribute('aria-pressed',String(i===choice));
    ui('tripName').textContent=pick(station.routes[choice].name);
    ui('tripStats').textContent=route.length.toFixed(1)+' m  ·  '+route.settings.size+t(' 处设备',' devices');
    ui('tripStats').title=t('按选中进路的中心线和转线导向线计算','Length along the route and its slip guides');
    ui('yardNote').textContent=pick(station.description);
  }
  function choose(index:number, instant=false){
    choice=index;
    cancelAnimationFrame(animation);
    for (const {node,nodeId} of network.devices){
      const target=paths[choice].settings.get(nodeId) ?? 0;
      if (instant || node.kind==='crossing' || matchMedia('(prefers-reduced-motion:reduce)').matches) {
        machines[nodeId]=createSwitch(node,target);
      } else driveSwitch(machines[nodeId],node.routes!.length,target);
    }
    describe();paint();
    lastTime=performance.now();animation=requestAnimationFrame(advance);
  }
  function cycle(on:boolean){
    clearInterval(timer);
    timer=on?window.setInterval(()=>choose((choice+1)%paths.length),3200):0;
    cycleLabel();
  }
  function cycleLabel(){
    ui('cycle').setAttribute('aria-pressed',String(!!timer));
    ui('cycle').textContent=timer?t('Ⅱ　暂停轮换','Ⅱ   Pause cycle'):t('▷　自动轮换','▷   Cycle routes');
  }
  function localize(){
    selectors.forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(current===i));
      b.querySelector('b')!.textContent=pick(yards[i].name);
      b.querySelector('small')!.textContent=pick(yards[i].role);
    });
    cycleLabel();
    if(!initialized)return;
    const station=yards[current];
    ui('yardName').textContent=pick(station.name);
    ui('yardRole').textContent='0'+(current+1)+' / 03   ·   '+pick(station.role);
    ui('yardStats').textContent=station.drawing.gauge+' mm   /   '+network.devices.length+
      t(' 处设备',' devices')+'   /   '+network.layout.edges.length+t(' 个区段',' sections');
    ui('pathCount').textContent=String(paths.length).padStart(2,'0');
    ui('yardHint').textContent=t('点击标注放大 · 拖动平移 · 双击复位','Select a callout to zoom · Drag to pan · Double-click to fit');
    ui('yardRoutes').replaceChildren();
    paths.forEach((path,i)=>{
      const b=document.createElement('button');
      b.innerHTML='<i>'+String(i+1).padStart(2,'0')+'</i><b>'+pick(station.routes[i].name)+'</b><span>'+path.length.toFixed(1)+' m</span>';
      b.onclick=()=>{cycle(false);choose(i);};
      ui('yardRoutes').append(b);
    });
    labels.replaceChildren();
    for (const spot of spots[station.id]){
      const b=document.createElement('button');
      b.textContent=pick(spot.name)+'  +';
      b.onclick=()=>{center={x:spot.x,y:spot.y};zoom=Math.min(35,Math.min(canvas.clientWidth/22,46)/view().base);paint();};
      labels.append(b);
    }
    describe();paint();
  }
  function select(index:number) {
    cycle(false);
    const station=yards[index];
    network=yardNetwork(station);
    paths=station.routes.map(route=>traceRoute(network,route));
    current=index;choice=0;
    machines=Object.fromEntries(network.devices.map(d=>[d.nodeId,createSwitch(d.node)]));
    initialized=true;
    localize();fit();choose(0,true);
  }
  function save(){
    return {version:1,units:'m',drawing:yards[current].drawing,
      switches:Object.fromEntries(Object.entries(machines).map(([id,sw])=>[id,targetIndex(sw)]))};
  }
  for(const [i,yard] of yards.entries()){
    const b=document.createElement('button');
    const box=extent(yard.drawing.lines);
    const shape=yard.drawing.lines.map(l=>'<polyline points="'+l.points.map(p=>p.x+','+p.y).join(' ')+'"/>').join('');
    const rect=[box.xmin-5,box.ymin-4,box.width+10,box.height+8].join(' ');
    b.innerHTML='<span><b></b><small></small></span><svg aria-hidden="true" viewBox="'+rect+'" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round">'+shape+'</svg>';
    b.onclick=()=>select(i);
    ui('yardList').append(b);selectors.push(b);
  }
  const pointers=new Map<number,Vec>();
  canvas.onpointerdown=e=>{
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    const last=pointers.get(e.pointerId);
    if(!last)return;
    const other=[...pointers.values()].find(p=>p!==last);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const d=view().delta(e.clientX-last.x,e.clientY-last.y);
    center.x-=d.x/pointers.size;center.y-=d.y/pointers.size;
    if (other) {
      const ratio=Math.hypot(e.clientX-other.x,e.clientY-other.y)/Math.max(1,Math.hypot(last.x-other.x,last.y-other.y));
      const rect=canvas.getBoundingClientRect();
      magnify(ratio,(e.clientX+other.x-rect.width)/2-rect.left,(e.clientY+other.y-rect.height)/2-rect.top);
    } else paint();
  };
  canvas.onlostpointercapture=e=>{ pointers.delete(e.pointerId);paint(); };
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();magnify(Math.exp(-Math.sign(e.deltaY)*.17),e.offsetX-canvas.clientWidth/2,e.offsetY-canvas.clientHeight/2);
  },{passive:false});
  canvas.ondblclick=fit;
  ui('yardMinus').onclick=()=>magnify(1/1.45);
  ui('yardPlus').onclick=()=>magnify(1.45);
  ui('yardFit').onclick=fit;
  ui('copyYard').onclick=()=>open(save());
  ui('cycle').onclick=()=>{if(!timer)choose((choice+1)%paths.length);cycle(!timer);};
  new ResizeObserver(paint).observe(canvas);
  return {
    canvas, fit, save, localize,
    svg(full:boolean) {
      const path=paths[choice];
      return exportTrackSvg(network.layout,{
        title:pick(yards[current].name), switches:machines,
        view:full?undefined:view(), route:full?undefined:path.points,
        routeMoving:Object.values(machines).some(s=>s.moving),
        platforms:!full && yards[current].id==='northbank'?
          platforms.map(([lo,hi,y])=>({x:lo,y:y-6.1,width:hi-lo,height:12.2})):undefined,
        labels:full?undefined:[{point:path.points[0],text:'A'},{point:path.points.at(-1)!,text:'B'}],
      });
    },
    id:()=>yards[current].id,
    show(on:boolean){
      visible=on;
      if (!on){cycle(false);cancelAnimationFrame(animation);return;}
      if(!initialized)select(0);
      else {lastTime=performance.now();advance(lastTime);}
    },
    open(id?:string){const i=yards.findIndex(y=>y.id===id);if(i>=0 && i!==current)select(i);},
  };
}
