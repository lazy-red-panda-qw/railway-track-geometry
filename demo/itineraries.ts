import { buildDrawing, distance, type Centerline, type CrossingKind, type Vec2 } from '../src/index.js';
import east from '../examples/east-quay.json' with { type: 'json' };
import north from '../examples/northbank.json' with { type: 'json' };
import pine from '../examples/pine-ridge.json' with { type: 'json' };

type Pair = [string, string];
export type YardDrawing = { lines: Centerline[]; gauge: number; crossings: Record<string, CrossingKind> };
type Itinerary = { name: Pair; via: string[] };
type Yard = {
  id: string; name: Pair; role: Pair; description: Pair;
  drawing: YardDrawing; routes: Itinerary[];
};

export const yards: Yard[] = [
  {
    id: 'east-quay', name: ['东港编组场', 'East Quay Yard'], role: ['双端梯线', 'Double-ended ladder'],
    description: ['沿两端梯线进入不同股道。对比直通线与最外侧绕行线的长度。', 'Follow the ladders into parallel sorting tracks. Compare the direct path with the outside loop.'],
    drawing: east.drawing,
    routes: [
      {name:['西口 · 4 道', 'West via track 4'],via:['bypass','feed-west','lead','west','track-4','east','lead','feed-east','bypass']},
      {name:['经 2 道', 'Track 2'],via:['lead','west','track-2','east','lead']},
      {name:['外侧绕行', 'Outer loop'],via:['lead','west','east','lead']},
      {name:['正线直通', 'Through line'],via:['bypass']},
    ],
  },
  {
    id:'northbank', name:['北岸终到站','Northbank Terminal'],role:['交叉渡线','Scissors crossover'],
    description:['从双线入口穿过交叉渡线，进入六条尽头线之一。交叉中心只允许直通。','Cross between the approach tracks, then fan out to six terminal tracks. The central diamond only allows straight moves.'],
    drawing:north.drawing,
    routes:[
      {name:['南线至 1 道','South to 1'],via:['south','back','north','platform-1','stop-1']},
      {name:['北线至 2 道','North to 2'],via:['north','platform-2','stop-2']},
      {name:['南线至 3 道','South to 3'],via:['south','back','north']},
      {name:['北线至 4 道','North to 4'],via:['north','transfer','south']},
      {name:['南线至 5 道','South to 5'],via:['south','platform-5','stop-5']},
      {name:['北线至 6 道','North to 6'],via:['north','across','south','platform-6','stop-6']},
    ],
  },
  {
    id:'pine-ridge',name:['松岭联络站','Pine Ridge Junction'],role:['窄轨交分','Narrow gauge'],
    description:['西侧外置复式交分允许转线，东侧可动心轨只允许直通。点击标注，比较两组活动轨。','The western outside slip connects lines. The eastern switch diamond only permits straight routes. Zoom in to compare them.'],
    drawing: pine.drawing as YardDrawing,
    routes:[
      {name:['山线直通','Mountain line'],via:['diagonal']},
      {name:['北线入山','North to hills'],via:['west','diagonal']},
      {name:['经交分至东口','Slip to east'],via:['diagonal','west','link-e','east']},
      {name:['西口转南线','South link'],via:['west','link-w','east']},
      {name:['入库支线','Depot spur'],via:['west','north-spur']},
    ],
  },
];

type Network = ReturnType<typeof buildDrawing>;
export function yardNetwork(yard: Yard) {
  const {lines, gauge, crossings} = yard.drawing;
  return buildDrawing(lines, {gauge:gauge/1000, crossings});
}

// These examples run west to east. An itinerary names the input strokes,
// while each actual movement must use a permitted port pair in the split graph.
export function traceRoute(net: Network, route: Itinerary) {
  const {nodes, edges} = net.layout;
  const byId = new Map(nodes.map(n=>[n.id,n]));
  const ordered = edges.map(e=>{
    const a=byId.get(e.fromNodeId)!, b=byId.get(e.toNodeId)!;
    const forward=a.pos.x<b.pos.x;
    const samples=net.compiled[e.id].samples;
    return {id:e.id, line:net.origin.get(e.id)!, from:forward?a:b, to:forward?b:a,
      points:forward?samples:[...samples].reverse()};
  });
  type Leg = typeof ordered[number];
  function visit(edge:Leg, step:number):Leg[] | undefined {
    if (edge.to.kind==='buffer') return step===route.via.length-1 ? [edge] : undefined;
    for (const next of ordered) {
      if (next.from!==edge.to || next.to.pos.x<=next.from.pos.x) continue;
      if (edge.to.routes && !edge.to.routes.some(r=>r.edgePair.includes(edge.id) && r.edgePair.includes(next.id))) continue;
      const index=step+Number(next.line!==edge.line);
      if (next.line!==route.via[index]) continue;
      const path=visit(next,index);
      if(path)return [edge,...path];
    }
  }
  const first=ordered.find(e=>e.line===route.via[0] && e.from.kind==='buffer');
  const legs=first && visit(first,0);
  if (!legs) throw new Error('Disconnected yard itinerary ' + route.via.join(' / '));
  const settings=new Map<string,number>();
  const spans:Vec2[][]=legs.map(e=>[...e.points]);
  for(let i=1;i<legs.length;i++){
    const left=legs[i-1],right=legs[i],node=right.from;
    const r=node.routes?.find(r=>r.edgePair.includes(left.id) && r.edgePair.includes(right.id));
    if(!r)continue;
    settings.set(node.id,r.index);
    const guide=net.detail.guides[node.id]?.[r.index];
    if(!guide)continue;
    const points=r.edgePair[0]===left.id?guide:[...guide].reverse();
    spans[i-1]=spans[i-1].filter(p=>distance(p,node.pos)>distance(points[0],node.pos));
    spans[i]=[...points,...spans[i].filter(p=>distance(p,node.pos)>distance(points.at(-1)!,node.pos))];
  }
  const points=spans.flat();
  const length=points.reduce((sum,p,i)=>i?sum+distance(p,points[i-1]):0,0);
  return {points,length,settings,legs};
}
