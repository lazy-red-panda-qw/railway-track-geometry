import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  buildTrack, createTurnout, deviceRoute, inspectRoute, prepareDrawingFile,
  TURNOUT_KINDS, TURNOUT_NUMBERS, TRACK_PROFILES,
} from '../dist/index.js';

function* presets() {
  for (const kind of TURNOUT_KINDS) for (const number of TURNOUT_NUMBERS) {
    for (const profile of Object.keys(TRACK_PROFILES)) {
      const layout = createTurnout({ kind, number, profile });
      yield { name: [kind, number, profile].join('/'), layout, ...buildTrack(layout) };
    }
  }
}

test('every route in the complete preset matrix has flange clearance and tread support', () => {
  const failures = [];
  let layouts = 0, routes = 0;
  for (const n of presets()) {
    layouts++;
    const node = n.layout.nodes[0];
    for (const route of node.routes) {
      routes++;
      const report = inspectRoute(n, deviceRoute(n, node.id, route.index));
      assert.ok(report.samples > 0, n.name);
      if (!report.clear) failures.push({ name: n.name, index: route.index, first: report.issues[0] });
    }
  }
  assert.equal(layouts, 250);
  assert.equal(routes, 675);
  assert.equal(failures.length, 0, failures.length + ' blocked routes: ' + JSON.stringify(failures.slice(0, 3)));
});

test('blade widths never decrease along the taper or at the heel', () => {
  let decreases = 0, comparisons = 0, maxDrop = 0;
  function measure(detail) {
    for (const cluster of detail.clusters) for (const blade of cluster.blades) {
      for (const { sections } of [blade.straight, blade.diverging]) {
        for (let i = 1; i < sections.length; i++) {
          const drop = sections[i-1].width - sections[i].width;
          assert.ok(Number.isFinite(drop));
          comparisons++;
          if (drop > 0) { decreases++; maxDrop = Math.max(maxDrop, drop); }
        }
      }
    }
  }
  for (const n of presets()) measure(n.detail);
  for (const file of readdirSync('examples').filter(f=>f.endsWith('.json'))) {
    const data = JSON.parse(readFileSync('examples/' + file, 'utf8'));
    measure(prepareDrawingFile(data).network.detail);
  }
  assert.ok(comparisons > 80000);
  assert.equal(decreases, 0, decreases + ' width decreases, largest ' + maxDrop + ' m');
});

test('translated large-coordinate blades retain the full heel width exactly', () => {
  for (const profile of Object.keys(TRACK_PROFILES)) {
    const layout = createTurnout({ kind:'simple_turnout', number:6, profile });
    for (const { pos } of layout.nodes) { pos.x += 8612; pos.y -= 7310; }
    const { detail } = buildTrack(layout);
    const pair = detail.clusters[0].blades[0];
    for (const leaf of [pair.straight, pair.diverging]) {
      assert.equal(leaf.sections.at(-1).width, detail.dimensions.railHead);
    }
  }
});

test('the delayed stock joint meets at the mitre, without two projecting stubs', () => {
  for (const profile of Object.keys(TRACK_PROFILES)) {
    const layout = createTurnout({ kind:'asymmetric_three_way', number:6, profile });
    const { detail } = buildTrack(layout);
    const { gauge, railHead } = detail.dimensions;
    const h = (gauge + railHead) / 2, shift = layout.nodes[0].bladeOffsetM;
    const x = shift - h / 12; // tan(half the nominal angle) = 1 / (2N)
    for (const id of ['C', 'D/offset']) {
      const ends = detail.rails.filter(r=>r.edgeId===id).flatMap(r=>[r.points[0],r.points.at(-1)]);
      assert.ok(ends.some(p=>Math.hypot(p.x-x,p.y-h)<1e-8), profile+' '+id);
    }
  }
});
