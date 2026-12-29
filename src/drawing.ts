import { inspectGeometry } from './diagnostics.js';
import { compileMapEdges, sampleEdge } from './geometry.js';
import { getTrackDetail } from './trackworkGeometry.js';
import { makePortRoutes } from './trackwork.js';
import { segmentIntersection } from './turnoutPrimitives.js';
import type { TrackLayout, TrackNode, Vec2, TrackEdge, TrackworkAssemblyKind } from './types.js';

export interface Centerline { id: string; points: Vec2[] }
export interface Junction {
  nodeId: string;
  kind: TrackworkAssemblyKind;
  /** Smaller angle between crossing lines, or the opening of two branches. */
  angleDeg: number;
  lines: string[];
}
export type DiagnosticCode = 'wide-angle' | 'sharp-joint' | 'missing-crossing' |
  'flange-blocked' | 'missing-support' | 'motion-conflict' | 'compound-clearance' | 'extra-crossing' | 'heel-clearance' | 'blade-clearance' | 'overlap' | 'invalid-junction' | 'loop';

export interface TrackDiagnostic {
  code: DiagnosticCode;
  level: 'warning' | 'error';
  message: string;
  point: Vec2;
  nodeId?: string;
  otherNodeId?: string;
  /** Second end of an overlap or the nearest conflicting part, in metres. */
  related?: Vec2;
  angleDeg?: number;
  distanceM?: number;
  /** Index in diagnoseTrack().routes and side relative to travel. */
  routeIndex?: number;
  side?: -1 | 1;
  count?: number;
  expected?: number;
}

export class GeometryInputError extends Error {
  constructor(public readonly diagnostic: TrackDiagnostic) {
    super(diagnostic.message);
    this.name = 'GeometryInputError';
  }
}

export interface DrawingOptions {
  gauge?: number;
  /** In metres. The editor does its own screen-space snapping. */
  snapM?: number;
}
export const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
const diff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const degrees = (angle: number) => Math.abs(angle) * 180 / Math.PI;
const EPS = 1e-5;

export function projectOnSegment(p: Vec2, a: Vec2, b: Vec2) {
  const x = b.x - a.x, y = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x*x + y*y || 1)));
  return { x: a.x + x * t, y: a.y + y * t };
}

export function closestLine(p: Vec2, lines: Centerline[], limit: number) {
  let best: { point: Vec2; id: string; distance: number } | undefined;
  for (const { id, points } of lines) for (let i = 1; i < points.length; i++) {
    const point = projectOnSegment(p, points[i - 1], points[i]);
    const d = distance(point, p);
    if (d <= limit && (!best || d < best.distance)) best = { point, id, distance: d };
  }
  return best;
}

/** Quadratic interpolating start, the dragged point at t=.5, and end. */
export function curveThrough(start: Vec2, middle: Vec2, end: Vec2): Vec2[] {
  const steps = 2 * Math.max(12, Math.min(200, Math.ceil((distance(start, middle) + distance(end, middle)) / .76)));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, a = (1 - t) * (1 - 2 * t), b = 4 * (1 - t) * t, c = t * (2 * t - 1);
    return { x: a * start.x + b * middle.x + c * end.x, y: a * start.y + b * middle.y + c * end.y };
  });
}

export function smoothStroke(raw: Vec2[], tolerance: number) {
  if (raw.length < 3) return raw;
  // Shorten the sampled pointer path, then corner-cut with fixed endpoints.
  const keep = new Set([0, raw.length - 1]);
  const pending = [[0, raw.length - 1]];
  while (pending.length) {
    const [a, b] = pending.pop()!;
    let max = tolerance, index = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distance(raw[i], projectOnSegment(raw[i], raw[a], raw[b]));
      if (d > max) { index = i; max = d; }
    }
    if (index !== -1) { keep.add(index); pending.push([a, index], [index, b]); }
  }
  let points = raw.filter((_, i) => keep.has(i));
  if (points.length === 2) return points;
  for (let pass = 0; pass < 3; pass++) {
    const out = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      for (const t of [.25, .75]) out.push({ x: a.x + (b.x - a.x)*t, y: a.y + (b.y - a.y)*t });
    }
    out.push(points.at(-1)!);
    points = out;
  }
  return points;
}

type Ray = { edge: string; heading: number; line: string; bend: number };
function classify(node: TrackNode, rays: Ray[]): Junction {
  const spread = (a: Ray, b: Ray) => degrees(diff(a.heading, b.heading));
  const oppositeError = (a: Ray, b: Ray) => 180 - spread(a, b);
  // A toe has all other ports in the opposite half-plane. A diamond
  // instead has two near-opposite pairs. This is invariant to stroke order.
  const stem = rays.find(a => rays.every(b => a === b || spread(a, b) > 95));
  let kind: TrackworkAssemblyKind;
  let ports: Ray[];
  let angleDeg: number;
  if (stem) {
    const offset = (r: Ray) => diff(r.heading, stem.heading + Math.PI);
    const arms = rays.filter(r => r !== stem).sort((a, b) => offset(a) - offset(b));
    if (arms.length === 2) {
      const [a, b] = arms;
      angleDeg = spread(a, b);
      const curved = rays.some(r => Math.abs(r.bend) > .015);
      const balanced = offset(a) * offset(b) < 0 && Math.abs(offset(a) + offset(b)) < .25 * Math.abs(diff(a.heading, b.heading));
      kind = curved ? 'curved_wye' : balanced ? 'symmetric_wye' : 'simple_turnout';
      if (Math.abs(offset(b)) < Math.abs(offset(a))) arms.reverse();
    } else {
      kind = 'symmetric_three_way';
      angleDeg = Math.min(spread(arms[0], arms[1]), spread(arms[1], arms[2]));
    }
    ports = [stem, ...arms];
  } else if (rays.length === 4) {
    const first = rays[0];
    const pairs = rays.slice(1).map(other => {
      const [a, b] = rays.filter(r => r !== first && r !== other);
      return { other, a, b, cost: oppositeError(first, other) + oppositeError(a, b) };
    }).sort((a, b) => a.cost - b.cost);
    const { other, a, b, cost } = pairs[0];
    if (cost > 60) throw new Error(node.id + ' 的四个方向无法配成两条贯通线，请调整分支');
    const [second, fourth] = spread(first, a) <= spread(first, b) ? [a, b] : [b, a];
    ports = [first, second, other, fourth];
    kind = 'diamond_crossing';
    angleDeg = spread(first, second);
  } else {
    throw new Error(node.id + ' 形成了丁字或反向接入，请把支线朝干线的行进方向延伸');
  }
  if (angleDeg < .05) throw new Error(node.id + ' 分支方向重合，请调整曲线或分岔角度');
  node.kind = kind === 'diamond_crossing' ? 'crossing' : 'switch';
  node.assemblyKind = kind;
  node.routes = makePortRoutes(kind, ports.map(r => r.edge));
  for (const r of node.routes) {
    r.turnoutNumber = null; r.maxSpeedKmh = null; r.curveResistanceFactor = 1;
  }
  return { kind, nodeId: node.id, angleDeg, lines: [...new Set(ports.map(r => r.line))] };
}

interface Mark { at: number; node: TrackNode }
interface Segment { a: Vec2; b: Vec2; i: number; path: number; lo: number; hi: number }

/** Planar model: all lines lie at grade. Endpoints on existing edges split them. */
export function inferLayout(input: Centerline[], { gauge = 1.435, snapM = 0 }: DrawingOptions = {}) {
  if (!(Number.isFinite(gauge) && gauge > 0 && Number.isFinite(snapM) && snapM >= 0)) {
    throw new RangeError('Invalid layout dimensions');
  }
  const ids = new Set<string>();
  const paths: Centerline[] = [];
  for (const { id, points } of input) {
    if (!id || ids.has(id)) throw new Error('中心线编号重复或为空');
    ids.add(id);
    if (!points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) throw new Error('坐标必须是有限数');
    const pts = points.filter((p, i) => !i || distance(p, points[i - 1]) > EPS).map(p => ({ ...p }));
    if (pts.length < 2) throw new Error(id + ' 长度不足');
    if (snapM) for (const i of [0, pts.length - 1]) {
      const hit = closestLine(pts[i], paths, snapM);
      if (hit) pts[i] = hit.point;
    }
    paths.push({ id, points: pts });
  }
  const nodes: TrackNode[] = [], edges: TrackEdge[] = [], segments: Segment[] = [];
  const layout: TrackLayout = { nodes, edges, trackwork: { gauge } };
  const origin = new Map<string, string>();
  const marks = paths.map((): Mark[] => []);
  const diagnostics: TrackDiagnostic[] = [];
  function mark(path: number, at: number, pos: Vec2) {
    let node = nodes.find(n => distance(n.pos, pos) < EPS);
    if (!node) {
      node = { id: 'N' + (nodes.length + 1), pos, kind: 'buffer' };
      nodes.push(node);
    }
    marks[path].push({ at, node });
  }
  paths.forEach(({points}, path) => {
    mark(path, 0, points[0]);
    mark(path, points.length - 1, points.at(-1)!);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      segments.push({ a, b, i, path, lo: Math.min(a.x,b.x), hi: Math.max(a.x,b.x) });
    }
  });
  // Sweep the horizontal intervals. A crossing contributes a split on both paths.
  segments.sort((a,b) => a.lo - b.lo);
  for (const [i, p] of segments.entries()) {
    for (let j = i + 1; j < segments.length && segments[j].lo <= p.hi + EPS; j++) {
      const q = segments[j];
      if (p.path === q.path && Math.abs(p.i - q.i) <= 1) continue;
      if (Math.max(p.a.y,p.b.y) < Math.min(q.a.y,q.b.y) - EPS ||
          Math.max(q.a.y,q.b.y) < Math.min(p.a.y,p.b.y) - EPS) continue;
      const hit = segmentIntersection(p.a, p.b, q.a, q.b);
      if (hit) {
        mark(p.path, p.i + hit.ta, hit.pt);
        mark(q.path, q.i + hit.tb, hit.pt);
      } else {
        // The exact intersection routine excludes parallel segments and may
        // round an endpoint just beyond [0,1]. Recover coincident vertices.
        const shared: Vec2[] = [];
        for (const [a, b] of [[p, q], [q, p]]) for (const k of [0, 1]) {
          const point = k ? a.b : a.a;
          if (distance(point, projectOnSegment(point, b.a, b.b)) > EPS) continue;
          const first = shared.find(s=>distance(s,point)>EPS);
          if (first) throw new GeometryInputError({
            code:'overlap', level:'error', point:first, related:point, distanceM:distance(first,point),
            message:'两条中心线有重合段，请从分岔点直接画支线',
          });
          shared.push(point);
          mark(a.path, a.i + k, point);
          mark(b.path, b.i + distance(point,b.a) / distance(b.a,b.b), point);
        }
      }
    }
  }
  const ends = new Map(nodes.map(n => [n.id, [] as TrackEdge[]]));
  paths.forEach(({ id, points }, i) => {
    const cuts = marks[i].sort((a,b) => a.at - b.at);
    for (let j = 1; j < cuts.length; j++) {
      const a = cuts[j - 1], b = cuts[j];
      if (a.node === b.node) {
        if (b.at - a.at > 1e-3) throw new GeometryInputError({
          code:'loop', level:'error', point:a.node.pos, nodeId:a.node.id, message:id + ' 存在自环，请分成两笔绘制',
        });
        continue;
      }
      const inside = points.slice(Math.floor(a.at + 1e-7) + 1, Math.ceil(b.at - 1e-7));
      const e: TrackEdge = {
        id: 'E' + (edges.length + 1), fromNodeId: a.node.id, toNodeId: b.node.id, centerlineId: id,
        geometry: inside.length ? { type: 'polyline', points: inside } : { type: 'line' },
      };
      edges.push(e); origin.set(e.id, id);
      ends.get(a.node.id)!.push(e); ends.get(b.node.id)!.push(e);
    }
  });
  const compiled = compileMapEdges(layout);
  const junctions: Junction[] = [];
  for (const node of nodes) {
    const adjacent = ends.get(node.id)!;
    if (adjacent.length <= 1) continue;
    if (adjacent.length > 4) throw new GeometryInputError({
      code:'invalid-junction', level:'error', point:node.pos, nodeId:node.id,
      message:node.id + ' 汇集超过四个方向，请拆成相邻道岔',
    });
    const rays = adjacent.map(edge => {
      const c = compiled[edge.id];
      const outward = (d: number) => {
        const p = sampleEdge(c, node.id === edge.fromNodeId ? d : c.length - d);
        return Math.atan2(p.y - node.pos.y, p.x - node.pos.x);
      };
      const heading = outward(Math.min(c.length, .8));
      return { edge: edge.id, heading, line: origin.get(edge.id)!, bend: diff(outward(Math.min(c.length, 8)), heading) };
    });
    if (rays.length === 2) {
      node.kind = 'junction';
      const bend=180-degrees(diff(rays[0].heading,rays[1].heading));
      if (bend > 13) diagnostics.push({
        code:'sharp-joint', level:'warning', nodeId:node.id, point:node.pos, angleDeg:bend,
        message:node.id + ' 接头转折较急，可改用曲线',
      });
      continue;
    }
    let junction: Junction;
    try {
      junction=classify(node,rays);
    } catch (err) {
      if (!(err instanceof Error)) throw err;
      throw new GeometryInputError({
        code:'invalid-junction', level:'error', nodeId:node.id, point:node.pos, message:err.message,
      });
    }
    junctions.push(junction);
    if (junction.angleDeg > 25 && node.kind === 'switch') diagnostics.push({
      code:'wide-angle', level:'warning', nodeId:node.id, point:node.pos, angleDeg:junction.angleDeg,
      message:node.id + ' 分岔角较大，请放大查看尖轨',
    });
  }
  return { layout, junctions, diagnostics, warnings:diagnostics.map(d=>d.message), origin };
}

export const CROSSING_KINDS = [
  'diamond_crossing', 'movable_point_diamond', 'single_slip', 'double_slip_inside', 'double_slip_outside',
] as const;
export type CrossingKind = typeof CROSSING_KINDS[number];
export function junctionKey(p: Vec2) {
  return Math.round(p.x * 1000) + '/' + Math.round(p.y * 1000);
}

export function buildDrawing(lines: Centerline[], options: DrawingOptions & {
  crossings?: Record<string, CrossingKind>;
} = {}) {
  const result = inferLayout(lines, options);
  const { layout, junctions, diagnostics } = result;
  const nodes = new Map(layout.nodes.map(n => [n.id, n]));
  for (const j of junctions) {
    const node = nodes.get(j.nodeId)!;
    const choice = options.crossings?.[junctionKey(node.pos)];
    if (j.kind !== 'diamond_crossing' || !choice || choice === j.kind) continue;
    if (!CROSSING_KINDS.includes(choice)) throw new Error('未知交叉形式');
    const [a, b] = node.routes!.map(r => r.edgePair);
    const routes = makePortRoutes(choice, [a[0], b[0], a[1], b[1]]);
    for (const r of routes) {
      r.turnoutNumber = null; r.maxSpeedKmh = null; r.curveResistanceFactor = 1;
    }
    node.routes = routes; node.kind = 'switch';
    node.assemblyKind = j.kind = choice;
  }
  const compiled = compileMapEdges(layout);
  const detail = getTrackDetail(layout, compiled);
  const { devices, diagnostics: local, panelDiagnostics } = inspectGeometry(layout, detail, junctions);
  diagnostics.push(...local);
  return { ...result, warnings: diagnostics.map(d=>d.message), compiled, detail, devices, panelDiagnostics };
}
