import {
  diagnoseTrack, exportTrackSvg, buildDrawing, beginHandleEdit, editHandles, inferLayout, createSwitch, driveSwitch, advanceSwitch, targetIndex, type RoutePlan,
  type EditHandle, type Drawing, type DrawingState, type TrackDiagnostic, GeometryInputError, prepareDrawingFile,
  smoothStroke, closestLine, curveThrough, distance, junctionKey, CROSSING_KINDS,
  type Centerline, type CrossingKind, type Vec2, type SwitchRuntimeState,
} from '../src/index.js';
import { cases, passagePanel } from './passage.js';
import { diagnosticPanel, issueName, metric } from './diagnostics.js';
import { t, tr, diagnostic } from './lang.js';
import { grid, paintLayout } from './view.js';

type Snapshot = DrawingState & {selection?:string; center:Vec2; scale:number; fitted:boolean};
type Network = ReturnType<typeof buildDrawing>;
type Device = Network['devices'][number];
type Mode = 'edit' | 'line' | 'curve' | 'pen' | 'switch' | 'pan' | 'erase';
const tools: [Mode,string,string,string][] = [
  ['line','直线','M5 19L19 5M3 17h4v4H3zM17 3h4v4h-4z','点两端或拖出直线。从既有轨道上起笔画出分支，穿过它会生成交叉。'],
  ['curve','曲线','M3 20Q4 4 20 4M1 18h4v4H1zM18 2h4v4h-4z','先定两个端点，再点曲线经过的位置。移动鼠标可预览弧度。'],
  ['pen','手绘','M2 18C12 -4 11 24 22 5M2 21h20','按住拖动绘制中心线，松开后平滑轨迹。端点靠近线路时可吸附。'],
  ['switch','扳岔','M3 7h17l-4-4M21 17H4l4 4','点击道岔编号或岔心切换进路。选中交叉后可改变设备形式。'],
  ['pan','平移','M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3','按住拖动平移画布。滚轮缩放，双击恢复全图。其他工具也可按住空格拖动。'],
  ['erase','擦除','M3 14L14 3l7 7-11 11H8zM8 9l7 7M10 21h11','点击高亮中心线擦除整笔。误操作可按 Ctrl + Z 撤销。'],
];
const labels: Record<string,string> = {
  simple_turnout:'单开', curved_wye:'曲线分支', symmetric_wye:'对称双开', symmetric_three_way:'三开',
  diamond_crossing:'固定菱形', movable_point_diamond:'可动心轨', single_slip:'单式交分',
  double_slip_inside:'内置复式交分', double_slip_outside:'外置复式交分',
};
const pt = (x: number, y: number) => ({x, y});
function examples(): Drawing[] {
  const layout = (...strokes: Vec2[][]): Drawing => ({
    lines: strokes.map((points,i) => ({id: 'L' + (i+1), points})), gauge: 1435, crossings: {},
  });
  const line = (x: number, y: number, u: number, v: number) => [pt(x,y), pt(u,v)];
  return [
    layout(line(-45,1,45,1),line(-19,1,34,-11),line(-8,1,44,9)),
    layout(curveThrough(pt(-50,6),pt(0,-3),pt(50,6)),
      curveThrough(pt(0,-3),pt(27,-10),pt(50,-9))),
    layout(line(-53,0,53,0),line(-31,0,39,-14),line(-16,0,33,11),
      line(2,0,49,-8),line(16,0,52,6)),
    layout(line(-45,-7,45,7),line(-45,7,45,-7)),
    layout(line(0,-7,0,7),line(-8,.100536,8,-.100536)),
    layout(line(0,-7,0,7),line(-8,0,8,0)),
  ];
}
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id:string) => el<HTMLInputElement>(id);
const svg = (d:string) => '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';
function add(parent:string, name:string, action:()=>void) {
  const b = document.createElement('button');
  b.innerHTML = name;
  b.onclick = action;
  el(parent).append(b);
  return b;
}
function bounds(lines: Centerline[]) {
  let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity;
  for (const {points} of lines) for (const {x,y} of points) {
    x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y);
  }
  return {x0,x1,y0,y1};
}

export function createEditor(notice:(s:string)=>void) {
  const samples = examples();
  let documentState = samples[2];
  const back: Snapshot[] = [], forward: Snapshot[] = [];
  let mode: Mode = 'line';
  let net: Network | undefined;
  let problems: TrackDiagnostic[] = [];
  let focusedIssue=-1;
  const panel=diagnosticPanel(locateIssue);
  const passage=passagePanel(setRoute,p=>{
    input('showIssues').checked=true;
    fitted=false;center={...p};scale=Math.min(190,w()/4,(h()-130)/2.2);
    redraw();
  });
  let failure = '';
  let selected: Device | undefined;
  let switches: Record<string, SwitchRuntimeState> = {};
  const canvas = el<HTMLCanvasElement>('drawing'), overlay = el<HTMLCanvasElement>('overlay');
  const pen = overlay.getContext('2d')!;
  const type = el<HTMLSelectElement>('deviceType');
  const anchors: Vec2[] = [];
  let draft: Vec2[] = [], cursor: Vec2 | undefined, snapped = false;
  let active: {id: number; screen: Vec2; pan: boolean; start: Vec2} | undefined;
  let held = false, visible = false, initialized = false, fitted = true;
  let scale = 10, center = pt(0,0), lastFrame = 0, idCounter = 10;
  let animating = 0;
  const w = () => canvas.clientWidth, h = () => canvas.clientHeight;
  const screen = (p:Vec2) => pt(w()/2 + (p.x-center.x)*scale, h()/2 + (p.y-center.y)*scale);
  const world = (p:Vec2) => pt(center.x + (p.x-w()/2)/scale, center.y + (p.y-h()/2)/scale);
  const position = (e:MouseEvent) => {
    const box=overlay.getBoundingClientRect();
    return pt(e.clientX-box.left,e.clientY-box.top);
  };
  type Drag = {
    id: number;
    base: Drawing;
    before: Snapshot;
    baseNet?: Network;
    handle: EditHandle;
    offset: Vec2;
    preview: ReturnType<typeof beginHandleEdit>;
    start: Vec2;
    moved: boolean;
    last: Vec2;
    editingId?: string;
    routes: Map<string,number>;
    frame: number;
  };
  let handles: EditHandle[] = [];
  let drag: Drag | undefined;
  let hover: EditHandle | undefined;
  const tip = el('editTip');

  function hitHandle(pos: Vec2, radius: number) {
    let result: EditHandle | undefined;
    for (const handle of handles) {
      const d=distance(screen(handle.point),pos);
      if (d <= radius) { result=handle;radius=d; }
    }
    return result;
  }
  function paintHandles() {
    for (const h of handles) {
      if (h.kind!=='control') continue;
      const line=documentState.lines.find(l=>l.id===h.line)!;
      pen.setLineDash([4,4]);
      path(pen,[line.points[0],h.point,line.points.at(-1)!],'#f6b9ffbb',1.25);
      pen.setLineDash([]);
    }
    for (const h of handles) {
      const p=screen(h.point);
      const hot=h===hover || (!!drag && distance(h.point,drag.last)<1e-4);
      const r=hot?8:6;
      const color=h.kind==='control'?'#e89aff':h.kind==='node'?'#ff934f':'#72e2ed';
      if (hot) circle(pen,p,14,color+'25',color);
      pen.save();pen.translate(p.x,p.y);
      pen.lineWidth=2;pen.strokeStyle='#132331';pen.fillStyle=color;
      if(h.kind==='endpoint') circle(pen,pt(0,0),r,color,'#152532');
      else {
        if(h.kind==='node') pen.rotate(Math.PI/4);
        pen.fillRect(-r,-r,r*2,r*2);pen.strokeRect(-r,-r,r*2,r*2);
      }
      pen.fillStyle='#183142';pen.fillRect(-1.5,-1.5,3,3);
      pen.restore();
    }
    if (!drag && !hover) { tip.hidden=true;return; }
    const item=drag?.handle??hover!;
    const point=drag?.last??item.point;
    const name={node:'连接节点',endpoint:'轨道端点',control:'曲线控制点'}[item.kind];
    const rows=[tr(name)+'   '+point.x.toFixed(2)+', '+point.y.toFixed(2)+' m'];
    const ids=item.kind==='control'?[item.line]:item.lines;
    const nearby=net?.devices.filter(d=>d.lines.some(id=>ids.includes(id)))
      .sort((a,b)=>distance(a.node.pos,point)-distance(b.node.pos,point));
    const device=nearby?.[0];
    if (device) {
      rows.push(device.nodeId+'  '+tr(labels[device.kind])+'  '+device.angleDeg.toFixed(2)+'°');
      const neighbour=net!.devices.filter(d=>d!==device && d.lines.some(id=>device.lines.includes(id)))
        .sort((a,b)=>distance(a.node.pos,device.node.pos)-distance(b.node.pos,device.node.pos))[0];
      if(neighbour) rows.push(t('到 ','To ')+neighbour.nodeId+t('  直距 ','  distance ')+distance(neighbour.node.pos,device.node.pos).toFixed(2)+' m');
    }
    if (!net && drag) rows.push(tr('当前几何无效，松开将恢复'));
    if (drag && snapped) rows.push(tr('已吸附'));
    tip.textContent=rows.join('\n');tip.hidden=false;
    const p=screen(point), left=p.x+18, top=p.y-tip.offsetHeight-12;
    tip.style.left=Math.max(4,left+tip.offsetWidth>w()?p.x-tip.offsetWidth-18:left)+'px';
    tip.style.top=Math.max(4,Math.min(h()-tip.offsetHeight-4,top<0?p.y+18:top))+'px';
  }

  function startEdit(e: PointerEvent, pos: Vec2) {
    const marker=input('marksOn').checked ? net?.devices.find((d,i)=>distance(badge(d,i),pos)<17) : undefined;
    const handle=hitHandle(pos,e.pointerType==='touch'?22:13) ??
      (marker && handles.find(h=>h.kind==='node' && h.nodeId===marker.nodeId));
    if (!handle) return false;
    const q=world(pos);
    const routes=new Map(net?.devices.map(d=>[d.nodeId,targetIndex(switches[d.nodeId])]));
    const editingId=handle.kind==='node'?handle.nodeId:net?.devices.filter(d=>
      d.lines.some(id=>handle.kind==='control'?handle.line===id:handle.lines.includes(id)))
      .sort((a,b)=>distance(a.node.pos,handle.point)-distance(b.node.pos,handle.point))[0]?.nodeId;
    drag={id:e.pointerId,handle,before:snapshot(),base:documentState,baseNet:net,routes,editingId,
      offset:pt(handle.point.x-q.x,handle.point.y-q.y),last:handle.point,
      preview:beginHandleEdit(documentState.lines,handle),start:pos,moved:false,frame:0};
    hover=undefined;fitted=false;
    el('chosen').style.visibility='hidden';
    overlay.setPointerCapture(e.pointerId);
    overlay.style.cursor='grabbing';
    if (editingId) {
      selected=net?.devices.find(d=>d.nodeId===editingId);
      updateDevice();redraw();
    }
    drawPreview();return true;
  }

  function previewEdit(e: PointerEvent) {
    if(!drag)return;
    const pos=position(e);
    if (distance(pos,drag.start)<1 && !drag.moved) return;
    drag.moved=true;
    const q=world(pos);
    const radius=input('adsorb').checked && !e.altKey?Math.min(2.25,10/scale):0;
    const next=drag.preview(pt(q.x+drag.offset.x,q.y+drag.offset.y),radius,e.shiftKey);
    drag.last=next.point;snapped=next.snapped;
    documentState={...drag.base,lines:next.lines};
    rebuild(false,true);
  }

  function finishEdit(commit: boolean) {
    if(!drag)return;
    const gesture=drag;
    cancelAnimationFrame(gesture.frame);
    if (commit && gesture.moved && !net) notice(tr('未能生成轨道，已恢复拖动前的图纸'));
    const accept=commit && gesture.moved && net && distance(gesture.last,gesture.handle.point)>1e-6;
    if (accept) {
      pushHistory(gesture.before);
    } else documentState=gesture.base;
    drag=undefined;hover=undefined;tip.hidden=true;
    el('chosen').style.visibility='';
    overlay.style.cursor='default';
    if (gesture.moved && !accept) restore(gesture.before);
    if (commit && !gesture.moved && gesture.handle.kind==='node' && selected &&
        distance(screen(gesture.last),gesture.start)>17) toggle(selected);
    updateActions();redraw();
  }

  function locateIssue(i:number) {
    if (focusedIssue===i) { fit();return; }
    const d=problems[i];
    if(!d)return;
    input('showIssues').checked=true;
    focusedIssue=i;fitted=false;
    const next=net?.devices.find(device=>device.nodeId===d.nodeId);
    if(next)selected=next;
    const q=d.related??d.point;
    center=pt((d.point.x+q.x)/2,(d.point.y+q.y)/2);
    const span=d.code.includes('clearance')||d.code==='motion-conflict'?4:d.code==='missing-crossing'?32:14;
    scale=Math.max(.1,Math.min(190,w()/Math.max(span,Math.abs(d.point.x-q.x)+4),
      (h()-160)/Math.max(span*.55,Math.abs(d.point.y-q.y)+4)));
    updateDevice();redraw();
  }
  function fit() {
    focusedIssue=-1;
    fitted=true;
    const controls=mode==='edit'?handles.filter(h=>h.kind==='control').map(h=>h.point):[];
    const b = bounds([...documentState.lines,{id:'controls',points:controls}]);
    if (documentState.lines.length) {
      center = pt((b.x0+b.x1)/2,(b.y0+b.y1)/2);
      scale = Math.max(.1,Math.min(55,(w()-68)/Math.max(1,b.x1-b.x0),(h()-206)/Math.max(1,b.y1-b.y0)));
      // Reserve the route card's height so every handle remains reachable.
      if (net?.devices.length && (b.y1-b.y0)*scale>h()-295) center.y+=39/scale;
    } else { center=pt(0,0); scale=Math.max(3,w()/95); }
    redraw();
  }
  function snap(p: Vec2, skip=false) {
    snapped=false;
    if (!input('adsorb').checked || skip) return p;
    const radius = Math.min(2.25,12/scale);
    const candidates = net?.layout.nodes.map(n=>n.pos) ?? documentState.lines.flatMap(l=>[l.points[0],l.points.at(-1)!]);
    const nearest = candidates.filter(q=>distance(p,q)<radius).sort((a,b)=>distance(p,a)-distance(p,b))[0];
    const point = nearest ?? closestLine(p,documentState.lines,radius)?.point;
    snapped = !!point;
    return point ?? p;
  }
  function resetGesture() {
    if (drag) finishEdit(false);
    hover=undefined;tip.hidden=true;
    active=undefined; cursor=undefined; draft=[]; anchors.length=0; snapped=false;
    updateActions();
  }
  function cancel() {
    resetGesture();
    drawPreview();
  }
  function updateActions() {
    el<HTMLButtonElement>('undo').disabled = !back.length && !anchors.length && !active;
    el<HTMLButtonElement>('redo').disabled = !forward.length;
  }
  function targets(): Record<string,number> {
    return Object.fromEntries(Object.entries(switches).map(([k,sw])=>[k,targetIndex(sw)]));
  }
  function snapshot(): Snapshot {
    // Drawing edits replace arrays. Only the animated devices and camera are
    // mutable, so record their values without retaining the compiled geometry.
    return { drawing:documentState, switches:targets(), selection:selected?.nodeId,
      center:{...center}, scale, fitted };
  }
  function pushHistory(entry:Snapshot) {
    back.push(entry);
    if(back.length>100)back.shift();
    forward.length=0;
  }
  function remember(next: Drawing, refit=false) {
    pushHistory(snapshot());
    documentState=next;
    rebuild(refit);
  }
  function restore(entry:Snapshot) {
    documentState=entry.drawing;
    center={...entry.center};scale=entry.scale;fitted=entry.fitted;
    rebuild(false,false,entry);
  }
  function undo() {
    if(drag){finishEdit(false);return;}
    if (anchors.length || active) { cancel(); return; }
    if(back.length){forward.push(snapshot());restore(back.pop()!);}
  }
  function redo() {
    if (drag || anchors.length || active) { cancel(); return; }
    if(forward.length){back.push(snapshot());restore(forward.pop()!);}
  }
  function rebuild(refit=false, live=false, state?: DrawingState & {selection?:string; network?:Network}) {
    const previous = new Map(net?.devices.map(d=>[junctionKey(d.node.pos), {
      kind:d.kind, route:targetIndex(switches[d.nodeId]),
    }]));
    const was = selected && junctionKey(selected.node.pos);
    // On undo or import, documentState already refers to the new layout.
    // Do not render until its own handles have replaced the previous ones.
    if (!live) {
      focusedIssue=-1;
      resetGesture();
      cancelAnimationFrame(animating); animating=0;
    }
    switches={}; selected=undefined;
    input('width').value=String(documentState.gauge);
    failure='';
    try {
      // A crossing's equipment follows the same pair of strokes when it moves.
      if (live && drag?.baseNet && Object.keys(drag.base.crossings).length) {
        const fresh = inferLayout(documentState.lines);
        const choices: Drawing['crossings'] = {};
        const used=new Set<string>();
        for (const old of drag.baseNet.devices) {
          const kind=drag.base.crossings[junctionKey(old.node.pos)];
          if (!kind) continue;
          const options=fresh.junctions.filter(j=>!used.has(j.nodeId) && j.kind==='diamond_crossing' &&
            j.lines.length===old.lines.length && j.lines.every(x=>old.lines.includes(x)));
          const candidates=options.map(j=>fresh.layout.nodes.find(n=>n.id===j.nodeId)!);
          const node=candidates.sort((a,b)=>distance(a.pos,old.node.pos)-distance(b.pos,old.node.pos))[0];
          if (node){ choices[junctionKey(node.pos)]=kind;used.add(node.id); }
        }
        documentState={...documentState,crossings:choices};
      }
      net = state?.network ?? buildDrawing(documentState.lines, {
        gauge: documentState.gauge/1000, crossings: documentState.crossings,
      });
      problems = diagnoseTrack(net,{routes:'none'}).diagnostics;
    } catch (err) {
      if (!(err instanceof Error)) throw err;
      net = undefined;
      failure=err.message;
      problems=err instanceof GeometryInputError?[err.diagnostic]:[];
    }
    if (net && Object.keys(documentState.crossings).length) {
      // Erasing a line can remove an old intersection. Do not export orphaned overrides.
      const valid=new Set(net.devices.filter(d=>CROSSING_KINDS.some(k=>k===d.kind)).map(d=>junctionKey(d.node.pos)));
      const entries=Object.entries(documentState.crossings);
      if (entries.some(([key])=>!valid.has(key))) {
        documentState={...documentState,crossings:Object.fromEntries(entries.filter(([key])=>valid.has(key)))};
      }
    }
    handles=editHandles(documentState.lines,net?.layout.nodes);
    for (const d of net?.devices ?? []) {
      const prev = previous.get(junctionKey(d.node.pos));
      const saved=state ? state.switches[d.nodeId] ?? 0 :
        drag?.routes.get(d.nodeId) ?? (prev?.kind===d.kind?prev.route:0);
      switches[d.nodeId]=createSwitch(d.node,saved < d.node.routes!.length ? saved : 0);
    }
    selected=net?.devices.find(d=>d.nodeId===state?.selection)
      ?? net?.devices.find(d=>d.nodeId===drag?.editingId)
      ?? net?.devices.filter(d=>!previous.has(junctionKey(d.node.pos))).at(-1)
      ?? net?.devices.find(d=>junctionKey(d.node.pos)===was) ?? net?.devices.at(-1);
    inventory();
    if (refit) fit(); else redraw();
  }
  function inventory() {
    el('results').replaceChildren();
    for (const d of net?.devices ?? []) {
      const button = add('results','<b>'+d.nodeId+'</b>'+tr(labels[d.kind])+'<span>'+d.angleDeg.toFixed(2)+'°</span>',()=>{
        selected=d; fitted=false; center={...d.node.pos}; scale=Math.max(scale, Math.min(w()/30,34)); updateDevice(); redraw();
      });
      button.dataset.node=d.nodeId;
    }
    const n=documentState.lines.length;
    el('summary').textContent = n+t(' 笔 · ',n===1?' line · ':' lines · ')+(net ? net.devices.length+t(' 处',' found') : t('待调整','Check layout'));
    panel.update(problems, failure && !problems.length ? failure : '');
    el('empty').hidden=!!documentState.lines.length;
    updateDevice();
  }
  function updateDevice() {
    passage.update(net,selected?.nodeId,targets());
    el('chosen').hidden=!selected;
    for (const b of el('results').querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.dataset.node===selected?.nodeId));
    el('routesDraw').replaceChildren();
    const d=selected;
    if (!d) return;
    const sw=switches[d.nodeId];
    type.hidden=!CROSSING_KINDS.some(k=>k===d.kind);
    type.value=d.kind;
    el('deviceName').textContent=d.nodeId+(type.hidden?' · '+tr(labels[d.kind]):'');
    el('deviceSize').textContent=d.angleDeg.toFixed(2)+'° · '+d.crossings.length+t(' 处辙叉',d.crossings.length===1?' frog':' frogs');
    for (const r of d.node.routes!) {
      const b=add('routesDraw',r.edgePair.map(s=>s.slice(1)).join(' → '),()=>toggle(d,r.index));
      b.title=t('高亮 ','Highlight ')+r.edgePair.join(' → ');
      b.setAttribute('aria-pressed',String(targetIndex(sw)===r.index));
    }
  }
  function toggle(d: Device, index?:number) {
    const sw=switches[d.nodeId], count=d.node.routes!.length;
    const next=index??(targetIndex(sw)+1)%count;
    if (next===targetIndex(sw)) return;
    pushHistory(snapshot());
    updateActions();
    selected=d;
    driveSwitch(sw,count,next);
    if (d.node.kind==='crossing' || matchMedia('(prefers-reduced-motion:reduce)').matches) advanceSwitch(sw,count,1);
    updateDevice();
    if (!animating) {
      lastFrame=performance.now();
      animating=requestAnimationFrame(animate);
    }
  }
  function animate(time:number) {
    animating=0;
    let more=false;
    for (const d of net?.devices??[]) {
      const sw=switches[d.nodeId];
      advanceSwitch(sw,d.node.routes!.length,Math.max(0,time-lastFrame)/1000);
      if (sw.moving) more=true;
    }
    lastFrame=time; redraw();
    if (more) animating=requestAnimationFrame(animate);
  }
  function setRoute(plan:RoutePlan) {
    if(!net)return;
    const changes=net.devices.filter(d=>plan.settings[d.nodeId]!=null &&
      targetIndex(switches[d.nodeId])!==plan.settings[d.nodeId]);
    if(!changes.length)return;
    pushHistory(snapshot());updateActions();
    for(const d of changes){
      const sw=switches[d.nodeId],count=d.node.routes!.length;
      driveSwitch(sw,count,plan.settings[d.nodeId]);
      if(d.node.kind==='crossing'||matchMedia('(prefers-reduced-motion:reduce)').matches)advanceSwitch(sw,count,1);
    }
    updateDevice();
    if(!animating){lastFrame=performance.now();animating=requestAnimationFrame(animate);}
  }
  function routePoints(){
    const plan=passage.plan;
    if(!plan || Object.keys(plan.settings).some(id=>switches[id].moving))return;
    return plan.points;
  }
  function route(ctx:CanvasRenderingContext2D) {
    const points=routePoints();
    if(!points)return;
    ctx.strokeStyle='#ff9253';ctx.lineWidth=Math.max(.08,2.6/scale);ctx.lineJoin='round';
    ctx.beginPath();for(const p of points) ctx.lineTo(p.x,p.y);ctx.stroke();
  }
  function path(ctx:CanvasRenderingContext2D, points:Vec2[], color:string, width:number) {
    ctx.beginPath(); ctx.strokeStyle=color;ctx.lineWidth=width;
    for (const p of points) { const q=screen(p);ctx.lineTo(q.x,q.y); }
    ctx.stroke();
  }
  function circle(ctx:CanvasRenderingContext2D,p:Vec2,r:number,fill:string,stroke:string) {
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);
    ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=1.4;ctx.stroke();
  }
  const badge=(d:Device,i:number)=>{
    const p=screen(d.node.pos);
    if (d.node.kind==='crossing') {
      const r=Math.min(135,Math.max(41,scale*1.5));
      return pt(p.x+r,p.y-r);
    }
    return pt(p.x,p.y+(i%2===0?-43:43));
  };
  function drawLabels(ctx: CanvasRenderingContext2D) {
    if (!input('marksOn').checked || !net) return;
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 12px Consolas, monospace';
    // Suppress inline edge numbers when they would cover adjacent tracks.
    if (selected && scale >= 5 && mode!=='edit') {
      const ids = new Set(selected.node.routes!.flatMap(r=>r.edgePair));
      for (const id of ids) {
        const comp=net.compiled[id];
        const pts=comp.edge.fromNodeId===selected.nodeId?comp.samples:[...comp.samples].reverse();
        const length=Math.min(comp.length * .72,Math.max(75/scale,Math.min(comp.length*.55,175/scale)));
        const target=pts.find(p=>distance(p,selected!.node.pos)>=length)??pts.at(-1)!;
        const t=length/distance(target,selected.node.pos);
        const p=screen(pt(selected.node.pos.x*(1-t)+t*target.x,selected.node.pos.y*(1-t)+t*target.y));
        circle(ctx,p,10,'#172934','#a8bbc8');ctx.fillStyle='#e8f1f6';ctx.fillText(id.slice(1),p.x,p.y);
      }
    }
    net.devices.forEach((d,i)=>{
      const p=screen(d.node.pos), q=badge(d,i), focus=selected===d;
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);
      ctx.lineWidth=1;ctx.strokeStyle='#a6c2cc';ctx.stroke();
      circle(ctx,p,3,'#182a37','#f8e8d8');
      circle(ctx,q,15,focus?'#ff9251':'#172837',focus?'#ffc09c':'#acc3cf');
      ctx.fillStyle=focus?'#132332':'#f0f6fb';ctx.fillText(d.nodeId,q.x,q.y);
    });
    ctx.restore();
  }
  function redraw() {
    if (!visible || !w() || !h()) return;
    const view={ w:w(),h:h(),scale,origin:screen(pt(0,0)),angle:0 };
    const ctx=canvas.getContext('2d')!;
    if(net) {
      const {dpr}=paintLayout(canvas,net,view,switches,input('tiesOn').checked,true,false,!!drag);
      if (selected) route(ctx);
      ctx.setTransform(dpr,0,0,dpr,0,0);
    } else {
      canvas.width=w()*2;canvas.height=h()*2;ctx.setTransform(2,0,0,2,0,0);
      grid(ctx,view,true);
    }
    if (!net || input('axes').checked) {
      ctx.setLineDash(net?[6,6]:[]);
      for(const l of documentState.lines) path(ctx,l.points,net?'#86e6eeab':'#ffb184',net?1.25:2);
      ctx.setLineDash([]);
      for(const l of documentState.lines) for (const p of [l.points[0],l.points.at(-1)!]) {
        circle(ctx,screen(p),3.5,'#142734','#8ae5e3');
      }
    }
    if(input('showIssues').checked)passage.paint(ctx,screen,scale);
    drawLabels(ctx);
    panel.paint(ctx,screen,scale,w(),h(),input('showIssues').checked,focusedIssue,!!drag);
    el('scale').textContent=scale.toFixed(1)+' px/m';
    const length=10**Math.floor(Math.log10(95/scale));
    const unit=[5,2,1].map(m=>length*m).find(s=>s*scale<=95)!;
    el('bar').textContent=Number(unit.toPrecision(2))+' m';el('bar').style.width=unit*scale+'px';
    drawPreview();
  }
  function zoom(k:number, focus=pt(w()/2,h()/2)) {
    fitted=false;
    const old=world(focus);
    scale=Math.max(.1,Math.min(340,scale*k));
    const now=world(focus); center=pt(center.x+old.x-now.x,center.y+old.y-now.y);
    redraw();
  }
  function previewPoints() {
    if (!cursor) return [];
    if (mode==='pen') return draft;
    if (mode==='curve' && anchors.length===2) return curveThrough(anchors[0],cursor,anchors[1]);
    if (anchors.length) return [anchors[0],cursor];
    return [];
  }
  function drawPreview() {
    if (!visible) return;
    if (overlay.width!==w()*2 || overlay.height!==h()*2) {
      overlay.width=w()*2;overlay.height=h()*2;
    }
    pen.setTransform(2,0,0,2,0,0);pen.clearRect(0,0,w(),h());
    el('coords').textContent=tr(mode==='curve' && anchors.length===2?'移动并点击确定弧度 · Esc 取消':
      anchors.length ? '选择终点 · Esc 取消' : '滚轮缩放 · 空格拖动');
    el('empty').hidden=!!documentState.lines.length || !!anchors.length || !!active;
    if (mode==='edit') {
      el('coords').textContent=tr(drag?'拖动调整 · Esc 取消':'拖动标记编辑 · 拖动空白平移');
      paintHandles();
      return;
    }
    if (!cursor) return;
    const point=screen(cursor);
    if (mode==='erase') {
      const hit=closestLine(cursor,documentState.lines,13/scale);
      if (hit) path(pen,documentState.lines.find(l=>l.id===hit.id)!.points,'#fe6757',4);
      return;
    }
    if (mode==='pan' || mode==='switch' || active?.pan) return;
    const points=previewPoints();
    if (points.length>1) {
      path(pen,points,'#80e8fd35',Math.max(5,documentState.gauge*scale/1000));
      path(pen,points,'#92f1ff',2);
      const len=points.reduce((s,p,i)=>i?s+distance(p,points[i-1]):0,0);
      const a=points[0],b=points.at(-1)!;
      const angle=Math.atan2(a.y-b.y,b.x-a.x)*180/Math.PI;
      const text=len.toFixed(2)+' m  /  '+angle.toFixed(1)+'°';
      pen.font='12px Consolas,monospace';const box=pen.measureText(text).width+18;
      const x=Math.max(0,Math.min(w()-box,point.x+14)), y=Math.max(24,point.y-12);
      pen.fillStyle='#10202ae8';pen.fillRect(x,y-19,box,25);pen.fillStyle='#b5f6f9';pen.fillText(text,x+9,y-2);
    }
    for (const a of anchors) circle(pen,screen(a),5,'#ee7844','white');
    circle(pen,point,snapped?8:4,snapped?'#ec783780':'#162735',snapped?'#ffc097':'#9de8ef');
  }
  function commit(points: Vec2[]) {
    if (points.length<2 || distance(points[0],points.at(-1)!)<.3) {
      notice(tr('端点太近，请拉开至少 0.3 米'));cancel();return;
    }
    let id: string;
    do { id='L'+(++idCounter); } while (documentState.lines.some(l=>l.id===id));
    fitted=false;
    remember({...documentState,lines:[...documentState.lines,{id,points}]});
  }
  const penButtons=tools.map(([key,label,d])=>add('pens',svg(d)+label,()=>tool(key)));
  el('editTool').onclick=()=>tool('edit');
  function tool(next:Mode) {
    if (drag) finishEdit(false);
    mode=next;cancel();
    overlay.style.cursor=mode==='pan'?'grab':mode==='switch'?'pointer':'crosshair';
    penButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(tools[i][0]===mode)));
    el('editTool').setAttribute('aria-pressed',String(mode==='edit'));
    el('key').hidden=mode!=='edit';
    if (mode==='edit') overlay.style.cursor='default';
    instructions();
    if(initialized && net) redraw();
  }
  function instructions() {
    el('instruction').textContent=tr(mode==='edit'
      ? '拖动标记调整。按 Shift 沿干线滑动节点，Alt 取消吸附。Esc 取消本次拖动。'
      : tools.find(t=>t[0]===mode)![3]);
  }
  function pointed(e:PointerEvent) {
    const p=world(position(e));
    return snap(p, e.altKey || mode==='erase' || mode==='switch' || mode==='pan' ||
      anchors.length===2 || (mode==='pen' && !!active && e.type==='pointermove'));
  }
  overlay.onpointerdown=e=>{
    if (active || drag) return;
    const pos=position(e);
    let pan=mode==='pan'||held||e.button===1||e.button===2;
    if (mode==='edit' && !pan) {
      if (startEdit(e,pos)) return;
      pan=!net?.devices.some((d,i)=>input('marksOn').checked && distance(badge(d,i),pos)<17);
    }
    cursor=pointed(e);
    if (!pan) {
      const target=net?.devices.find((d,i)=>
        (input('marksOn').checked && distance(badge(d,i),pos)<17) ||
        (mode==='switch' && distance(screen(d.node.pos),pos)<25));
      if (target && !anchors.length && mode!=='erase') {toggle(target);return;}
      if (mode==='switch') {notice(tr('点击岔心或圆形编号切换进路'));return;}
      if (mode==='erase') {
        const hit=closestLine(cursor,documentState.lines,13/scale);
        if (hit) remember({...documentState,lines:documentState.lines.filter(l=>l.id!==hit.id)});
        return;
      }
      if(mode==='pen') draft=[cursor];
    }
    active={id:e.pointerId,screen:pos,pan,start:cursor};
    overlay.setPointerCapture(e.pointerId);
    if (pan) overlay.style.cursor='grabbing';
    drawPreview();
  };
  overlay.onpointermove=e=>{
    const pos=position(e);
    if (drag) {
      if (drag.id !== e.pointerId) return;
      cancelAnimationFrame(drag.frame);
      drag.frame=requestAnimationFrame(()=>previewEdit(e));
      return;
    }
    if(active && e.pointerId!==active.id)return;
    if(active?.pan){
      fitted=false;
      center.x-=(pos.x-active.screen.x)/scale;center.y-=(pos.y-active.screen.y)/scale;
      active.screen=pos;redraw();return;
    }
    if(mode==='edit') {
      hover=hitHandle(pos,13);
      overlay.style.cursor=hover?'grab':'default';
      drawPreview();return;
    }
    cursor=pointed(e);
    if(active && mode==='pen' && distance(cursor,draft.at(-1)!)*scale>=3)draft.push(cursor);
    if(active && (mode==='line'||mode==='curve') && !anchors.length && distance(pos,active.screen)>4) {
      anchors.push(active.start);
    }
    drawPreview();
  };
  overlay.onpointerup=e=>{
    if(drag && e.pointerId===drag.id) {
      cancelAnimationFrame(drag.frame);
      previewEdit(e);finishEdit(true);return;
    }
    if(!active||active.id!==e.pointerId)return;
    const was=active;
    active=undefined;
    if(was.pan){overlay.style.cursor=mode==='edit'?'default':mode==='pan'?'grab':mode==='switch'?'pointer':'crosshair';return;}
    cursor=pointed(e);
    if(mode==='pen') {
      const points=smoothStroke([...draft,cursor],Math.max(.035,1.7/scale));
      commit(points);return;
    }
    if(!anchors.length && distance(was.screen,position(e))>4)anchors.push(was.start);
    if(!anchors.length) anchors.push(cursor);
    else if(mode==='curve' && anchors.length===1) {
      if(distance(anchors[0],cursor)<.3){notice(tr('请先确定两个不同端点'));return;}
      anchors.push(cursor);cursor=undefined;
    } else {
      commit(mode==='curve'?curveThrough(anchors[0],cursor,anchors[1]):[anchors[0],cursor]);
      return;
    }
    updateActions();drawPreview();
  };
  overlay.onpointercancel=cancel;
  overlay.onpointerleave=()=>{if (!active && !drag) {cursor=undefined;hover=undefined;drawPreview();}};
  overlay.onlostpointercapture=e=>{if (drag?.id===e.pointerId) finishEdit(false);};
  overlay.oncontextmenu=e=>e.preventDefault();
  overlay.ondblclick=()=>{if(mode==='pan')fit();};
  overlay.addEventListener('wheel',e=>{
    e.preventDefault();if(drag)return;zoom(Math.exp(-Math.sign(e.deltaY)*.19),position(e));cursor=world(position(e));drawPreview();
  },{passive:false});
  el('undo').onclick=undo; el('redo').onclick=redo;
  el('undo').innerHTML=svg('M9 5l-5 5 5 5M4 10h10a5 5 0 0 1 0 10H8');
  el('redo').innerHTML=svg('M15 5l5 5-5 5M20 10H10a5 5 0 0 0 0 10h6');
  el('home').innerHTML=svg('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5');
  el('home').onclick=fit;
  el('in').onclick=()=>zoom(1.4);el('out').onclick=()=>zoom(1/1.4);
  el('blank').onclick=()=>{tool('line');remember({...documentState,lines:[],crossings:{}},true);};
  for(const id of ['marksOn','tiesOn','axes','showIssues'])el(id).onchange=redraw;
  input('width').onchange=()=>{
    const field=input('width');
    if (!field.value || !field.checkValidity()) {notice(tr('轨距范围为 900–1700 mm'));field.value=String(documentState.gauge);return;}
    remember({...documentState,gauge:field.valueAsNumber});
  };
  for(const k of CROSSING_KINDS)type.add(new Option(tr(labels[k]),k));
  type.onchange=()=>{
    if(!selected)return;
    remember({...documentState,crossings:{...documentState.crossings,[junctionKey(selected.node.pos)]:type.value as CrossingKind}});
  };
  const spacings=[9,16,24];
  function tandem(spacing:number) {
    tool('edit');
    input('showIssues').checked=true;
    const ready=prepareDrawingFile(cases[spacings.indexOf(spacing)]);
    const pair=ready.network.detail.turnoutPairs[0];
    ready.switches[pair.first]=1;
    loadDrawing(ready);
    selected=net!.devices.find(d=>d.nodeId===pair.first);
    const first=selected!.node.pos,second=net!.devices.find(d=>d.nodeId===pair.second)!.node.pos;
    fitted=false;
    scale=Math.max(1,Math.min(w()/(spacing+13),(h()-150)/5.8,90));
    center=pt((first.x+second.x)/2+3,first.y+.4);
    updateDevice();redraw();
  }
  el('tandemCases').querySelectorAll('button').forEach((button,i)=>button.onclick=()=>tandem(spacings[i]));
  function tryIssues() {
    tool('edit');
    input('showIssues').checked=true;
    const lines=[[-55,0,55,0],[-38,0,-13,-16],[-10,0,30,-6],[-1,0,39,6],[30,0,49,-.9]]
      .map(([x,y,u,v],i)=>({id:'probe'+i,points:[pt(x,y),pt(u,v)]}));
    remember({lines,gauge:1435,crossings:{}},true);
  }
  el('tryIssues').onclick=tryIssues;
  const caseNames=['非标角度','曲线分支','密集咽喉','交叉','近直角 89.28°','直角 90°'];
  samples.forEach((s,i)=>{
    const paths=s.lines.map(l=>'<polyline points="'+l.points.map(p=>p.x+','+p.y).join(' ')+'"/>').join('');
    const viewBox=i>=4?'-10 -9 20 18':'-55 -18 110 36';
    add('cases','<svg viewBox="'+viewBox+'"' + ' fill="none" stroke="currentColor" stroke-width="'+(i>=4?1.5:3.5)+'">'+paths+'</svg>'+
      caseNames[i],()=>{tool(mode==='edit'||i>=4?'edit':'line');remember(s,true);});
  });
  document.addEventListener('keydown',e=>{
    if (!visible || (e.target as HTMLElement).matches('input,select'))return;
    if(e.key==='Escape')cancel();
    if(e.code==='KeyE' && !e.ctrlKey && !e.metaKey && !e.altKey) tool('edit');
    if(e.code==='Space'){e.preventDefault();held=true;}
    if(e.ctrlKey||e.metaKey) {
      if(e.key.toLowerCase()==='z') {e.preventDefault();if(e.shiftKey)redo();else undo();}
      if(e.key.toLowerCase()==='y') {e.preventDefault();redo();}
    }
  });
  window.addEventListener('keyup',e=>{if(e.code==='Space')held=false;});
  window.addEventListener('blur',()=>{held=false;});
  el('loadDrawing').onclick=()=>input('openFile').click();
  function loadDrawing(ready:ReturnType<typeof prepareDrawingFile>) {
    // The preview has passed schema, topology and route checks. Only now
    // touch the history or selection in the current document.
    if(drag)finishEdit(false);
    pushHistory(snapshot());
    documentState=ready.drawing;
    rebuild(true,false,ready);
  }
  let importSequence=0;
  input('openFile').onchange=async()=>{
    const file=input('openFile').files?.[0];
    if(!file)return;
    const ticket=++importSequence;
    try {
      const source=await file.text();
      if(ticket!==importSequence)return;
      const ready=prepareDrawingFile(JSON.parse(source));
      loadDrawing(ready);
    } catch(err) {
      if(ticket===importSequence) {
        const reason=err instanceof SyntaxError ? t('JSON 格式有误','Invalid JSON') :
          diagnostic(err instanceof Error?err.message:String(err));
        notice(t('导入失败 · ','Import failed · ')+reason);
      }
    } finally {
      if(ticket===importSequence)input('openFile').value='';
    }
  };
  new ResizeObserver(()=>{if(visible) { if(fitted) fit(); else redraw(); }}).observe(canvas);
  return {
    canvas,
    vector(full:boolean) {
      if (!net || !net.layout.edges.length) throw new Error(t('请先生成有效轨道','Draw a valid track first'));
      return exportTrackSvg(net.layout,{
        switches,title:t('Railform · 自由绘制','Railform · Editor'),
        view:full?undefined:{w:w(),h:h(),scale,origin:screen(pt(0,0)),angle:0},
        route:!full && selected ? routePoints() : undefined,
        sleepers:full||input('tiesOn').checked,
        centerlines:!full && input('axes').checked,
        labels:!full && input('marksOn').checked ? net.devices.map((d,i)=>({
          text:d.nodeId, point:world(badge(d,i)),
        })):undefined,
        diagnostics:!full && input('showIssues').checked ? problems.map(d=>({...d,message:diagnostic(d.message),caption:issueName(d)+'  '+metric(d)})):undefined,
      });
    },
    localize(){
      penButtons.forEach((b,i)=>{b.lastChild!.nodeValue=tr(tools[i][1]);});
      el('cases').querySelectorAll('button').forEach((b,i)=>{b.lastChild!.nodeValue=tr(caseNames[i]);});
      for (const opt of type.options) opt.text=tr(labels[opt.value]);
      instructions();
      if(initialized) { inventory();redraw(); }
    },
    openYard(data:{drawing:Drawing; switches:Record<string,number>}) {
      tool('edit');
      loadDrawing(prepareDrawingFile({version:1, units:'m', ...data}));
      notice(t('已复制到编辑器，撤销可恢复上一张图纸','Copied to the editor. Undo restores the previous drawing.'));
    },
    show(on:boolean) {
      visible=on;held=false;
      if(!on){cancel();return;}
      if(!initialized){initialized=true;tool('line');rebuild(true);}
      else redraw();
    },
    tryIssues,tandem,
    demo(square:boolean) {
      tool('edit');
      if(square) remember(samples[4],true);
      else fit();
    },
    reset(){tool('line');fit();},
    save(){
      return {version:1,units:'m',drawing:documentState,layout:net?.layout,detail:net?.detail,
        switches:targets()};
    },
  };
}
