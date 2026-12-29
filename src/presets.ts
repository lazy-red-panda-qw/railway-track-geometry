import { TRACK_PROFILES } from './trackStandards.js';
import { makePortRoutes, TURNOUT_NUMBERS } from './trackwork.js';
import type { TrackNode, TrackEdge, TrackLayout, TurnoutNumber } from './types.js';

export const TURNOUT_KINDS = [
  'simple_turnout', 'symmetric_wye', 'curved_wye', 'symmetric_three_way',
  'asymmetric_three_way', 'single_slip', 'double_slip_inside',
  'double_slip_outside', 'diamond_crossing', 'movable_point_diamond',
] as const;
export type TurnoutKind = typeof TURNOUT_KINDS[number];

export interface TurnoutOptions {
  kind: TurnoutKind;
  /** Nominal frog number, or a continuous angle in degrees. */
  number?: TurnoutNumber;
  angleDeg?: number;
  /** In metres. The demonstration presets use 0.9–1.7 m. */
  gauge?: number;
  profile?: string;
}

export const frogAngle = (number: TurnoutNumber) => 2 * Math.atan(1 / (2 * number)) * 180 / Math.PI;

/** One junction centred at (0,0). The four diamond ports are NW, SW, SE, NE. */
export function createTurnout(options: TurnoutOptions): TrackLayout {
  const { kind, gauge, profile = 'CN-1435' } = options;
  if (!TURNOUT_KINDS.includes(kind)) throw new RangeError('Unsupported turnout type');
  if (options.angleDeg != null && options.number != null) throw new Error('Choose either number or angleDeg');
  if (options.number != null && !TURNOUT_NUMBERS.includes(options.number)) throw new RangeError('Unknown frog number');
  const angle = options.angleDeg ?? frogAngle(options.number ?? 9);
  if (!(angle >= 3.5 && angle <= 10)) throw new RangeError('angleDeg must be between 3.5 and 10');
  if (gauge != null && !(gauge >= 0.9 && gauge <= 1.7)) throw new RangeError('Gauge must be between 0.9 and 1.7 m');

  if (!Object.hasOwn(TRACK_PROFILES, profile)) throw new RangeError('Unknown equipment profile');
  const alpha = angle * Math.PI / 180;
  const span = 144;
  const h = span * Math.tan(alpha);
  const split = span * Math.tan(alpha / 2);
  const diamond = kind.includes('diamond') || kind.includes('slip');
  const arms = diamond ? [[-span, -split], [-span, split], [span, split], [span, -split]]
    : kind.includes('three_way') ? [[-span, 0], [span, -h], [span, 0], [span, h]]
    : kind === 'symmetric_wye' ? [[-span, 0], [span, -split], [span, split]]
    : [[-span, 0], [span, 0], [span, h]];
  const ports = arms.map((_, i) => 'ABCD'[i]);
  const routes = makePortRoutes(kind, ports, options.number ?? 9);
  // Continuous angles do not imply a certified frog number or operational speed.
  if (options.angleDeg != null) for (const route of routes) {
    route.turnoutNumber = null;
    route.maxSpeedKmh = null;
    route.curveResistanceFactor = 1;
  }
  // Leave room for the first heel and for the second blade before the crossing.
  const dimensions = TRACK_PROFILES[profile];
  const offset = Math.min(7.5, Math.max(dimensions.heelOffset * 1.08,
    0.30 * (gauge ?? dimensions.gauge)) / Math.tan(alpha));
  const center: TrackNode = {
    id: 'S', pos: { x: 0, y: 0 }, kind: kind === 'diamond_crossing' ? 'crossing' : 'switch',
    assemblyKind: kind, routes,
    ...(kind === 'asymmetric_three_way' ? { bladeOffsetM: offset } : {}),
    ...(kind === 'double_slip_outside' ? { outsideBlades: true } : {}),
  };
  const nodes = [center];
  const edges = arms.map(([x, y], i): TrackEdge => {
    const id = ports[i];
    const curved = kind === 'curved_wye' && x > 0;
    const staggered = kind === 'asymmetric_three_way' && id === 'D';
    if (staggered) y = (span - offset) * Math.tan(alpha);
    nodes.push({ id, pos: { x, y: curved ? y + 28 : y }, kind: 'buffer' });
    return {
      id, fromNodeId: x < 0 ? id : 'S', toNodeId: x < 0 ? 'S' : id,
      geometry: staggered ? { type: 'polyline', points: [{ x: offset, y: 0 }] }
        : curved ? { type: 'quadratic', control: { x: x / 2, y: y / 2 } } : { type: 'line' },
    };
  });
  return { nodes, edges, trackwork: { profile, ...(gauge == null ? {} : { gauge }) } };
}
