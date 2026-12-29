import type { TrackDiagnostic, Vec2 } from '../src/index.js';
import { t, diagnostic } from './lang.js';

const titles: Record<TrackDiagnostic['code'], [string,string]> = {
  'flange-blocked':['轮缘槽受阻','Flangeway blocked'],
  'missing-support':['轮面缺少支撑','Missing tread support'],
  'motion-conflict':['活动部件干涉','Moving part conflict'],
  'compound-clearance':['辙叉空间不足','Frog fit'],
  'sharp-joint':['接头折角','Sharp joint'],
  'wide-angle':['分岔角偏大','Wide angle'],
  'missing-crossing':['辙叉缺失','Missing frog'],
  'extra-crossing':['多余交叉','Extra crossing'],
  'heel-clearance':['跟端净空','Heel clearance'],
  'blade-clearance':['尖轨过近','Blade clearance'],
  'invalid-junction':['连接冲突','Invalid junction'],
  overlap:['中心线重叠','Overlap'],
  loop:['单笔自环','Loop'],
};
export function issueName(issue: TrackDiagnostic) { return t(...titles[issue.code]); }
export function metric(issue: TrackDiagnostic) {
  if (issue.angleDeg!=null) return issue.angleDeg.toFixed(2)+'°';
  if (issue.distanceM!=null) return issue.distanceM.toFixed(3)+' m';
  if (issue.count!=null) return issue.count+'/'+issue.expected;
  return issue.nodeId??'';
}
export function isCritical(issue: TrackDiagnostic) {
  return issue.level==='error' || issue.code.includes('clearance') || issue.code==='missing-crossing';
}

export function diagnosticPanel(jump:(index:number)=>void) {
  const list=document.getElementById('issues')!;
  const pins=document.getElementById('issuePins')!;
  const count=document.getElementById('issueCount')!;
  let data:TrackDiagnostic[]=[];
  function update(items:TrackDiagnostic[], failure:string) {
    data=items;
    count.textContent=String(items.length || Number(!!failure));
    count.classList.toggle('attention',!!items.length || !!failure);
    list.replaceChildren();
    pins.replaceChildren();
    list.hidden=!items.length && !failure;
    if(failure) {
      const note=document.createElement('p');
      note.textContent=t('几何生成中止，图上保留中心线。','Centerlines only. ')+diagnostic(failure)+
        t('。可撤销或擦除后调整。','. Undo or erase to adjust.');
      list.append(note);
    }
    items.forEach((d,i)=>{
      const b=document.createElement('button');
      const pin=document.createElement('button');
      const id=String(i+1).padStart(2,'0');
      const name=issueName(d), value=metric(d);
      for(const item of [b,pin]) {
        item.type='button';
        item.classList.toggle('critical',isCritical(d));
        item.dataset.issue=d.code;
        item.onclick=()=>jump(i);
        item.title=t('定位 · ','Locate · ')+diagnostic(d.message);
        const num=document.createElement('b');
        num.textContent=id;
        const label=document.createElement('strong');
        label.textContent=name;
        const m=document.createElement('em');
        m.textContent=value;
        item.append(num,label,m);
      }
      const message=document.createElement('span');
      message.textContent=diagnostic(d.message);
      b.append(message);
      list.append(b);
      pins.append(pin);
    });
  }
  function paint(ctx:CanvasRenderingContext2D,project:(p:Vec2)=>Vec2,scale:number,w:number,h:number,
    enabled:boolean, focus:number, busy:boolean) {
    pins.hidden=!enabled || !data.length;
    if (pins.hidden)return;
    ctx.save();
    const occupied: {x:number;y:number}[]=[];
    data.forEach((d,i)=>{
      const pin=pins.children[i] as HTMLButtonElement;
      const row=list.querySelectorAll('button')[i];
      const p=project(d.point), q=d.related?project(d.related):p;
      const x=(p.x+q.x)/2, y=(p.y+q.y)/2;
      const active=i===focus;
      const color=isCritical(d)?'#ff7773':'#ffbf59';
      row.setAttribute('aria-pressed',String(active));
      pin.setAttribute('aria-pressed',String(active));
      pin.hidden=busy || x<0 || x>w || y<0 || y>h;
      ctx.beginPath();ctx.arc(x,y,Math.max(16,Math.min(48,.62*scale)),0,Math.PI*2);
      ctx.fillStyle=color+'26';ctx.fill();
      ctx.lineWidth=active?2.5:1.4;ctx.strokeStyle=color;ctx.setLineDash([4,3]);ctx.stroke();ctx.setLineDash([]);
      if(d.related) {
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);
        ctx.lineWidth=d.code==='overlap'?6:2.5;ctx.stroke();
        for(const v of [p,q]){
          ctx.beginPath();ctx.arc(v.x,v.y,3.6,0,Math.PI*2);
          ctx.fillStyle=color;ctx.fill();ctx.lineWidth=1;ctx.strokeStyle='#1b2630';ctx.stroke();
        }
      }
      if(pin.hidden)return;
      const px=Math.min(w-78,Math.max(78,x+(i%2?26:-26)));
      const dy=Math.min(114,Math.max(72,h*.15));
      const options=[y-dy,y+dy,y-dy-56,y+dy+56].map(v=>Math.min(h-112,Math.max(86,v)));
      const py=options.find(v=>!occupied.some(a=>Math.abs(a.x-px)<154 && Math.abs(a.y-v)<45))??options[0];
      occupied.push({x:px,y:py});
      pin.style.left=px+'px';pin.style.top=py+'px';
      ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,y+(py<y?-12:12));
      ctx.lineTo(px,py);ctx.stroke();
    });
    ctx.restore();
  }
  return {update,paint};
}
