import type { Vec2, MapBounds, TrackLayout } from './types.js';
import type { SteelLine, TrackworkCluster } from './trackworkGeometry.js';
import { segmentIntersection } from './turnoutPrimitives.js';

export interface MotionConflict {
  nodeId: string;
  otherNodeId?: string;
  edgeId?: string;
  part: 'blade' | 'heart';
  point: Vec2;
}

const cross = (a:Vec2,b:Vec2,p:Vec2) => (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
export function segmentDistance2(p:Vec2,a:Vec2,b:Vec2) {
  const x=b.x-a.x, y=b.y-a.y;
  const t=Math.min(1,Math.max(0,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)));
  return (p.x-a.x-t*x)**2+(p.y-a.y-t*y)**2;
}

// Hull per material strip, so a curved blade does not fill its entire chord.
function cell(vertices:Vec2[]) {
  const ordered=vertices.sort((a,b)=>a.x-b.x || a.y-b.y);
  function half(list:Vec2[]) {
    const out:Vec2[]=[];
    for(const p of list) {
      while(out.length>=2 && cross(out.at(-2)!,out.at(-1)!,p)<=0) out.pop();
      out.push(p);
    }
    return out.slice(0,-1);
  }
  const poly=half(ordered).concat(half([...ordered].reverse()));
  const ys=ordered.map(p=>p.y);
  return {poly,minX:ordered[0].x,maxX:ordered.at(-1)!.x,minY:Math.min(...ys),maxY:Math.max(...ys)};
}
type Cell=ReturnType<typeof cell>;
function overlaps(a:MapBounds,b:MapBounds,r:number) {
  return a.minX<=b.maxX+r && a.maxX>=b.minX-r && a.minY<=b.maxY+r && a.maxY>=b.minY-r;
}
function contact(c:Cell,a:Vec2,b:Vec2,r:number) {
  if(Math.max(a.x,b.x)<c.minX-r || Math.min(a.x,b.x)>c.maxX+r ||
     Math.max(a.y,b.y)<c.minY-r || Math.min(a.y,b.y)>c.maxY+r)return;
  let inside=true;
  for(let i=0;i<c.poly.length;i++) {
    const u=c.poly[i], v=c.poly[(i+1)%c.poly.length];
    if(cross(u,v,a)<0) inside=false;
    const hit=segmentIntersection(u,v,a,b);
    if(hit)return hit.pt;
    if(segmentDistance2(u,a,b)<r*r)return u;
    if(segmentDistance2(a,u,v)<r*r)return a;
    if(segmentDistance2(b,u,v)<r*r)return b;
  }
  return inside?a:undefined;
}

export function scanMotion(layout:TrackLayout, clusters:TrackworkCluster[], rails:SteelLine[], head:number) {
  const parts:{nodeId:string;part:MotionConflict['part'];box:MapBounds;strips:()=>Cell[]}[]=[];
  // Most point machines have no foreign track nearby. Delay strip construction
  // until the closed component plus its maximum throw overlaps another body.
  function add(nodeId:string,part:MotionConflict['part'],line:Vec2[],pad:number,rings:()=>Vec2[][]){
    const xs=line.map(p=>p.x),ys=line.map(p=>p.y);
    const box={minX:Math.min(...xs)-pad,minY:Math.min(...ys)-pad,
      maxX:Math.max(...xs)+pad,maxY:Math.max(...ys)+pad};
    let cells:Cell[]|undefined;
    parts.push({nodeId,part,box,strips(){
      if(!cells){
        const vertices=rings();
        cells=vertices.slice(1).map((v,i)=>cell(vertices[i].concat(v)));
      }
      return cells;
    }});
  }
  for(const c of clusters) {
    for(const b of c.blades) for(const leaf of [b.straight,b.diverging]) {
      const pad=head+Math.max(...leaf.sections.map(s=>Math.hypot(s.shift.x,s.shift.y)+
        (s.supportShift?Math.hypot(s.supportShift.x,s.supportShift.y):0)));
      add(b.nodeId,'blade',leaf.sections.map(s=>s.outer),pad,()=>leaf.sections.map(s=>
        [s.outer,s.inner].flatMap(p=>{
          const open={x:p.x+s.shift.x,y:p.y+s.shift.y};
          return s.supportShift?[p,open,...[p,open].map(v=>({
            x:v.x+s.supportShift!.x,y:v.y+s.supportShift!.y}))]:[p,open];
        })));
    }
    for(const h of c.hearts) {
      const pad=Math.max(...h.face.map(p=>Math.hypot(p.x-h.pivot.x,p.y-h.pivot.y)))*Math.abs(h.swing)+head;
      add(h.nodeId,'heart',h.face,pad,()=>h.face.map((p,i)=>[p,h.back[i]].flatMap(q=>{
        const x=q.x-h.pivot.x,y=q.y-h.pivot.y;
        return Array.from({length:9},(_,k)=>{
          const t=h.swing*k/8;
          return {x:h.pivot.x+x*Math.cos(t)-y*Math.sin(t),y:h.pivot.y+x*Math.sin(t)+y*Math.cos(t)};
        });
      })));
    }
  }
  const edges=new Map(layout.edges.map(e=>[e.id,e]));
  const conflicts:MotionConflict[]=[];
  const seen=new Set<string>();
  for(const [i,part] of parts.entries()) {
    const {nodeId,box}=part;
    for(const rail of rails) {
      if(!overlaps(box,rail.bbox,head/2))continue;
      const edge=rail.edgeId && edges.get(rail.edgeId);
      if(!edge || edge.fromNodeId===nodeId || edge.toNodeId===nodeId)continue;
      const key=nodeId+'/'+edge.id;
      if(seen.has(key))continue;
      for(const c of part.strips()) {
        if(!overlaps(c,rail.bbox,head/2))continue;
        for(let k=1;k<rail.points.length;k++) {
          const p=contact(c,rail.points[k-1],rail.points[k],head/2);
          if(!p)continue;
          conflicts.push({nodeId,edgeId:edge.id,part:part.part,point:p});
          seen.add(key);
          break;
        }
        if(seen.has(key))break;
      }
    }
    for(let j=0;j<i;j++) {
      const other=parts[j];
      if(other.nodeId===nodeId || !overlaps(box,other.box,0))continue;
      const key=nodeId+'/'+other.nodeId;
      if(seen.has(key))continue;
      search: for(const c of part.strips()) for(const o of other.strips()) {
        if(!overlaps(c,o,0))continue;
        for(const [a,b] of [[c,o],[o,c]]) for(let k=0;k<b.poly.length;k++) {
          const p=contact(a,b.poly[k],b.poly[(k+1)%b.poly.length],0);
          if(!p)continue;
          conflicts.push({nodeId,otherNodeId:other.nodeId,part:part.part,point:p});
          seen.add(key);
          break search;
        }
      }
    }
  }
  return conflicts;
}
