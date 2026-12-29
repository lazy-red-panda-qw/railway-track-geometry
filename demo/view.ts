import {
  buildTrack, createTurnout, createSwitch, nodeRoutes,
  type TurnoutOptions, type Vec2, type CompiledEdge, type TrackworkCluster, type SwitchRuntimeState,
} from '../src/index.js';
import { ordinarySleepers } from '../src/railParts.js';
import { tr } from './lang.js';
import { drawBearers, drawSteelLayer } from './steelLayer.js';

export function model(options: TurnoutOptions, selected: number) {
  const layout = createTurnout(options);
  const { compiled, detail } = buildTrack(layout);
  const node = layout.nodes[0];
  const routes = nodeRoutes(node);
  const sw = createSwitch(node, selected);
  const cluster = detail.clusters[0];
  const fixed = node.kind === 'crossing';
  const diamond = options.kind.includes('slip') || options.kind.includes('diamond');
  const tip = cluster.blades[0]?.straight.sections[0].outer;
  const acute = cluster.crossings.find(c => c.kind === 'V')!.center;
  const middle = cluster.crossings.find(c => c.kind !== 'V')?.center;
  const guard = [...cluster.guards].sort((a, b) => b.points.length - a.points.length)[0];
  const features: [string, Vec2][] = [];
  if (cluster.hearts.length) {
    const hearts = cluster.crossings.filter(c => c.kind === 'movingK');
    features.push(['上侧心轨', hearts[0].center], ['下侧心轨', hearts[1].center]);
  }
  if (tip) features.push(['尖轨', tip]);
  features.push(['锐角辙叉', acute]);
  if (middle && !cluster.hearts.length) features.push(['钝角辙叉', middle]);
  if (features.length < 3) {
    if (guard) features.push(['护轨', guard.points[Math.floor(guard.points.length / 2)]]);
    else features.push(['岔枕', cluster.bearers[0].a]);
  }
  const reach = Math.max(...cluster.crossings.map(c => Math.abs(c.center.x)),
    ...cluster.blades.map(b => Math.abs(b.origin.x)));
  const span = diamond ? 3.35 * reach : Math.max(22, 2.35 * reach);
  const center = { x: diamond ? 0 : reach * 0.65,
    y: ['simple_turnout', 'curved_wye'].includes(options.kind) ? detail.dimensions.gauge * 0.7 : 0 };
  return { layout, compiled, detail, cluster, routes, sw, fixed, features, center, span,
    rotation: diamond ? -0.175 : options.kind.includes('three_way') ? -0.065 :
      options.kind === 'symmetric_wye' ? -0.10 : -0.21 };
}

export type Model = ReturnType<typeof model>;
export type Layers = { track: boolean; ties: boolean; notes: boolean; grid: boolean };
export interface Camera { x: number; y: number; zoom: number }
type Ctx = CanvasRenderingContext2D;
const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

export function frame(canvas: HTMLCanvasElement, m: Model, cam: Camera, close = false) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const mobile = w < 600;
  const angle = close ? m.rotation : m.rotation * Math.min(1, Math.max(.12, (h - 205) / (w * .32)));
  const a = Math.cos(angle), b = Math.sin(angle);
  const fit = close ? w / m.span : Math.min(w / m.span, (h - (mobile ? 125 : 145)) / (m.span * 0.38));
  const scale = fit * cam.zoom;
  const cx = w / 2, cy = h / 2 + 3;
  function project(p: Vec2) {
    const x = p.x - cam.x, y = p.y - cam.y;
    return { x: cx + scale * (x * a - y * b), y: cy + scale * (x * b + y * a) };
  }
  function delta(x: number, y: number) {
    return { x: (x * a + y * b) / scale, y: (-x * b + y * a) / scale };
  }
  function world(x: number, y: number) {
    const d = delta(x - cx, y - cy);
    return { x: cam.x + d.x, y: cam.y + d.y };
  }
  const origin = project({ x: 0, y: 0 });
  return { w, h, origin, angle, scale, project, delta, world, mobile };
}
type Frame = ReturnType<typeof frame>;

export function grid(ctx: Ctx, v: Pick<Frame, 'w' | 'h' | 'scale' | 'origin'>, enabled: boolean) {
  const { w, h, scale, origin } = v;
  const bg = ctx.createRadialGradient(w * .5, h * .45, 0, w * .5, h * .5, Math.max(w, h) * .69);
  bg.addColorStop(0, '#233845');
  bg.addColorStop(1, '#111e29');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (!enabled) return;
  const step = scale * Math.pow(2, Math.round(Math.log2(30 / scale)));
  for (const major of [false, true]) {
    ctx.beginPath();
    const s = step * (major ? 5 : 1);
    for (let x = origin.x % s; x < w; x += s) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = origin.y % s; y < h; y += s) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.strokeStyle = major ? '#b4d5e813' : '#b4d5e80a';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

type Geometry = Pick<Model, 'layout' | 'compiled' | 'detail'>;
function ordinaryTies(ctx: Ctx, m: Geometry) {
  for (const {p,i,half,seat} of ordinarySleepers(m.compiled,m.detail)) {
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.angle);
      ctx.fillStyle = '#10171c'; ctx.fillRect(-.15, -half, .3, 2 * half);
      ctx.fillStyle = ['#736d64', '#796f63', '#807569'][i % 3];
      ctx.fillRect(-.126, -half, .252, 2 * half);
      ctx.fillStyle = '#c5ae8933'; ctx.fillRect(-.125, -half, .049, 2 * half);
      ctx.fillStyle = '#343635';
      for (const d of [-seat, seat]) ctx.fillRect(-.10, d - .12, .2, .24);
      ctx.restore();
  }
}

function finishTies(ctx: Ctx, c: TrackworkCluster, scale: number) {
  ctx.lineCap = 'butt';
  for (const [i, { a, b }] of c.bearers.entries()) {
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    const len = distance(a, b);
    ctx.fillStyle = i % 3 ? '#f9dab031' : '#08070624';
    ctx.fillRect(0, -.11, len, .024);
    if (scale > 45) {
      for (let j = 0; j < 7; j++) {
        ctx.beginPath();
        const y = (j - 3) * .029;
        ctx.moveTo(0, y);
        for (let k = 1; k <= 16; k++) ctx.lineTo(len * k / 16, y + .009 * Math.sin(i + j * 7 + k * .89));
        ctx.lineWidth = .004;
        ctx.strokeStyle = j % 2 ? '#00000033' : '#faf1d72e';
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  if (scale >= 18) {
    ctx.fillStyle = '#abb0a8';
    for (const p of c.seats) for (const sign of [-1, 1]) {
      ctx.beginPath(); ctx.arc(p.x, p.y + sign * .086, .017, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** The guide replaces the middle of a slip or the initial part of a staggered arm. */
export function routeLine(m: Model) {
  const route = m.routes[m.sw.routeIndex ?? (m.sw.position === 'straight' ? 0 : 1)];
  const [first, last] = route.edgePair.map(k => m.compiled[k]);
  const guide = m.detail.guides.S?.[route.index];
  if (!guide) return [...first.samples, ...last.samples.slice(1)];
  return [first.samples[0], ...guide, last.samples.at(-1)!];
}
function route(ctx: Ctx, m: Model, v: Frame) {
  const line = routeLine(m);
  ctx.save();
  ctx.beginPath(); ctx.moveTo(line[0].x, line[0].y);
  for (const p of line.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const width = Math.max(2.4 / v.scale, .099);
  ctx.strokeStyle = '#ff782525'; ctx.lineWidth = width * 4.4; ctx.stroke();
  ctx.strokeStyle = '#ff8b46'; ctx.lineWidth = width; ctx.stroke();
  ctx.fillStyle = '#ffad6e';
  let next = .6;
  const pitch = 119 / v.scale;
  next = Math.ceil(next / pitch) * pitch;
  for (let i = 1; i < line.length; i++) {
    const p = line[i - 1], q = line[i], len = distance(p, q);
    if (len < 1e-7) continue;
    while (next < len) {
      ctx.save();
      ctx.translate(p.x + next / len * (q.x - p.x), p.y + next / len * (q.y - p.y));
      ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
      ctx.scale(1 / v.scale, 1 / v.scale);
      ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-5, -5); ctx.lineTo(-3, 0); ctx.lineTo(-5, 5); ctx.fill();
      ctx.restore();
      next += pitch;
    }
    next -= len;
  }
  ctx.restore();
}

// Place port buttons where each centre line intersects the inset viewport.
export function portPoint(edge: CompiledEdge, v: Frame) {
  const margin = v.mobile ? 20 : 41;
  const samples = edge.edge.fromNodeId === 'S' ? edge.samples : [...edge.samples].reverse();
  const targetX = edge.edge.fromNodeId === 'S' ? v.w - margin : margin;
  for (let i = 1; i < samples.length; i++) {
    const p = v.project(samples[i - 1]), q = v.project(samples[i]);
    if ((p.x - targetX) * (q.x - targetX) > 0) continue;
    const y = p.y + (targetX - p.x) * (q.y - p.y) / (q.x - p.x);
    if (y >= 60 && y < v.h - 39) return { x: targetX, y };
  }
}

function captions(ctx: Ctx, m: Model, v: Frame) {
  const features = [...m.features].sort((a, b) => a[1].x - b[1].x);
  const mobile = v.mobile;
  ctx.save();
  ctx.font = (mobile ? '10' : '12') + 'px "Microsoft YaHei UI",sans-serif';
  ctx.textBaseline = 'middle';
  features.forEach(([name, point], i) => {
    const p = v.project(point);
    const above = i === 2;
    const labelX = v.w * (mobile ? [.32,.64,.67] : [.26, .65, .68])[i];
    const labelY = above ? v.h * (mobile ? .264 : .202) : Math.min(v.h - 99, v.h * (mobile ? .702 : .762));
    const color = '#c4dae5';
    const dx = labelX < 100 ? 1 : labelX > v.w-100 ? -1 : labelX >= p.x ? 1 : -1;
    ctx.lineWidth = 1; ctx.strokeStyle = '#b7cbd590';
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    ctx.lineTo(labelX - dx * 14, labelY); ctx.lineTo(labelX, labelY); ctx.stroke();
    ctx.fillStyle = '#15232e'; ctx.strokeStyle = color;
    ctx.beginPath(); ctx.arc(p.x, p.y, mobile ? 2.4 : 3.4, 0, Math.PI * 2); ctx.fill();ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = '#172632'; ctx.lineJoin = 'round';
    ctx.fillStyle = color; ctx.textAlign = dx > 0 ? 'left' : 'right';
    ctx.strokeText(tr(name), labelX + 5 * dx, labelY);
    ctx.fillText(tr(name), labelX + 5 * dx, labelY);
  });
  ctx.restore();
}

const steelLayers = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
export function paint(canvas: HTMLCanvasElement, m: Model, cam: Camera, layers: Layers, close = false) {
  if (!canvas.clientWidth || !canvas.clientHeight) throw new Error('画布尺寸无效');
  const v = frame(canvas, m, cam, close);
  const {ctx, dpr} = paintLayout(canvas, m, v, { S: m.sw }, layers.ties, !close && layers.grid, close);
  if (layers.track && !m.sw.moving && !close) route(ctx, m, v);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!close && layers.notes && cam.zoom <= 1.06 &&
    distance(m.center, cam) * v.scale < 16) captions(ctx, m, v);
  return v;
}

export function paintLayout(canvas: HTMLCanvasElement, m: Geometry,
  v: Pick<Frame, 'w' | 'h' | 'scale' | 'origin' | 'angle'>, switches: Record<string, SwitchRuntimeState>,
  ties: boolean, showGrid: boolean, close = false, interactive = false) {
  let steel = steelLayers.get(canvas);
  if (!steel) {
    steel = document.createElement('canvas');
    steelLayers.set(canvas, steel);
  }
  const { w, h } = v;
  const dpr = Math.max(1, Math.min(interactive ? 1.25 : close ? 2 : 2.5, Math.sqrt(8000000 / (w * h))));
  const ctx = canvas.getContext('2d')!;
  const metal = steel.getContext('2d')!;
  const px = Math.round(w * dpr), py = Math.round(h * dpr);
  for (const c of [canvas, steel]) {
    if (c.width !== px) c.width = px;
    if (c.height !== py) c.height = py;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  grid(ctx, v, showGrid);
  metal.resetTransform();
  metal.clearRect(0, 0, px, py);
  for (const c of [ctx, metal]) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.translate(v.origin.x, v.origin.y);
    c.rotate(v.angle); c.scale(v.scale, v.scale);
  }
  if (ties) {
    ordinaryTies(ctx, m); drawBearers(ctx, m.detail);
    for (const cluster of m.detail.clusters) finishTies(ctx, cluster, v.scale);
  }
  drawSteelLayer(metal, { switches }, m.detail, v.scale * dpr);
  ctx.save(); ctx.resetTransform();
  if (!interactive) {
    ctx.shadowColor = '#090f17cc'; ctx.shadowBlur = 1.3 * dpr; ctx.shadowOffsetY = dpr;
  }
  ctx.drawImage(steel, 0, 0); ctx.restore();
  return { ctx, dpr };
}
