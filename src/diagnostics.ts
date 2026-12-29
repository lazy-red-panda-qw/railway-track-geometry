import type { Junction, TrackDiagnostic } from './drawing.js';
import { deviceRoute, inspectRoute, type RoutePlan, type TrackNetwork } from './passage.js';
import { nodeRoutes } from './trackwork.js';
import type { TrackDetail } from './trackworkGeometry.js';
import type { TrackLayout, Vec2 } from './types.js';

const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x-b.x, a.y-b.y);

export function inspectGeometry<T extends Pick<Junction, 'nodeId' | 'kind'>>(
  layout: TrackLayout, detail: TrackDetail, junctions: T[],
) {
  const diagnostics: TrackDiagnostic[] = [];
  const nodes = new Map(layout.nodes.map(n => [n.id, n]));
  const devices = junctions.map(j => {
    const node = nodes.get(j.nodeId)!;
    const cluster = detail.clusters.find(c => c.members.includes(j.nodeId))!;
    const crossings = cluster.crossings.filter(c => c.nodeId === j.nodeId);
    const blades = cluster.blades.filter(b => b.nodeId === j.nodeId);
    const expected = j.kind === 'double_slip_outside' ? 8 :
      j.kind.includes('diamond') || j.kind.includes('slip') ? 4 :
      j.kind.includes('three_way') ? 3 : 1;
    if (crossings.length !== expected) {
      const missing=crossings.length < expected;
      diagnostics.push({
        code:missing?'missing-crossing':'extra-crossing', level:'warning', point:node.pos, nodeId:j.nodeId,
        count:crossings.length, expected,
        message:missing ? j.nodeId + ' 仅生成 ' + crossings.length + '/' + expected +
          ' 处辙叉，尝试加长支线、拉开间距或增大夹角' : j.nodeId + ' 出现额外交叉，请检查曲线走向',
      });
    }
    if (j.kind==='double_slip_inside' || j.kind==='single_slip') {
      let closest: TrackDiagnostic | undefined;
      for(const f of crossings) if(f.kind==='K') for(const b of blades) {
        for(const leaf of [b.straight,b.diverging]){
          const point=leaf.sections.at(-1)!.outer;
          const distanceM=distance(point,f.center);
          if(distanceM < (closest?.distanceM ?? .25)) closest={
            code:'heel-clearance', level:'warning', point, related:f.center, distanceM, nodeId:j.nodeId,
            message:j.nodeId + ' 的尖轨跟端过近，建议减小交角或改用外置交分',
          };
        }
      }
      if (closest) diagnostics.push(closest);
    }
    return { ...j, node, crossings, blades, cluster: cluster.id };
  });
  for (const d of devices) for (const crossing of d.crossings) {
    for (const other of devices) {
      if (other === d || other.cluster !== d.cluster) continue;
      let closest: Vec2 | undefined;
      let distanceM=.25;
      for(const pair of other.blades) for(const leaf of [pair.straight,pair.diverging]) {
        for(const section of leaf.sections){
          const d=distance(section.outer,crossing.center);
          if (d<distanceM){distanceM=d; closest=section.outer;}
        }
      }
      if (closest) diagnostics.push({
        code:'blade-clearance', level:'warning', nodeId:d.nodeId, otherNodeId:other.nodeId,
        point:crossing.center, related:closest, distanceM,
        message:d.nodeId + ' 的辙叉接近 ' + other.nodeId + ' 的活动尖轨，请拉开间距',
      });
    }
  }
  // Keep local device warnings stable. A separate list identifies panel-wide
  // hazards, including physical conflicts which have no pre-existing frog.
  const panelDiagnostics:TrackDiagnostic[]=[];
  for(const c of detail.motionConflicts){
    const pair=detail.turnoutPairs.find(p=>p.reason==='motion' && p.point===c.point);
    const other=c.otherNodeId??(pair && (pair.first===c.nodeId?pair.second:pair.first));
    const nearby = diagnostics.find(d => d.code === 'blade-clearance' &&
      d.otherNodeId === c.nodeId && d.nodeId === other);
    if (nearby) {
      // A measured overlap is stronger than a proximity warning. Keep its coordinates and code.
      nearby.level = 'error';
      continue;
    }
    const name=c.part==='blade'?'尖轨':'可动心轨';
    panelDiagnostics.push({code:'motion-conflict',level:'error',nodeId:c.nodeId,otherNodeId:other,
      point:c.point,message:c.nodeId+' 的'+name+'运动范围与 '+(c.edgeId??other)+' 相交，请调整节点或偏角'});
  }
  for(const p of detail.turnoutPairs)if(p.kind==='conflict' && p.reason!=='motion' && p.point){
    panelDiagnostics.push({code:'compound-clearance',level:'error',nodeId:p.first,otherNodeId:p.second,
      point:p.point,message:p.first+' / '+p.second+' 无法布置共用辙叉，请调整曲线或间距'});
  }
  return { devices, diagnostics, panelDiagnostics };
}

export interface DiagnosticOptions {
  /** Default: every local device route. Pass an explicit list to inspect an itinerary or pair. */
  routes?: 'all' | 'none' | readonly RoutePlan[];
  /** Positions of switches outside each route plan. */
  settings?: Record<string, number>;
}

type DiagnosticNetwork = TrackNetwork & {
  diagnostics?: TrackDiagnostic[];
  panelDiagnostics?: TrackDiagnostic[];
};

/** Combine structural findings and sampled passage in one report, without mutating the layout. */
export function diagnoseTrack(n: DiagnosticNetwork, options: DiagnosticOptions = {}) {
  const { layout, detail } = n;
  const devices = layout.nodes.filter(node => node.kind === 'switch' || node.kind === 'crossing');
  const diagnostics: TrackDiagnostic[] = [];
  if (n.diagnostics && n.panelDiagnostics) {
    diagnostics.push(...n.diagnostics, ...n.panelDiagnostics);
  } else {
    const geometry = inspectGeometry(layout, detail, devices.map(node => ({
      nodeId: node.id,
      kind: node.assemblyKind ?? (node.kind === 'crossing' ? 'diamond_crossing' : 'simple_turnout'),
    })));
    diagnostics.push(...geometry.diagnostics, ...geometry.panelDiagnostics);
  }
  const selected = options.routes ?? 'all';
  const plans = selected === 'none' ? [] : selected === 'all'
    ? devices.flatMap(node => nodeRoutes(node).map(route => deviceRoute(n, node.id, route.index)))
    : selected;
  const routes = plans.map((plan, routeIndex) => {
    const result = inspectRoute(n, plan, options.settings);
    for (const issue of result.issues) {
      // Motion and fit failures already have a physical location in the panel summary.
      if (issue.kind !== 'flange' && issue.kind !== 'support') continue;
      const flange = issue.kind === 'flange';
      diagnostics.push({
        code: flange ? 'flange-blocked' : 'missing-support', level: 'error',
        routeIndex, side: issue.side, point: issue.point, related: issue.end, distanceM: issue.lengthM,
        message: plan.edges.join(' → ') + (flange ? ' 轮缘槽受阻' : ' 轮面缺少支撑'),
      });
    }
    return { plan, ...result };
  });
  const errors = diagnostics.filter(d => d.level === 'error');
  const warnings = diagnostics.filter(d => d.level === 'warning');
  return { diagnostics, errors, warnings, routes, clear: !errors.length && routes.every(r => r.clear) };
}
