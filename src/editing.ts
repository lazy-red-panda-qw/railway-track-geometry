import { closestLine, distance, projectOnSegment, type Centerline } from './drawing.js';
import type { Vec2 } from './types.js';

const same = (a: Vec2, b: Vec2) => distance(a,b) < 1e-5;
const mix = (a: Vec2,b: Vec2,t: number) => ({ x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t });
const endpoints = (line: Centerline) => [line.points[0],line.points.at(-1)!];

export type EditHandle =
  | { kind: 'control'; line: string; point: Vec2 }
  | { kind: 'endpoint' | 'node'; point: Vec2; lines: string[]; hosts: string[]; nodeId?: string };

/** Recover the exact quadratic control of uniformly sampled legacy curves.
 * An arbitrary freehand polyline must keep its original shape. */
export function curveControl(line: Centerline): Vec2 | undefined {
  const n = line.points.length - 1;
  if (n < 2 || n % 2) return;
  const [a,b] = endpoints(line);
  const c = mix(mix(a,b,.5),line.points[n/2],2);
  for (let i=1;i<n;i++) {
    const t = i/n;
    if (!same(line.points[i],mix(mix(a,c,t),mix(c,b,t),t))) return;
  }
  return c;
}

function quadratic(a: Vec2,c: Vec2,b: Vec2,count: number) {
  return Array.from({length:count+1},(_,i) => {
    const t = i/count;
    return mix(mix(a,c,t),mix(c,b,t),t);
  });
}

// Measure a position on the sampled path, including positions between samples.
function locate(p: Vec2, line: Centerline) {
  const pts = line.points;
  for (let i=0;i<pts.length-1;i++) {
    const a=pts[i], b=pts[i+1], length=distance(a,b);
    if (length>1e-8 && same(p,projectOnSegment(p,a,b))) {
      return (i + distance(a,p)/length)/(pts.length-1);
    }
  }
}
function stations(line: Centerline) {
  const result = [0];
  for (let i=1; i<line.points.length; i++) {
    result.push(result[i-1]+distance(line.points[i-1],line.points[i]));
  }
  return result;
}
function sample(line: Centerline, fraction: number) {
  const s=stations(line);
  const at=fraction*s.at(-1)!;
  for (let i=1;i<s.length;i++) {
    if (s[i]>=at && s[i]>s[i-1]) return mix(line.points[i-1],line.points[i],(at-s[i-1])/(s[i]-s[i-1]));
  }
  return line.points.at(-1)!;
}

export function editHandles(lines: Centerline[], nodes: {id:string; pos:Vec2}[] = []) {
  const result: EditHandle[] = [];
  const places = nodes.map(n=>({point:n.pos, nodeId:n.id}));
  for (const line of lines) {
    const control = curveControl(line);
    if (control) result.push({kind:'control', line:line.id, point:control});
    for (const p of endpoints(line)) if (!places.some(q=>same(q.point,p))) {
      places.push({point:p,nodeId:''});
    }
  }
  for (const {point,nodeId} of places) {
    const members = lines.filter(l=>locate(point,l)!=null);
    const hosts = members.filter(l=>endpoints(l).every(p=>!same(p,point))).map(l=>l.id);
    if (members.length) result.push({
      kind: members.length>1?'node':'endpoint', point, nodeId,
      hosts, lines: members.map(l=>l.id),
    });
  }
  return result;
}

function moveEnd(line:Centerline, index:number, point:Vec2):Centerline {
  const [a,b] = endpoints(line), control=curveControl(line);
  if (control) return { ...line, points: quadratic(index===0?point:a,control,index===0?b:point,line.points.length-1) };
  const prior = index===0?a:b;
  return {...line,points:line.points.map((p,i)=>{
    const t=i/(line.points.length-1), k=index===0 ? 1-t : t;
    return {x:p.x+(point.x-prior.x)*k, y:p.y+(point.y-prior.y)*k};
  })};
}

function bowThrough(line: Centerline, source:Vec2, point:Vec2) {
  const [a,b]=endpoints(line);
  if (locate(point,line)!=null) return line;
  if (line.points.length===2 || curveControl(line)) {
    // Put a sample exactly at the new junction so it is also an intersection
    // of the polylines used for topology. Solve the quadratic for its control.
    const n=Math.max(96,line.points.length-1);
    const i=Math.max(1,Math.min(n-1,Math.round(n*distance(a,point)/(distance(a,point)+distance(point,b)))));
    const t=i/n, f=1/(2*t*(1-t));
    const chord=mix(a,b,t), mid=mix(a,b,.5);
    const control={ x:mid.x + f*(point.x-chord.x), y:mid.y + f*(point.y-chord.y) };
    const points=quadratic(a,control,b,n);
    points[i]=point;
    return {...line,points};
  }
  const at=locate(source,line)!*(line.points.length-1);
  const points=line.points.map((p,i)=>{
    const k = i<at ? i/at : (line.points.length-1-i)/(line.points.length-1-at);
    return {x:p.x+(point.x-source.x)*k,y:p.y+(point.y-source.y)*k};
  });
  if (Math.abs(at-Math.round(at))<1e-6) points[Math.round(at)]=point;
  else points.splice(Math.ceil(at),0,point);
  return {...line,points};
}

/** Capture original incidences once per gesture. Every preview is evaluated
 * from the same starting paths, so dragging out and back incurs no drift. */
export function beginHandleEdit(lines:Centerline[], handle:EditHandle) {
  const hosts = handle.kind==='node' ? lines.filter(l=>handle.hosts.includes(l.id)) : [];
  const others = handle.kind==='endpoint' ? lines.filter(l=>!handle.lines.includes(l.id)) : [];
  const links: {owner:string; child:string; end:number; fraction:number}[]=[];
  for (const child of lines) endpoints(child).forEach((p,end)=>{
    if (handle.kind!=='control' && same(p,handle.point)) return;
    for (const owner of lines) {
      if (owner===child) continue;
      const fraction=locate(p,owner);
      if(fraction!=null && fraction>1e-6 && fraction<1-1e-6) {
        const s=stations(owner);
        const t=fraction*(s.length-1), i=Math.floor(t);
        const station=s[i]+(s[i+1]-s[i])*(t-i);
        links.push({owner:owner.id,child:child.id,end,fraction:station/s.at(-1)!});
        break;
      }
    }
  });

  return (target:Vec2,snapM=0,slide=false)=>{
    let point=target;
    let snapped=false;
    if (hosts.length===1 && (slide || snapM>0)) {
      const hit=closestLine(target,hosts,slide?Infinity:snapM);
      if(hit){point=hit.point;snapped=true;}
    } else if (others.length && snapM>0) {
      const vertex=others.flatMap(endpoints).filter(q=>distance(q,target)<=snapM)
        .sort((p,q)=>distance(p,target)-distance(q,target))[0];
      const hit=vertex??closestLine(target,others,snapM)?.point;
      if(hit){point=hit;snapped=true;}
    }
    const changed = new Map<string,Centerline>();
    for (const l of lines) {
      const [a,b]=endpoints(l);
      if (handle.kind==='control') {
        if (l.id===handle.line) changed.set(l.id,{...l,points:quadratic(a,point,b,l.points.length-1)});
      } else if (handle.lines.includes(l.id)) {
        if (handle.hosts.includes(l.id)) changed.set(l.id,bowThrough(l,handle.point,point));
        else changed.set(l.id,moveEnd(l,same(a,handle.point)?0:1,point));
      }
    }
    const original=new Map(lines.map(l=>[l.id,l]));
    const affected = new Set(changed.keys());
    // Propagate from host to attached ends, including secondary branches.
    const pending=links.slice();
    while (pending.length) {
      const i=pending.findIndex(l=>affected.has(l.owner));
      if (i<0) break;
      const link=pending.splice(i,1)[0];
      const parent=changed.get(link.owner)!;
      if (parent===original.get(link.owner)) continue;
      const child=changed.get(link.child)??original.get(link.child)!;
      changed.set(link.child,moveEnd(child,link.end,sample(parent,link.fraction)));
      affected.add(link.child);
    }
    return { lines:lines.map(l=>changed.get(l.id)??l), point, snapped };
  };
}
