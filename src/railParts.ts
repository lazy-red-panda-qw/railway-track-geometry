import { sampleEdge } from './geometry.js';
import { activeIndex, routeWeight } from './trackwork.js';
import { bladeThrow, type BladePair, type TrackDetail, type TrackworkCluster } from './trackworkGeometry.js';
import type { CompiledEdge, SwitchRuntimeState, Vec2 } from './types.js';

/** Ordinary sleepers outside joint work zones. Shared by Canvas and SVG. */
export function* ordinarySleepers(compiled:Record<string,CompiledEdge>, detail:TrackDetail) {
  const {gauge,railHead,bearerEnd,bearerPitch}=detail.dimensions;
  const half=gauge/2+railHead+bearerEnd, seat=(gauge+railHead)/2;
  for(const edge of Object.values(compiled)) {
    for(let i=1; i*bearerPitch<edge.length; i++) {
      const s=edge.edge.fromNodeId==='S'?i*bearerPitch:edge.length-i*bearerPitch;
      if (!detail.exclusions.isExcluded(edge.edge.id,s)) yield {p:sampleEdge(edge,s),i,half,seat};
    }
  }
}

export function* activeChannels(cluster:TrackworkCluster, states:Record<string,SwitchRuntimeState>) {
  for (const band of cluster.channels) {
    const sw=band.nodeId?states[band.nodeId]:undefined;
    if (band.kind==='movingK' && sw?.moving) continue;
    if (band.route!==undefined && sw && activeIndex(sw)!==band.route) continue;
    yield band;
  }
  for(const pair of cluster.blades) {
    const sw=states[pair.nodeId];
    if(sw.moving)continue;
    const route=activeIndex(sw);
    if(pair.branchRoutes.includes(route))yield pair.channels[1];
    else if(pair.straightRoutes.includes(route))yield pair.channels[0];
  }
}

export function bladeOutlines(pair:BladePair, sw:SwitchRuntimeState) {
  const t=bladeThrow(pair,sw);
  const support=pair.supportRoute===undefined?0:routeWeight(sw,pair.supportRoute);
  return [pair.straight,pair.diverging].map((leaf,i)=>{
    const open=i?1-t:t;
    const outer:Vec2[]=[],inner:Vec2[]=[],center:Vec2[]=[];
    for(const p of leaf.sections) {
      const dx=open*p.shift.x+support*(p.supportShift?.x??0);
      const dy=open*p.shift.y+support*(p.supportShift?.y??0);
      outer.push({x:p.outer.x+dx,y:p.outer.y+dy});
      inner.push({x:p.inner.x+dx,y:p.inner.y+dy});
      center.push({x:(p.outer.x+p.inner.x)/2+dx,y:(p.outer.y+p.inner.y)/2+dy});
    }
    return {outline:outer.concat(inner.reverse()),center};
  });
}
