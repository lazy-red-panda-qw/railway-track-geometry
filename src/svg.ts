import { compileMapEdges } from './geometry.js';
import { getTrackDetail, heartPose } from './trackworkGeometry.js';
import { activeChannels, bladeOutlines, ordinarySleepers } from './railParts.js';
import { createSwitch } from './trackwork.js';
import type { TrackLayout, Vec2, SwitchRuntimeState } from './types.js';
import type { TrackDiagnostic } from './drawing.js';

export interface SvgView {
  w: number;
  h: number;
  origin: Vec2;
  scale: number;
  angle: number;
}
export interface SvgOptions {
  title?: string;
  /** Omit to frame all geometry with one user unit per metre. */
  view?: SvgView;
  switches?: Record<string, SwitchRuntimeState | number>;
  sleepers?: boolean;
  centerlines?: boolean;
  route?: readonly Vec2[];
  routeMoving?: boolean;
  diagnostics?: readonly (TrackDiagnostic & { caption?: string })[];
  labels?: {point:Vec2; text:string}[];
  platforms?: {x:number; y:number; width:number; height:number}[];
}

function number(n:number) {
  if(!Number.isFinite(n))throw new RangeError('Non-finite SVG coordinate');
  return String(Math.round(n*1e5)/1e5);
}
function escape(text:string) {
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&apos;');
}
const xy=(p:Vec2)=>number(p.x)+' '+number(p.y);
const circle=(p:Vec2,r:number,color:string)=>
  '<circle cx="'+number(p.x)+'" cy="'+number(p.y)+'" r="'+number(r)+'" fill="'+color+'"/>';
const poly=(pts:readonly Vec2[],fill:string)=>
  '<polygon fill="'+fill+'" points="'+pts.map(xy).join(' ')+'"/>';
const line=(pts:readonly Vec2[],stroke:string,width:number,attr='')=>
  '<path d="M'+pts.map(xy).join('L')+'" fill="none" stroke="'+stroke+'" stroke-width="'+number(width)+'"'+attr+'/>';
const group=(name:string,items:string[],attr='')=>
  '<g id="'+name+'"'+attr+'>\n'+items.join('\n')+'\n</g>';
const rect=(x:number,y:number,w:number,h:number)=>
  ' x="'+number(x)+'" y="'+number(y)+'" width="'+number(w)+'" height="'+number(h)+'"';

/** Serialize the same metric rail geometry as the Canvas renderer.
 * Filled paths are cut with a luminance mask, including movable flangeways. */
export function exportTrackSvg(layout:TrackLayout, options:SvgOptions={}): string {
  if(!layout.edges.length)throw new RangeError('No tracks to export');
  const compiled=compileMapEdges(layout), detail=getTrackDetail(layout,compiled);
  const {railHead:head,gauge,bearerEnd}=detail.dimensions;
  const states: Record<string,SwitchRuntimeState>=Object.create(null);
  for(const n of layout.nodes) {
    if(n.kind!=='switch' && n.kind!=='crossing')continue;
    const saved=options.switches?.[n.id] ?? n.initialRouteIndex ??
      Number(n.switchConfig?.initialState==='diverging' || n.switchConfig?.initialState==='reverse');
    states[n.id]=typeof saved==='number'?createSwitch(n,saved):saved;
  }
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  function include(p:Vec2){
    x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y);
  }
  for(const e of Object.values(compiled))for(const p of e.samples) include(p);
  for(const rail of detail.rails)for(const p of rail.points)include(p);
  for(const cluster of detail.clusters)for(const b of cluster.bearers){include(b.a);include(b.b);}
  const pad=gauge/2+head+bearerEnd+1;
  x0-=pad;y0-=pad;x1+=pad;y1+=pad;
  const bounds=rect(x0,y0,x1-x0,y1-y0);
  const view=options.view;
  if(view && !(view.w>0 && view.h>0 && view.scale>0))throw new RangeError('Invalid SVG viewport');
  const camera=view?[-view.origin.x/view.scale,-view.origin.y/view.scale,view.w/view.scale,view.h/view.scale]:
    [x0,y0,x1-x0,y1-y0];
  const scale=view?.scale??2000/Math.max(camera[2],camera[3]);
  const outputWidth=Math.max(1,Math.round(camera[2]*scale));
  const outputHeight=Math.max(1,Math.round(camera[3]*scale));
  const title=escape(options.title??'Railform');
  const ties:string[]=[],chairs:string[]=[],castings:string[]=[],gaps:string[]=[],movable:string[]=[];
  const rails:string[]=[],guards:string[]=[],wings:string[]=[],overlays:string[]=[];
  function rail(points:Vec2[],layer:string[]){
    layer.push(line(points,'#58636a',head),line(points,'#cad4d8',head*.60));
  }
  if(options.sleepers!==false) {
    for (const {p,half,seat} of ordinarySleepers(compiled,detail)) {
      const at=(s:number)=>({x:p.x-Math.sin(p.angle)*s,y:p.y+Math.cos(p.angle)*s});
      ties.push(line([at(-half),at(half)],'#81776b',.255));
      for(const sign of [-1,1])chairs.push(line([at(sign*seat-.12),at(sign*seat+.12)],'#34393c',.20));
    }
  }
  for(const r of detail.rails)rail(r.points,rails);
  for(const c of detail.clusters) {
    if(options.sleepers!==false){
      for(const b of c.bearers)ties.push(line([b.a,b.b],'#81776b',.255));
      for(const s of c.seats)chairs.push('<rect'+rect(s.x-.1,s.y-.12,.2,.24)+' fill="#34393c"/>');
    }
    for(const cross of c.crossings) {
      if(cross.casting){
        castings.push(poly(cross.casting.outline,'#58636a'));
        for(const p of cross.casting.bolts)castings.push(circle(p,.031,'#1c2429'),circle(p,.019,'#b8c7ce'));
      }
      if(cross.nose.length>=3)castings.push(poly(cross.nose,'#c9d4d8'));
    }
    for(const l of c.guards)rail(l.points,guards);
    for(const l of c.wings)rail(l.points,wings);
    for(const b of c.blades) {
      for(const leaf of bladeOutlines(b,states[b.nodeId]))movable.push(poly(leaf.outline,'#d8ad72'));
    }
    for(const heart of c.hearts) {
      const pose=heartPose(heart,states[heart.nodeId]);
      movable.push(poly([...pose.face,...pose.back.reverse()],'#d8ad72'));
    }
    for(const ch of activeChannels(c,states))gaps.push(line(ch.points,'black',ch.gap));
  }
  const parts=[
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="'+outputWidth+'" height="'+outputHeight+
      '" viewBox="'+camera.map(number).join(' ')+'" data-units="m">',
    '<title>'+title+'</title>',
    '<defs><mask id="flangeways" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse"'+bounds+
      ' mask-type="luminance"><rect'+bounds+' fill="white"/><g stroke-linecap="round" stroke-linejoin="round">'+
      gaps.join('\n')+'</g></mask></defs>',
  ];
  if(view)parts.push('<rect id="background"'+rect(camera[0],camera[1],camera[2],camera[3])+' fill="#192c39"/>');
  const turn=(view?.angle??0)*180/Math.PI;
  parts.push('<g id="drawing" transform="rotate('+number(turn)+')">');
  if(options.sleepers!==false)parts.push(group('sleepers',ties),group('chairs',chairs));
  parts.push(group('steel',[
    group('castings',castings),group('rails',rails),group('guards',guards),group('wings',wings),group('movable',movable),
  ],' mask="url(#flangeways)" stroke-linecap="round" stroke-linejoin="round"'));
  if(options.platforms?.length) {
    parts.push(group('platforms',options.platforms.map(r=>
      '<rect'+rect(r.x,r.y,r.width,r.height)+' fill="#354a55" stroke="#b4aa86" stroke-width=".16"/>')));
  }
  if(options.centerlines)parts.push(group('centerlines',Object.values(compiled).map(c=>
    line(c.samples,'#8adddc',1/scale,' stroke-dasharray="'+number(6/scale)+' '+number(6/scale)+'"'))));
  if(options.route?.length){
    const dashed=options.routeMoving?' stroke-dasharray="'+number(7/scale)+' '+number(6/scale)+'"':'';
    parts.push(group('route',[line(options.route,'#ff8b42',Math.max(.08,2.7/scale),dashed)]));
  }
  function label(p:Vec2,value:string,color:string){
    return '<text transform="translate('+xy(p)+') rotate('+number(-turn)+')" font-family="sans-serif" font-size="'+
      number(13/scale)+'" text-anchor="middle" paint-order="stroke" stroke="#172630" stroke-width="'+
      number(3/scale)+'" fill="'+color+'">'+escape(value)+'</text>';
  }
  for(const item of options.labels??[])overlays.push(label(item.point,item.text,'#e4edf3'));
  if(overlays.length)parts.push(group('labels',overlays));
  if(options.diagnostics?.length) {
    const occupied: Vec2[]=[];
    const marks=options.diagnostics.map((d,i)=>{
      const p=d.point, other=d.related??p;
      const at={x:(p.x+other.x)/2,y:(p.y+other.y)/2};
      const color=d.level==='error'||d.code.includes('clearance')||d.code==='missing-crossing'?'#ff7773':'#ffbf59';
      const radius=Math.max(16/scale,Math.min(48/scale,.62));
      const title=String(i+1).padStart(2,'0')+'  '+(d.caption??d.code);
      const width=Array.from(title).reduce((v,s)=>v+(/[^\x00-\x7f]/.test(s)?14:8),20)/scale;
      const margin=width/2 + 3/scale;
      const x=Math.max(camera[0]+margin,Math.min(camera[0]+camera[2]-margin,at.x));
      const levels=[-94,94,-140,140,-186,186].map(dy=>at.y+dy/scale)
        .filter(y=>y>camera[1]+18/scale && y<camera[1]+camera[3]-18/scale);
      const y=levels.find(y=>!occupied.some(p=>Math.abs(p.x-x)<width && Math.abs(p.y-y)<34/scale))??
        levels[0]??at.y-28/scale;
      const visible=at.x>=camera[0] && at.x<=camera[0]+camera[2] && at.y>=camera[1] && at.y<=camera[1]+camera[3];
      if (visible) occupied.push({x,y});
      const tag=visible ? line([at,{x,y}],color,1/scale)+
        '<rect'+rect(x-width/2,y-14/scale,width,28/scale)+' fill="#15242d" rx="'+number(5/scale)+
        '" stroke="'+color+'" stroke-width="'+number(1/scale)+'"/>'+label({x,y:y+4/scale},title,color) : '';
      return '<g data-diagnostic="'+escape(d.code)+'"><title>'+escape(d.message)+'</title>'+
        '<circle cx="'+number(at.x)+'" cy="'+number(at.y)+'" r="'+number(radius)+
        '" fill="'+color+'" fill-opacity=".15" stroke="'+color+'" stroke-width="'+number(1.6/scale)+'"/>'+
        (d.related?line([p,other],color,2/scale):'')+
        tag+'</g>';
    });
    parts.push(group('diagnostics',marks));
  }
  parts.push('</g>','</svg>');
  return parts.join('\n');
}
