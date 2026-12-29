import { launchBrowser } from './browser.mjs';
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createTurnout, TURNOUT_KINDS, inferLayout, buildDrawing } from '../dist/index.js';
const bundle = buildSync({
  stdin: {
    contents: "export * from './src/index.ts'; export * from './demo/steelLayer.ts';",
    resolveDir: process.cwd(),
  },
  platform: 'browser', bundle: true, format: 'iife', globalName: 'Rail', write: false,
});
const maps = TURNOUT_KINDS.map(kind => createTurnout({ kind, number: 6 }));
for (const angle of [60, 89.28, 89.99, 90, 90.01, 90.72]) {
  const rad = angle * Math.PI / 180;
  const x = 12 * Math.cos(rad), y = 12 * Math.sin(rad);
  const { layout } = inferLayout([
    { id: 'main', points: [{ x: -15, y: 0 },{ x: 15, y: 0 }] },
    { id: 'cross', points: [{ x: -x, y: -y },{ x, y }] },
  ]);
  maps.push({ ...layout, testName: 'fixed-' + angle });
}
for (const slug of ['east-quay','northbank','pine-ridge']) {
  const {drawing} = JSON.parse(readFileSync('examples/'+slug+'.json','utf8'));
  const {layout} = buildDrawing(drawing.lines,{gauge:drawing.gauge/1000,crossings:drawing.crossings});
  maps.push({...layout,testName:slug});
}
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ offline: true });
  await page.setContent('<canvas width="1280" height="720"></canvas>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  async function sample(pixels) {
    const result = await page.evaluate(({ maps, pixels }) => {
      const cv = document.querySelector('canvas');
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      const counts = {};
      const failures = {};
      const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const distance = (p, a, b) => {
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(1e-12, dx * dx + dy * dy);
        const q = lerp(a, b, Math.max(0, Math.min(1, t)));
        return Math.hypot(q.x - p.x, q.y - p.y);
      };
      for (const map of maps) {
        const state = { switches: Object.fromEntries(map.nodes.filter(n=>n.routes).map(n=>[n.id,Rail.createSwitch(n)])) };
        const detail = Rail.getTrackDetail(map, Rail.compileMapEdges(map));
        const nodes = new Map(map.nodes.map((n) => [n.id, n]));
        for (const cluster of detail.clusters) {
          const name = (map.testName ?? map.nodes[0].assemblyKind) + '/' + cluster.id;
          const count = Math.max(1, ...cluster.members.map((id) => nodes.get(id)?.routes?.length ?? 1));
          for (let route = 0; route < count; route++) {
            for (const id of cluster.members) {
              const sw = state.switches[id];
              if (!sw) continue;
              const next = route % nodes.get(id).routes.length;
              sw.position = next ? 'diverging' : 'straight';
              sw.routeIndex = next;
              sw.bladePos = next / (nodes.get(id).routes.length - 1);
            }
            const active = cluster.channels.filter((c) => c.route == null || state.switches[c.nodeId].routeIndex === c.route);
            for (const b of cluster.blades) {
              const selected = state.switches[b.nodeId].routeIndex;
              const branch = b.branchRoutes.includes(selected);
              // Determine participation independently from the two ends of
              // each mapped port route. Other slips do not share these toes.
              const node = nodes.get(b.nodeId);
              const ports = node.routes[selected].edgePair;
              const connector = node.routes[b.branchRoutes[0]];
              if (node.assemblyKind.includes('slip') && !branch) {
                const guide = detail.guides[b.nodeId][connector.index];
                const edge = connector.edgePair[guide[0].x === b.origin.x && guide[0].y === b.origin.y ? 0 : 1];
                if (!ports.includes(edge)) continue;
              } else if (node.routes.length === 3 && !branch && selected !== 1 &&
                         !(node.bladeOffsetM && connector.index === 0 && selected === 2)) continue;
              active.push(b.channels[branch ? 1 : 0]);
            }
            for (const band of active) {
              const label = name + ' ' + route + ' ' + band.kind;
              const row = counts[label] ??= { slot: 0, head: 0, harmful: 0 };
              let bitmap, cx, cy;
              const alpha = (p) => {
                const x = Math.floor((p.x - cx) * pixels + cv.width / 2);
                const y = Math.floor((p.y - cy) * pixels + cv.height / 2);
                return bitmap.data[(x + cv.width * y) * 4 + 3];
              };
              const hit = (kind, p, a) => {
                const fail = failures[label + ':' + kind] ??= { n: 0, x: p.x, y: p.y, alpha: a };
                fail.n++;
              };
              for (let i = 1; i < band.points.length; i++) {
                const a = band.points[i - 1], b = band.points[i];
                const n = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / 0.025));
                for (let j = 0; j < n; j++) {
                  const t = (j + 0.5) / n;
                  const p = lerp(a, b, t);
                  const h = lerp(band.head[i - 1], band.head[i], t);
                  if (!bitmap || Math.abs(p.x - cx) > 5.8 || Math.abs(p.y - cy) > 3.2) {
                    cx = p.x;
                    cy = p.y;
                    ctx.resetTransform();
                    ctx.clearRect(0, 0, cv.width, cv.height);
                    ctx.setTransform(pixels, 0, 0, pixels, cv.width / 2 - cx * pixels, cv.height / 2 - cy * pixels);
                    Rail.drawSteelLayer(ctx, state, detail, pixels, { minX: cx - 7, maxX: cx + 7, minY: cy - 4, maxY: cy + 4 });
                    bitmap = ctx.getImageData(0, 0, cv.width, cv.height);
                  }
                  const gapAlpha = alpha(p);
                  row.slot++;
                  if (gapAlpha !== 0) hit('blocked', p, gapAlpha);
                  // A cutting window of a second fixed crossing can interrupt the rail.
                  const harm = active.some((c) => c !== band && c.kind === 'crossing' &&
                    c.points.some((v, k) => k && distance(h, c.points[k - 1], v) <= c.gap / 2 + 1 / pixels));
                  if (harm) { row.harmful++; continue; }
                  const headAlpha = alpha(h);
                  row.head++;
                  if (!(headAlpha > 0)) hit('broken', h, headAlpha);
                }
              }
            }
          }
        }
      }
      return { counts, failures };
    }, { maps, pixels });
    const summary = Object.values(result.counts).reduce((a, row) => {
      for (const key of Object.keys(row)) a[key] += row[key];
      return a;
    }, { slot: 0, head: 0, harmful: 0 });
    console.log('Chrome', browser.version(), pixels, 'px/m groups', Object.keys(result.counts).length, summary);
    if (Object.keys(result.failures).length) {
      console.error(JSON.stringify(result.failures));
      process.exitCode = 1;
    }
  }
  for (const px of [76, 96]) await sample(px);
} finally {
  await browser.close();
}
