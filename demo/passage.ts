import { deviceRoute, pairRoutes, diagnoseTrack, type RoutePlan, type Vec2, type buildDrawing } from '../src/index.js';
import { t } from './lang.js';
import nine from '../examples/tandem-9m.json' with {type:'json'};
import sixteen from '../examples/tandem-16m.json' with {type:'json'};
import twentyFour from '../examples/tandem-24m.json' with {type:'json'};

export const cases=[nine,sixteen,twentyFour];
type Network=ReturnType<typeof buildDrawing>;
const el=(id:string)=>document.getElementById(id)!;
const kindName={
  motion:['部件干涉','Clash'],
  flange:['轮缘槽受阻','Flangeway blocked'],
  support:['轮面缺少支撑','Missing tread support'],
  space:['辙叉空间不足','No room for frog'],
} as const;

export function passagePanel(drive:(plan:RoutePlan)=>void,zoom:(p:Vec2)=>void) {
  let active:RoutePlan|undefined;
  let pins:{p:Vec2;bad:boolean}[]=[];
  let lines:Vec2[][]=[];
  function update(n:Network|undefined,node:string|undefined,targets:Record<string,number>){
    active=undefined;pins=[];lines=[];
    const box=el('passage'), routes=el('passageRoutes'), spots=el('passageSpots');
    routes.replaceChildren();spots.replaceChildren();
    box.hidden=!n || !node;
    if(!n || !node)return;
    const d=n.devices.find(v=>v.nodeId===node)!;
    const pairs=n.detail.turnoutPairs.filter(p=>p.first===node || p.second===node);
    const pair=pairs.find(p=>p.kind==='conflict')??pairs.find(p=>p.kind==='tandem')??pairs[0];
    const plans=pair?pairRoutes(n,pair):d.node.routes!.map(r=>deviceRoute(n,node,r.index));
    const current=pair?(targets[pair.first]===1?0:targets[pair.second]===1?2:1):targets[node];
    const status=el('pairStatus');
    status.dataset.kind=pair?.kind??'single';
    const title=pair?.kind==='tandem'?t('异向三开','Tandem'):
      pair?.kind==='conflict'?t('布置冲突','Conflict'):t('独立单开','Separate');
    status.textContent=pair?title+' · '+pair.first+' / '+pair.second+' · '+pair.spacingM.toFixed(2)+' m':
      node+' · '+t('逐条检查','Route checks');
    const name=[t('第一支线','Branch 1'),t('直行','Through'),t('第二支线','Branch 2')];
    routes.classList.toggle('triple',plans.length===3);
    const results=diagnoseTrack(n,{routes:plans,settings:targets}).routes;
    plans.forEach((plan,i)=>{
      const report=results[i];
      const b=document.createElement('button');
      b.type='button';
      const label=document.createElement('span');
      label.textContent=pair?name[i]:plan.edges.join(' → ');
      const value=document.createElement('strong');
      const problem=report.issues.find(v=>v.kind==='flange')??report.issues[0];
      value.textContent=problem?t(kindName[problem.kind][0],kindName[problem.kind][1]):t('通过','Clear');
      b.dataset.clear=String(report.clear);
      b.setAttribute('aria-pressed',String(i===current));
      b.title=plan.edges.join(' → ')+' · '+report.samples+t(' 个采样点',' samples');
      b.onclick=()=>drive(plan);
      b.append(label,value);routes.append(b);
    });
    active=plans[current];
    function mark(p:Vec2,label:string,bad:boolean,local=true){
      if(pins.some(pin=>Math.hypot(pin.p.x-p.x,pin.p.y-p.y)<.035 && pin.bad===bad))return;
      pins.push({p,bad});
      if(!local)return;
      const b=document.createElement('button');
      b.type='button';b.dataset.bad=String(bad);b.textContent=label+'  ↗';
      b.onclick=()=>zoom(p);spots.append(b);
    }
    if(pair?.point && pair.kind==='tandem')mark(pair.point,t('定位共用辙叉','Locate shared frog'),false);
    for(const issue of results[current].issues){
      mark(issue.point,t(kindName[issue.kind][0],kindName[issue.kind][1])+
        (issue.lengthM?' · '+issue.lengthM.toFixed(2)+' m':''),true);
      if(issue.kind==='support'||issue.kind==='flange')lines.push([issue.point,issue.end??issue.point]);
    }
    for(const p of n.detail.turnoutPairs)if(p.point && p.kind!=='independent'){
      mark(p.point,p.first+' / '+p.second+' · '+(p.kind==='tandem'?t('共用辙叉','Shared frog'):
        t('布置冲突','Conflict')),p.kind==='conflict');
    }
    for(const c of n.detail.motionConflicts)mark(c.point,c.nodeId+' · '+t(...kindName.motion),true);
    el('passageHint').textContent=pair?.reason==='motion'?t('尖轨运动范围内有钢轨。请移动节点或调整偏角。','Steel enters the blade sweep. Move a toe or change the angle.'):
      pair?.kind==='conflict'?t('交叉区缺少空间，请调整线路。','Adjust the tracks to make room for the crossing.'):
      pair?.kind==='tandem'?t('三副辙叉，两组尖轨。点进路联动扳岔。','Three frogs, two switches. Pick a route to set both.'):
      t('按目标岔位检查两侧轮缘槽与轮面支撑。','Checks both flangeways and tread support at target positions.');
  }

  function paint(ctx:CanvasRenderingContext2D,project:(p:Vec2)=>Vec2,scale:number){
    ctx.save();
    ctx.strokeStyle='#ff6961';ctx.lineWidth=5;ctx.lineCap='round';
    for(const [a,b] of lines){
      const p=project(a),q=project(b);
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
    }
    const used:Vec2[]=[];
    for(const {p,bad} of pins){
      const {x,y}=project(p),radius=Math.max(12,Math.min(50,scale*.48));
      if(bad)continue;
      if(used.some(q=>Math.hypot(x-q.x,y-q.y)<90))continue;
      used.push({x,y});
      const color='#64ead0';
      ctx.lineWidth=2;ctx.strokeStyle=color;
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.stroke();
      ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,y-radius);ctx.lineTo(x,y-radius-12);ctx.stroke();
      const text=t('共用辙叉','Shared frog');
      ctx.font='bold 12px system-ui';ctx.textAlign='center';
      const w=ctx.measureText(text).width+18;
      ctx.fillStyle='#142734';ctx.beginPath();ctx.roundRect(x-w/2,y-radius-34,w,22,6);ctx.fill();ctx.stroke();
      ctx.fillStyle=color;ctx.fillText(text,x,y-radius-19);
    }
    ctx.restore();
  }
  return {update,paint,get plan(){return active;}};
}
