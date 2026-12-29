import type { CompiledEdge, Pose, TrackEdge, TrackNode, Vec2, TrackLayout } from './types.js';
import { createMapCache } from './mapCache.js';

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function evalQuadratic(p0: Vec2, p1: Vec2, p2: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

function evalCubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const u = 1 - t;
  const u2 = u * u;
  const t2 = t * t;
  return {
    x: u2 * u * p0.x + 3 * u2 * t * p1.x + 3 * u * t2 * p2.x + t2 * t * p3.x,
    y: u2 * u * p0.y + 3 * u2 * t * p1.y + 3 * u * t2 * p2.y + t2 * t * p3.y,
  };
}

export function compileEdge(
  edge: TrackEdge,
  nodeMap: Map<string, TrackNode>
): CompiledEdge {
  const fromNode = nodeMap.get(edge.fromNodeId);
  const toNode = nodeMap.get(edge.toNodeId);
  if (!fromNode || !toNode) {
    throw new Error(
      `Edge ${edge.id} references missing node (${edge.fromNodeId} -> ${edge.toNodeId})`
    );
  }

  let pts: Vec2[];
  switch (edge.geometry.type) {
    case 'line':
      pts = [fromNode.pos, toNode.pos];
      break;
    case 'quadratic': {
      const steps = 64;
      pts = [];
      for (let i = 0; i <= steps; i++) {
        pts.push(
          evalQuadratic(fromNode.pos, edge.geometry.control, toNode.pos, i / steps)
        );
      }
      break;
    }
    case 'cubic': {
      const steps = 96;
      pts = [];
      for (let i = 0; i <= steps; i++) {
        pts.push(
          evalCubic(
            fromNode.pos,
            edge.geometry.control1,
            edge.geometry.control2,
            toNode.pos,
            i / steps
          )
        );
      }
      break;
    }
    case 'polyline': {
      pts = [fromNode.pos, ...edge.geometry.points, toNode.pos];
      break;
    }
  }

  // Deduplicate identical adjacent points
  const clean: Vec2[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (dist(clean[clean.length - 1], pts[i]) > 1e-6) {
      clean.push(pts[i]);
    }
  }
  if (clean.length < 2) {
    throw new RangeError('Zero-length track: ' + edge.id);
  }

  const samples = [];
  let accum = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < clean.length; i++) {
    if (i > 0) {
      accum += dist(clean[i - 1], clean[i]);
    }
    const prev = i > 0 ? clean[i - 1] : clean[i];
    const next = i < clean.length - 1 ? clean[i + 1] : clean[i];
    const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const pt = clean[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
    samples.push({ s: accum, x: pt.x, y: pt.y, angle });
  }

  return {
    edge,
    samples,
    length: accum,
    bbox: { minX, maxX, minY, maxY },
  };
}

const compiledEdgesCache = createMapCache<Record<string, CompiledEdge>>();

export function compileMapEdges(map: TrackLayout): Record<string, CompiledEdge> {
  const cached = compiledEdgesCache.get(map);
  if (cached) return cached;
  const nodeMap = new Map<string, TrackNode>();
  for (const n of map.nodes) {
    nodeMap.set(n.id, n);
  }
  const result: Record<string, CompiledEdge> = Object.create(null);
  for (const e of map.edges) {
    result[e.id] = compileEdge(e, nodeMap);
  }
  compiledEdgesCache.set(map, result);
  return result;
}

export function sampleEdge(compiled: CompiledEdge, rawS: number): Pose {
  const { samples, length } = compiled;
  const s = Math.max(0, Math.min(length, rawS));
  if (samples.length === 1) {
    return { x: samples[0].x, y: samples[0].y, angle: samples[0].angle };
  }
  if (s <= 0) {
    return { x: samples[0].x, y: samples[0].y, angle: samples[0].angle };
  }
  if (s >= length) {
    const last = samples[samples.length - 1];
    return { x: last.x, y: last.y, angle: last.angle };
  }

  // Binary search segment
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = b.s - a.s;
  const t = span > 1e-9 ? (s - a.s) / span : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}
