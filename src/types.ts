export interface Vec2 {
  x: number;
  y: number;
}

export interface Pose {
  x: number;
  y: number;
  angle: number; // radians
}

export type TrackNodeKind = 'switch' | 'buffer' | 'portal' | 'junction' | 'crossing';
export type SwitchPosition = 'straight' | 'diverging';
export type TurnoutNumber = 6 | 8 | 9 | 12 | 16;
export type TrackworkAssemblyKind =
  | 'simple_turnout' | 'symmetric_wye' | 'curved_wye'
  | 'symmetric_three_way' | 'asymmetric_three_way' | 'single_slip'
  | 'double_slip_inside' | 'double_slip_outside'
  | 'diamond_crossing' | 'movable_point_diamond'
  | 'crossover' | 'scissors_crossover' | 'gauntlet_track';

export interface NodePortRoute {
  id: string;
  index: number;
  edgePair: [string, string];
  kind: 'through' | 'diverging';
  turnoutNumber: TurnoutNumber | null;
  maxSpeedKmh: number | null; // null leaves line, vehicle and curvature limits in force
  curveResistanceFactor: number;
}

export interface TrackworkAssembly {
  id: string;
  kind: TrackworkAssemblyKind;
  nodeIds: string[];
  edgeIds: string[];
  clearanceGroupId?: string;
}

export interface SwitchConfig {
  facingEdgeId: string;
  straightEdgeId: string;
  divergingEdgeId: string;
  initialState: SwitchPosition | 'normal' | 'reverse';
  turnoutNumber?: TurnoutNumber;
  throwDurationSec?: number;
}

export interface CrossingConfig {
  pairA: [string, string];
  pairB: [string, string];
}

/** Drawing dimensions in metres. Overrides describe the permanent way, independently of signalling. */
export interface TrackworkDimensions {
  gauge: number;
  railHead: number;
  guardGap: number;
  crossingGap: number;
  flareGap: number;
  switchGap: number;
  throw: number;
  tipOffset: number;
  heelOffset: number;
  bearerPitch: number;
  bearerEnd: number;
}

export interface TrackNode {
  id: string;
  name?: string;
  kind: TrackNodeKind;
  pos: Vec2;
  assemblyKind?: TrackworkAssemblyKind;
  routes?: NodePortRoute[];
  initialRouteIndex?: number;
  turnoutNumber?: TurnoutNumber;
  bladeOffsetM?: number;
  outsideBlades?: boolean;
  trackwork?: Partial<Omit<TrackworkDimensions, 'gauge' | 'railHead' | 'bearerPitch' | 'bearerEnd'>>;
  switchConfig?: SwitchConfig;
  crossingConfig?: CrossingConfig;
}

export type EdgeGeometry =
  | { type: 'line' }
  | { type: 'quadratic'; control: Vec2 }
  | { type: 'cubic'; control1: Vec2; control2: Vec2 }
  | { type: 'polyline'; points: Vec2[] };

export interface MapBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SwitchRuntimeState {
  nodeId: string;
  position: SwitchPosition;
  targetPosition: SwitchPosition;
  routeIndex?: number; // multi-position devices; binary machines use the legacy fields
  targetRouteIndex?: number;
  startBladePos?: number;
  startRouteWeights?: number[];
  bladePos: number; // continuous 0.0 (straight) .. 1.0 (diverging)
  moving: boolean;
  progress: number; // 0..1 remaining-travel progress
  throwDurationSec: number;
}

export interface ArcSample {
  s: number;
  x: number;
  y: number;
  angle: number;
}

export interface CompiledEdge {
  edge: TrackEdge;
  samples: ArcSample[];
  length: number;
  bbox: MapBounds;
}

export interface TrackEdge {
  id: string;
  /** Consecutive pieces of one drawn line have the same owner and orientation. */
  centerlineId?: string;
  fromNodeId: string;
  toNodeId: string;
  geometry: EdgeGeometry;
}

export interface TrackLayout {
  trackwork?: Partial<TrackworkDimensions> & { profile?: string };
  nodes: TrackNode[];
  edges: TrackEdge[];
  assemblies?: TrackworkAssembly[];
  facilities?: {kind: "expansion_joint"; bridgeId: string; edgeId: string; s: number}[];
}
