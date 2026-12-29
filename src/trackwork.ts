import type {
  NodePortRoute, SwitchRuntimeState,
  TrackNode, TrackworkAssemblyKind, TurnoutNumber,
} from './types.js';

export const TURNOUT_STANDARDS = {
  6: { maxSpeedKmh: 25, curveResistanceFactor: 1.80 },
  8: { maxSpeedKmh: 25, curveResistanceFactor: 1.45 },
  9: { maxSpeedKmh: 30, curveResistanceFactor: 1.30 },
  12: { maxSpeedKmh: 45, curveResistanceFactor: 1.15 },
  16: { maxSpeedKmh: 60, curveResistanceFactor: 1.08 },
} as const;

export const TURNOUT_NUMBERS: readonly TurnoutNumber[] = [6, 8, 9, 12, 16];

// Turnouts use [toe, branch ...]. Crossings use cyclic ports A,B,C,D.
export function makePortRoutes(
  kind: TrackworkAssemblyKind,
  ports: string[],
  number: TurnoutNumber = 8
): NodePortRoute[] {
  const routes: NodePortRoute[] = [];
  const add = (a: number, b: number, diverging = false) => {
    if (!ports[a] || !ports[b]) throw new Error(`${kind} 缺少端口`);
    const index = routes.length;
    routes.push({
      id: `r${index}`, index, edgePair: [ports[a], ports[b]],
      kind: diverging ? 'diverging' : 'through',
      turnoutNumber: kind === 'diamond_crossing' ? null : number,
      ...(diverging ? TURNOUT_STANDARDS[number] : { maxSpeedKmh: null, curveResistanceFactor: 1 }),
    });
  };
  switch (kind) {
    case 'simple_turnout':
    case 'symmetric_wye':
    case 'curved_wye':
      add(0, 1, kind !== 'simple_turnout');
      add(0, 2, true);
      break;
    case 'symmetric_three_way':
    case 'asymmetric_three_way':
      add(0, 1, true);
      add(0, 2);
      add(0, 3, true);
      break;
    case 'diamond_crossing':
    case 'movable_point_diamond':
    case 'single_slip':
    case 'double_slip_inside':
    case 'double_slip_outside':
      add(0, 2);
      add(1, 3);
      if (kind.includes('slip')) add(0, 3, true);
      if (kind.startsWith('double_slip')) add(1, 2, true);
      break;
    default:
      throw new Error(`${kind} 由多个节点或轨道段组成`);
  }
  return routes;
}

export function nodeRoutes(node: TrackNode): NodePortRoute[] {
  if (node.routes) return node.routes;
  const sw = node.switchConfig;
  if (sw) return makePortRoutes(node.assemblyKind ?? 'simple_turnout',
    [sw.facingEdgeId, sw.straightEdgeId, sw.divergingEdgeId], node.turnoutNumber ?? sw.turnoutNumber);
  const cr = node.crossingConfig;
  if (cr) return makePortRoutes(node.assemblyKind ?? 'diamond_crossing',
    [cr.pairA[0], cr.pairB[0], cr.pairA[1], cr.pairB[1]], node.turnoutNumber);
  return [];
}

export function activeIndex(sw: SwitchRuntimeState) {
  return sw.routeIndex ?? Number(sw.position === 'diverging');
}

export function targetIndex(sw: SwitchRuntimeState) {
  return sw.targetRouteIndex ?? Number(sw.targetPosition === 'diverging');
}

export function bladeTarget(sw: SwitchRuntimeState, count: number): number {
  return targetIndex(sw) / (count - 1);
}

// Interrupting a multi-way throw must preserve every actuator's current position.
// A single scalar cannot describe a transition directly from e.g. route 3 to 0.
export function routeWeight(sw: SwitchRuntimeState, index: number): number {
  if (sw.routeIndex === undefined) return index === 1 ? sw.bladePos : 1 - sw.bladePos;
  if (!sw.moving) return Number(sw.routeIndex === index);
  const start = sw.startRouteWeights?.[index] ?? Number(sw.routeIndex === index);
  const t = sw.progress * sw.progress * (3 - 2 * sw.progress);
  return start + (Number(targetIndex(sw) === index) - start) * t;
}

export function driveSwitch(sw: SwitchRuntimeState, count: number, index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= count) throw new Error('道岔目标路由不存在');
  if (targetIndex(sw) === index && (sw.moving || activeIndex(sw) === index)) return;
  sw.targetPosition = index === 0 ? 'straight' : 'diverging';
  if (count > 2) {
    sw.startRouteWeights = Array.from({ length: count }, (_, i) => routeWeight(sw, i));
    sw.targetRouteIndex = index;
    sw.startBladePos = sw.bladePos;
  }
  sw.moving = true;
  sw.progress = count > 2 ? 0 : 1 - Math.abs(bladeTarget(sw, count) - sw.bladePos);
}

export function createSwitch(node: TrackNode, route = 0, seconds = 0.65): SwitchRuntimeState {
  const count = nodeRoutes(node).length;
  if (!Number.isInteger(route) || route < 0 || route >= count || count < 2) throw new RangeError('Invalid route');
  if (!(seconds > 0 && Number.isFinite(seconds))) throw new RangeError('Invalid throw duration');
  const position = route === 0 ? 'straight' : 'diverging';
  return {
    nodeId: node.id, position, targetPosition: position, moving: false, progress: 1,
    throwDurationSec: seconds, bladePos: route / (count - 1),
    ...(count > 2 ? { routeIndex: route, targetRouteIndex: route } : {}),
  };
}

export function advanceSwitch(sw: SwitchRuntimeState, count: number, dt: number) {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Invalid time step');
  if (!sw.moving) return;
  sw.progress = Math.min(1, sw.progress + dt / sw.throwDurationSec);
  const target = bladeTarget(sw, count);
  const start = count > 2 ? sw.startBladePos! : 1 - target;
  sw.bladePos = start + (target - start) * sw.progress;
  if (sw.progress === 1) {
    sw.position = sw.targetPosition;
    sw.bladePos = target;
    if (count > 2) sw.routeIndex = sw.targetRouteIndex;
    sw.moving = false;
  }
}
