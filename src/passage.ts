import type { Vec2, SwitchRuntimeState, TrackLayout, CompiledEdge } from './types.js';
import { createSwitch, nodeRoutes } from './trackwork.js';
import { activeChannels, bladeOutlines } from './railParts.js';
import { heartPose, type TrackDetail, type TurnoutPair } from './trackworkGeometry.js';
import { segmentDistance2 } from './motion.js';

export interface RoutePlan {
  points: Vec2[];
  settings: Record<string,number>;
  edges: string[];
}

export interface PassageIssue {
  kind: 'flange' | 'support' | 'motion' | 'space';
  point: Vec2;
  side?: -1 | 1;
  end?: Vec2;
  lengthM?: number;
}
export interface PassageReport {
  clear: boolean;
  samples: number;
  issues: PassageIssue[];
}

export type TrackNetwork={layout:TrackLayout;detail:TrackDetail;compiled:Record<string,CompiledEdge>};
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
function leg(n:TrackNetwork,id:string,node:string,inward:boolean):Vec2[]{
  const e=n.compiled[id];
  return (e.edge.toNodeId===node)===inward ? e.samples : [...e.samples].reverse();
}

/** One route between a device's external ports, including its slip guide. */
export function deviceRoute(n:TrackNetwork,nodeId:string,index:number):RoutePlan {
  const node=n.layout.nodes.find(v=>v.id===nodeId);
  const pair=node && nodeRoutes(node)[index]?.edgePair;
  if(!pair)throw new RangeError('Unknown route');
  const [a,b]=pair;
  const start=leg(n,a,nodeId,true),finish=leg(n,b,nodeId,false);
  const guide=n.detail.guides[nodeId]?.[index];
  const origin=start.at(-1)!;
  const points=guide ? [...start.filter(p=>distance(p,origin)>distance(guide[0],origin)),...guide,
    ...finish.filter(p=>distance(p,origin)>distance(guide.at(-1)!,origin))] : [...start,...finish.slice(1)];
  const settings:Record<string,number>={[nodeId]:index};
  // A branch ending at another toe needs that toe set for this same edge.
  for(const edgeId of pair){
    const e=n.compiled[edgeId].edge;
    const far=e.fromNodeId===nodeId?e.toNodeId:e.fromNodeId;
    const other=n.layout.nodes.find(v=>v.id===far);
    const through=other && nodeRoutes(other).filter(r=>r.edgePair.includes(edgeId));
    if(through?.length===1)settings[far]=through[0].index;
  }
  return {points,settings,edges:[a,b]};
}

/** First branch, through, second branch. The shared crossing is never a routing port. */
export function pairRoutes(n:TrackNetwork,pair:TurnoutPair):RoutePlan[] {
  const {first,second}=pair;
  const a=deviceRoute(n,first,1),main=deviceRoute(n,first,0);
  a.settings[second]=0;
  return [a,...[0,1].map(i=>{
    const b=deviceRoute(n,second,i);
    if(main.edges[1]!==b.edges[0])throw new RangeError('Disconnected switches');
    return {points:[...main.points,...leg(n,b.edges[1],second,false).slice(1)],
      settings:{...main.settings,...b.settings,[first]:0,[second]:i},edges:[...main.edges,b.edges[1]]};
  })];
}

type Shape = {a:Vec2;b:Vec2;r2:number;polygon?:Vec2[];mask?:'fixed'|'other'};
function contains(points:Vec2[],p:Vec2) {
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++) {
    const a=points[j], b=points[i];
    if((a.y>p.y)!==(b.y>p.y) && p.x<a.x+(b.x-a.x)*(p.y-a.y)/(b.y-a.y))inside=!inside;
  }
  return inside;
}

// Tile final rail bodies and subtract the same finite milling channels as the renderer.
// Long diagonals are split before indexing so memory scales with length, not box area.
function steelIndex(detail:TrackDetail,state:Record<string,SwitchRuntimeState>) {
  const cells=new Map<number,Shape[]>(),head=detail.dimensions.railHead;
  function add(s:Shape,points:Vec2[],pad=0){
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const x1=Math.floor(Math.max(...xs)+pad),y1=Math.floor(Math.max(...ys)+pad);
    for(let x=Math.floor(Math.min(...xs)-pad);x<=x1;x++){
      for(let y=Math.floor(Math.min(...ys)-pad);y<=y1;y++) {
        const key=x*65536+y;
        let items=cells.get(key);
        if(!items)cells.set(key,items=[]);
        items.push(s);
      }
    }
  }
  function line(points:Vec2[],width=head,mask?:Shape['mask']){
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i];
      const count=Math.max(1,Math.ceil(distance(a,b)/2));
      let u=a;
      for(let j=1;j<=count;j++){
        const v=j===count?b:{x:a.x+(b.x-a.x)*j/count,y:a.y+(b.y-a.y)*j/count};
        add({a:u,b:v,r2:width*width/4,mask},[u,v],width/2);
        u=v;
      }
    }
  }
  function polygon(points:Vec2[]){
    add({a:points[0],b:points[1],polygon:points,r2:0},points);
  }
  for(const r of detail.rails)line(r.points);
  for(const c of detail.clusters){
    for(const r of [...c.guards,...c.wings])line(r.points);
    for(const f of c.crossings){
      if(f.casting)polygon(f.casting.outline);
      if(f.nose.length)polygon(f.nose);
    }
    for(const b of c.blades)for(const leaf of bladeOutlines(b,state[b.nodeId]))polygon(leaf.outline);
    for(const h of c.hearts){
      const pose=heartPose(h,state[h.nodeId]);
      polygon([...pose.face,...pose.back.reverse()]);
    }
    for(const b of activeChannels(c,state))line(b.points,b.gap,
      b.kind==='crossing'||b.kind==='movingK'?'fixed':'other');
  }
  return (point:Vec2)=>{
    const bucket=cells.get(Math.floor(point.x)*65536+Math.floor(point.y));
    if(!bucket)return 0;
    let body=false,cut=false,frog=false;
    for(const item of bucket){
      if(!item.mask && body)continue;
      if(item.polygon?contains(item.polygon,point):segmentDistance2(point,item.a,item.b)<=item.r2){
        if(!item.mask)body=true;
        else if(item.mask==='fixed')frog=true;
        else cut=true;
      }
    }
    return !body?0:frog?2:cut?0:1;
  };
}

// Derive both wheel paths from the requested route even when a channel is absent.
export function inspectRoute(n:TrackNetwork,plan:RoutePlan,settings:Record<string,number>={}):PassageReport {
  const {layout,detail}=n, {points,edges}=plan;
  const {gauge,railHead,guardGap,crossingGap}=detail.dimensions;
  const state:Record<string,SwitchRuntimeState>=Object.create(null);
  for(const node of layout.nodes)if(node.kind==='switch'||node.kind==='crossing')
    state[node.id]=createSwitch(node,plan.settings[node.id]??settings[node.id]??node.initialRouteIndex??0);
  const read=steelIndex(detail,state);
  const issues:PassageIssue[]=[];
  for(const c of detail.motionConflicts){
    if(c.nodeId in plan.settings || (c.otherNodeId && c.otherNodeId in plan.settings) ||
      (c.edgeId && edges.includes(c.edgeId)))issues.push({kind:'motion',point:c.point});
  }
  for(const pair of detail.turnoutPairs)if(pair.kind==='conflict' && pair.reason!=='motion' &&
      pair.point && (plan.settings[pair.first]===1 || plan.settings[pair.second]===1))
    issues.push({kind:'space',point:pair.point});

  const step=.02, gap=Math.min(crossingGap,guardGap);
  let samples=0;
  for(const side of [-1,1] as const){
    let last:PassageIssue|undefined;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],length=distance(a,b);
      if(length<1e-7)continue;
      const count=Math.ceil(length/step);
      const nx=side*(a.y-b.y)/length,ny=side*(b.x-a.x)/length;
      for(let j=0;j<count;j++){
        const t=(j+.5)/count;
        const x=a.x+(b.x-a.x)*t, y=a.y+(b.y-a.y)*t;
        const at=(h:number)=>({x:x+nx*h,y:y+ny*h});
        const head=at((gauge+railHead)/2);
        // A tapered switch tip carries the tread on the edge of the nominal head.
        // A planned opposing flangeway may interrupt steel only over an actual body.
        const width=read(head) || read(at(gauge/2+.006)) || read(at(gauge/2+railHead-.006));
        let blocked:Vec2|undefined;
        for(const depth of [gap/2,.006,gap-.006]){
          const f=at(gauge/2-depth);
          if(read(f)===1){blocked=f;break;}
        }
        samples++;
        if(!blocked && width){last=undefined;continue;}
        const kind=blocked?'flange':'support',point=blocked??head;
        if(last?.kind===kind){
          last.end=point;
          last.lengthM!+=length/count;
        }else{
          last={kind,point,side,lengthM:length/count};
          issues.push(last);
        }
      }
    }
  }
  return {samples,issues,clear:samples>0 && issues.length===0};
}
