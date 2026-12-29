import type { Vec2 } from './types.js';

export interface OutwardSample {
  d: number;
  x: number;
  y: number;
  angle: number; // outward tangent pointing away from switch toe
}

export interface SleeperLine {
  a: Vec2;
  b: Vec2;
}

export type Interval = [number, number];

function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length <= 1) return intervals.map((iv) => [iv[0], iv[1]]);
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged: Interval[] = [[sorted[0][0], sorted[0][1]]];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const last = merged[merged.length - 1];
    if (cur[0] <= last[1] + 1e-4) {
      last[1] = Math.max(last[1], cur[1]);
    } else {
      merged.push([cur[0], cur[1]]);
    }
  }
  return merged;
}

export class RailCutoutRegistry {
  private readonly cutouts = new Map<string, Interval[]>();

  private key(edgeId: string, railSide: 1 | -1): string {
    return `${edgeId}:${railSide}`;
  }

  addCutout(edgeId: string, railSide: 1 | -1, sStart: number, sEnd: number): void {
    const lo = Math.min(sStart, sEnd);
    const hi = Math.max(sStart, sEnd);
    if (hi - lo <= 1e-4) return;
    const k = this.key(edgeId, railSide);
    const arr = this.cutouts.get(k);
    if (arr) arr.push([lo, hi]);
    else this.cutouts.set(k, [[lo, hi]]);
  }

  getMergedCutouts(edgeId: string, railSide: 1 | -1): Interval[] {
    const raw = this.cutouts.get(this.key(edgeId, railSide));
    return raw ? mergeIntervals(raw) : [];
  }

  /** Returns the complement intervals where ordinary steel rails should be drawn (`lineCap='butt'`). */
  getVisibleSpans(edgeId: string, railSide: 1 | -1, edgeLength: number): Interval[] {
    const cuts = this.getMergedCutouts(edgeId, railSide);
    if (cuts.length === 0) return [[0, edgeLength]];
    const spans: Interval[] = [];
    let cursor = 0;
    for (const [c0, c1] of cuts) {
      if (c0 > cursor + 1e-3) {
        spans.push([cursor, Math.min(edgeLength, c0)]);
      }
      cursor = Math.max(cursor, c1);
    }
    if (cursor < edgeLength - 1e-3) {
      spans.push([cursor, edgeLength]);
    }
    return spans;
  }

  countCutoutsForEdge(edgeId: string): number {
    return (
      this.getMergedCutouts(edgeId, 1).length +
      this.getMergedCutouts(edgeId, -1).length
    );
  }
}

export class SleeperExclusionRegistry {
  private readonly zones = new Map<string, Interval[]>();

  addExclusion(edgeId: string, sStart: number, sEnd: number): void {
    const lo = Math.min(sStart, sEnd);
    const hi = Math.max(sStart, sEnd);
    if (hi - lo <= 1e-4) return;
    const arr = this.zones.get(edgeId);
    if (arr) arr.push([lo, hi]);
    else this.zones.set(edgeId, [[lo, hi]]);
  }

  getMergedExclusions(edgeId: string): Interval[] {
    const raw = this.zones.get(edgeId);
    return raw ? mergeIntervals(raw) : [];
  }

  isExcluded(edgeId: string, s: number): boolean {
    const raw = this.zones.get(edgeId);
    if (!raw) return false;
    for (let i = 0; i < raw.length; i++) {
      if (s >= raw[i][0] - 1e-4 && s <= raw[i][1] + 1e-4) return true;
    }
    return false;
  }
}

export function offsetPoint(p: OutwardSample, normalOffset: number): Vec2 {
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * normalOffset, y: p.y + ny * normalOffset };
}

export function sampleAtDist(samples: OutwardSample[], targetD: number): OutwardSample {
  if (samples.length === 0) return { d: 0, x: 0, y: 0, angle: 0 };
  if (targetD <= samples[0].d) return samples[0];
  const last = samples[samples.length - 1];
  if (targetD >= last.d) return last;

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].d <= targetD) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = b.d - a.d || 1;
  const t = (targetD - a.d) / span;
  let diff = b.angle - a.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return {
    d: targetD,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + diff * t,
  };
}

export function segmentIntersection(
  a1: Vec2,
  a2: Vec2,
  b1: Vec2,
  b2: Vec2
): { pt: Vec2; ta: number; tb: number } | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-8) return null;
  const qx = b1.x - a1.x;
  const qy = b1.y - a1.y;
  const ta = (qx * dby - qy * dbx) / denom;
  const tb = (qx * day - qy * dax) / denom;
  if (ta >= 0 && ta <= 1 && tb >= 0 && tb <= 1) {
    return { pt: { x: a1.x + ta * dax, y: a1.y + ta * day }, ta, tb };
  }
  return null;
}

export interface BladeWindow {
  bladeStart: number;
  planedEnd: number;
  bladeEnd: number;
}

// Longitudinal distance is measured from the actual branch origin. A
// monotone envelope discards small backwards excursions in surveyed splines.
export function solveBladeWindow(
  a: OutwardSample[], b: OutwardSample[], limit: number, tip: number, head: number, heel: number
): BladeWindow {
  const end = Math.min(limit, a[a.length - 1].d, b[b.length - 1].d);
  if (!(end > 0)) throw new Error('道岔尖轨的可用长度必须为正');
  const offset = (d: number) => {
    const p = sampleAtDist(a, d);
    const q = sampleAtDist(b, d);
    return Math.abs((q.y - p.y) * Math.cos(p.angle) - (q.x - p.x) * Math.sin(p.angle));
  };
  const inverse = (threshold: number) => {
    let lo = 0;
    for (let s = 0.05; ; s += 0.05) {
      let hi = Math.min(s, end);
      if (offset(hi) >= threshold) {
        for (let j = 0; j < 16; j++) {
          const mid = (lo + hi) / 2;
          if (offset(mid) >= threshold) hi = mid;
          else lo = mid;
        }
        return hi;
      }
      if (hi === end) return end;
      lo = hi;
    }
  };
  const bladeEnd = inverse(heel);
  const bladeStart = inverse(tip);
  if (bladeStart >= bladeEnd) throw new Error('道岔分支在咽喉前未达到尖端偏距');
  const planedEnd = Math.min(inverse(head), bladeEnd);
  return { bladeStart, bladeEnd, planedEnd };
}

export interface BladeSection {
  stock: Vec2;
  outer: Vec2;
  inner: Vec2;
  shift: Vec2;
  supportShift?: Vec2;
  width: number;
  s: number;
}

export interface BladeLeaf {
  side: 1 | -1;
  sections: BladeSection[];
}

export const smoothStep = (t: number) => t * t * (3 - 2 * t);

export function formBlade(
  own: OutwardSample[], stock: OutwardSample[], side: 1 | -1, window: BladeWindow,
  halfSpacing: number, head: number, travel: number
): BladeLeaf {
  const { bladeStart: start, bladeEnd: end, planedEnd } = window;
  const sections: BladeSection[] = [];
  const steps = Math.max(24, Math.ceil((end - start) / 0.075));
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const s = start + u * (end - start);
    const p = sampleAtDist(own, s);
    const q = sampleAtDist(stock, s);
    const taper = smoothStep(Math.min(1, (s - start) / (planedEnd - start)));
    const nominal = 0.001 + (head - 0.001) * taper;
    const contact = offsetPoint(q, side * (halfSpacing - head / 2));
    const target = offsetPoint(p, side * (halfSpacing + head / 2));
    const nx = side * Math.sin(q.angle);
    const ny = -side * Math.cos(q.angle);
    const dx = target.x - contact.x;
    const dy = target.y - contact.y;
    const correction = Math.max(0, -(dx * nx + dy * ny));
    const outer = taper === 1 && correction === 0 ? target : {
      x: contact.x + (dx + correction * nx) * taper,
      y: contact.y + (dy + correction * ny) * taper,
    };
    // Plane the gauge side to fit the curved stock face. Measuring from the
    // full-width target keeps the heel exactly constant at large map coordinates.
    const room = head + side * ((outer.y - target.y) * Math.cos(p.angle)
      - (outer.x - target.x) * Math.sin(p.angle));
    const width = Math.max(0.001, Math.min(nominal, room));
    const inner = { x: outer.x + side * Math.sin(p.angle) * width, y: outer.y - side * Math.cos(p.angle) * width };
    const gap = travel * (1 - smoothStep(u));
    sections.push({ stock: contact, outer, inner, width, s, shift: { x: nx * gap, y: ny * gap } });
  }
  return { side, sections };
}
