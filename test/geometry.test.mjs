import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrack, createTurnout, createSwitch, driveSwitch, advanceSwitch, routeWeight, activeIndex,
  TURNOUT_KINDS, TURNOUT_NUMBERS, TRACK_PROFILES, invalidateMapCaches, sampleEdge,
} from '../dist/index.js';

const devices = {
  simple_turnout: [2, 1, 1], symmetric_wye: [2, 1, 1], curved_wye: [2, 1, 1],
  symmetric_three_way: [3, 2, 3], asymmetric_three_way: [3, 2, 3], single_slip: [3, 2, 4],
  double_slip_inside: [4, 4, 4], double_slip_outside: [4, 4, 8],
  diamond_crossing: [2, 0, 4], movable_point_diamond: [2, 0, 4],
};
for (const kind of TURNOUT_KINDS) test(kind + ' geometry and route combinations', () => {
  for (const number of TURNOUT_NUMBERS) for (const profile of Object.keys(TRACK_PROFILES)) {
    const layout = createTurnout({ kind, number, profile });
    const { detail } = buildTrack(layout);
    const c = detail.clusters[0];
    const routes = layout.nodes[0].routes;
    assert.deepEqual([routes.length, c.blades.length, c.crossings.length], devices[kind],
      kind + ' ' + number + ' ' + profile);
    assert.equal(c.hearts.length, kind === 'movable_point_diamond' ? 4 : 0);
    assert.equal(detail.dimensions.gauge, TRACK_PROFILES[profile].gauge);
    for (const item of [...c.guards, ...c.wings, ...detail.rails, ...c.channels]) {
      assert.ok(item.points.length >= 2);
      for (const p of item.points) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    }
    for (const blade of c.blades) {
      assert.ok(blade.bladeEnd > blade.bladeStart);
      const start = blade.straight.sections[0];
      assert.ok(Math.abs(Math.hypot(start.shift.x, start.shift.y) - detail.dimensions.throw) < 1e-8);
    }
  }
});

test('standard gauge measured between inner running faces', () => {
  for (const gauge of [.9, 1.067, 1.435, 1.7]) {
    const { detail } = buildTrack(createTurnout({ kind: 'simple_turnout', gauge }));
    const ends = detail.rails.flatMap(line => line.points.filter(p => p.x === -144));
    assert.equal(ends.length, 2);
    assert.ok(Math.abs(Math.abs(ends[0].y - ends[1].y) - detail.dimensions.railHead - gauge) < 1e-9);
  }
});
test('staggered junctions keep their crossings on narrow and steep layouts', () => {
  for (let mm = 900; mm <= 1700; mm += 50) for (let a = 35; a <= 100; a++) {
    const layout = createTurnout({ kind: 'asymmetric_three_way', gauge: mm / 1000, angleDeg: a / 10 });
    assert.equal(buildTrack(layout).detail.clusters[0].crossings.length, 3, mm + ' mm / ' + a / 10);
  }
});
test('a throw can be interrupted without snapping a blade', () => {
  for (const kind of TURNOUT_KINDS) {
    const node = createTurnout({ kind }).nodes[0];
    const count = node.routes.length;
    const sw = createSwitch(node);
    driveSwitch(sw, count, count - 1);
    advanceSwitch(sw, count, .22);
    const weights = node.routes.map(r => routeWeight(sw, r.index));
    driveSwitch(sw, count, 0);
    for (const r of node.routes) assert.ok(Math.abs(routeWeight(sw, r.index) - weights[r.index]) < 1e-8);
    advanceSwitch(sw, count, 1);
    assert.equal(activeIndex(sw), 0);
    assert.equal(sw.moving, false);
    assert.throws(() => driveSwitch(sw, count, count), /路由/);
  }
});
test('plain layout, sample, cache and explicit invalidation', () => {
  const map = { nodes: [{ id: 'P', kind: 'buffer', pos: { x: 0, y: 0 } },
    { id: 'Q', kind: 'buffer', pos: { x: 3, y: 4 } }],
    edges: [{ id: 'L', fromNodeId: 'P', toNodeId: 'Q', geometry: { type: 'line' } }] };
  const { compiled, detail } = buildTrack(map);
  assert.equal(compiled.L.length, 5);
  assert.equal(sampleEdge(compiled.L, 2.5).x, 1.5);
  assert.equal(buildTrack(map).detail, detail);
  map.nodes[1].pos.y = 0;
  invalidateMapCaches(map);
  assert.equal(buildTrack(map).compiled.L.length, 3);
  assert.notEqual(buildTrack(map).detail, detail);
});
test('invalid geometry and options are rejected explicitly', () => {
  for (const options of [{ angleDeg: 0 }, { gauge: NaN }, { profile: 'missing' },
    { angleDeg: 6, number: 8 }, { kind: 'random' }]) {
    assert.throws(() => createTurnout({ kind: 'simple_turnout', ...options }));
  }
  const zero = createTurnout({ kind: 'simple_turnout' });
  zero.nodes[1].pos = { x: 0, y: 0 };
  assert.throws(() => buildTrack(zero), /Zero-length/);
});

test('switch diamond has paired rigid tongues that open away from their stock rails', async () => {
  const { heartPose } = await import('../dist/index.js');
  const length = points => points.slice(1).reduce((d, p, i) =>
    d + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);
  for (const number of TURNOUT_NUMBERS) {
    const map = createTurnout({ kind: 'movable_point_diamond', number });
    const hearts = buildTrack(map).detail.clusters[0].hearts;
    const sw = createSwitch(map.nodes[0], 0, 1);
    driveSwitch(sw, 2, 1);
    for (const h of hearts) {
      const tip = h.closed.at(-1), open = h.open.at(-1);
      assert.ok(Math.abs(open.y) < Math.abs(tip.y));
      assert.ok(Math.abs(open.y - tip.y) > 0.14);
      assert.ok(h.pivot.x * tip.x > 0);
      assert.ok(Math.abs(length(h.closed) - length(h.open)) < 1e-10);
    }
    for (let i = 0; i <= 20; i++) {
      if (i) advanceSwitch(sw, 2, .05);
      for (const h of hearts) {
        const pose = heartPose(h, sw);
        assert.deepEqual(pose.center[0], h.pivot);
        for (const key of ['face', 'back', 'center']) {
          assert.ok(Math.abs(length(pose[key]) - length(key === 'center' ? h.closed : h[key])) < 1e-10);
        }
      }
    }
  }
});

import { buildDrawing, curveThrough, smoothStroke, junctionKey, CROSSING_KINDS } from '../dist/index.js';

const p = (x, y) => ({x, y});
const line = (id, a, b, c, d) => ({ id, points: [p(a,b), p(c,d)] });
const base = line('main', -60,0,60,0);

test('a projected endpoint creates a switch only within the requested tolerance', () => {
  const branch = line('branch', -14,.11,38,9);
  assert.equal(buildDrawing([base,branch]).devices.length, 0);
  const result = buildDrawing([base,branch], { snapM: .2 });
  assert.equal(result.devices.length,1);
  assert.equal(result.devices[0].kind,'simple_turnout');
  assert.equal(result.layout.edges.length,3);
  assert.equal(branch.points[0].y,.11);
  assert.ok(Math.abs(result.devices[0].angleDeg - Math.atan2(9,52)*180/Math.PI)<1e-5);
  assert.equal(result.devices[0].crossings.length,1);
});

test('rotating, reversing and reordering strokes preserves physical junctions', () => {
  const lines = [base, line('one',-10,0,38,-11), line('two',-10,0,36,7)];
  for (const a of [0, .25, 1.1, Math.PI/2, Math.PI]) {
    const rotated = lines.map(l=>({id:l.id, points:l.points.map(({x,y})=>
      p(x*Math.cos(a)-y*Math.sin(a), x*Math.sin(a)+y*Math.cos(a))).reverse()})).reverse();
    const result=buildDrawing(rotated);
    assert.equal(result.devices.length,1);
    assert.equal(result.devices[0].node.routes.length,3);
    assert.equal(result.devices[0].blades.length,2);
    assert.equal(result.devices[0].crossings.length,3);
  }
});

test('curved paths split at sampled vertices, retaining geometry and snapped endpoints', () => {
  const curve = {id:'arc',points:curveThrough(p(-50,6),p(0,-3),p(50,6))};
  const branch = {id:'branch',points:curveThrough(p(0,-3),p(27,-10),p(50,-9))};
  const result = buildDrawing([curve,branch]);
  assert.equal(result.devices[0].kind,'curved_wye');
  assert.equal(result.devices[0].crossings.length,1);
  assert.equal(result.layout.edges.length,3);
  assert.ok(result.layout.edges.every(e=>e.geometry.type==='polyline'));
  const smoothed = smoothStroke(branch.points,.15);
  assert.deepEqual(smoothed[0],branch.points[0]);
  assert.deepEqual(smoothed.at(-1),branch.points.at(-1));
});

test('a crossing starts fixed, can be equipped, and does not silently add a connection', () => {
  const lines = [line('a',-45,-7,45,7),line('b',-45,7,45,-7)];
  const initial=buildDrawing(lines);
  assert.equal(initial.devices[0].kind,'diamond_crossing');
  for (const kind of CROSSING_KINDS) {
    const net=buildDrawing(lines,{crossings:{[junctionKey(p(0,0))]:kind}});
    const d=net.devices[0];
    assert.equal(d.node.routes.length,devices[kind][0]);
    assert.equal(d.crossings.length,devices[kind][2]);
    assert.equal(d.blades.length,devices[kind][1]);
  }
});

test('crossings continue along the original line through a closely spaced second toe', () => {
  for(const gap of [3,5,7,8,9,12,16,22]) {
    const inputs=[base,line('up',0,0,40,-6),line('down',gap,0,gap+40,6)];
    const net = buildDrawing(inputs);
    assert.deepEqual(net.devices.map(d=>d.crossings.length),[1,1]);
    if (gap===7) assert.ok(net.devices[0].crossings[0].center.x>gap);
    if (gap===9) assert.ok(net.warnings.some(s=>s.includes('活动尖轨')));
  }
});

test('partial diamonds and ambiguous strokes return diagnostics', () => {
  for(const deg of [1,2,3,5,10,17,45,60,80,90]){
    const x=60*Math.cos(deg*Math.PI/180), y=60*Math.sin(deg*Math.PI/180);
    const net=buildDrawing([base,line('cross',-x,-y,x,y)]);
    assert.equal(net.devices[0].crossings.length,deg===1?2:4);
    if(deg===1)assert.ok(net.warnings[0].includes('2/4'));
  }
  assert.throws(()=>buildDrawing([base,line('duplicate',-20,0,20,0)]),/重合/);
  assert.throws(()=>buildDrawing([base,line('tee',0,0,0,10)]),/丁字/);
  assert.equal(buildDrawing([]).devices.length,0);
});

import { editHandles, beginHandleEdit, curveControl, distance } from '../dist/index.js';

function handlesFor(lines) {
  return editHandles(lines, buildDrawing(lines).layout.nodes);
}
test('endpoint edits carry connected branches along the edited parent', () => {
  const lines=[base,line('branch',0,0,42,13),line('secondary',21,6.5,50,27)];
  const frozen=structuredClone(lines);
  const handle=handlesFor(lines).find(h=>h.kind==='endpoint'&&h.point.x===60);
  const move=beginHandleEdit(lines,handle);
  for (let i=-12;i<=12;i++) {
    const draft=move(p(60,i));
    assert.deepEqual(draft.lines[1].points[0],p(0,i/2));
    assert.deepEqual(draft.lines[2].points[0],p(21,6.5+i/4));
    assert.equal(buildDrawing(draft.lines).devices.length,2);
  }
  assert.deepEqual(lines,frozen);
  assert.deepEqual(move(handle.point).lines,frozen);
});

test('node slide changes spacing and off-axis movement bends the host without detaching', () => {
  const lines=[line('through',-50,0,50,0),line('first',-12,0,40,-10),line('second',9,0,30,4)];
  const h=handlesFor(lines).find(q=>q.kind==='node' && q.point.x===-12);
  const move=beginHandleEdit(lines,h);
  for (let i=-27;i<=4;i++) {
    const slid=move(p(i,11),0,true);
    assert.ok(distance(slid.point,p(i,0))<1e-8);
    assert.equal(slid.lines[0],lines[0]);
    assert.equal(buildDrawing(slid.lines).devices.length,2);
  }
  const bent=move(p(-20,3));
  assert.ok(curveControl(bent.lines[0]));
  assert.ok(Math.abs(bent.lines[2].points[0].x-9)<.05);
  assert.equal(buildDrawing(bent.lines).devices.length,2);
  const reversed=move(h.point);
  assert.deepEqual(reversed.lines,lines);
});

test('quadratic handles survive old sample data, curved attachment and JSON', () => {
  const legacy=[{id:'arc',points:curveThrough(p(-50,6),p(0,-3),p(50,6))},line('branch',0,-3,40,-17)];
  const h=handlesFor(legacy).find(h=>h.kind==='control');
  assert.ok(distance(h.point,p(0,-12))<1e-8);
  const move=beginHandleEdit(legacy,h);
  for (let k=0;k<20;k++) {
    const goal=p(k/10,-10-k/3);
    const restored=JSON.parse(JSON.stringify(move(goal).lines));
    assert.ok(distance(curveControl(restored[0]),goal)<1e-8);
    assert.equal(buildDrawing(restored).devices.length,1);
  }
  assert.equal(curveControl({id:'poly',points:[p(0,0),p(1,2),p(2,3),p(3,4),p(4,5)]}),undefined);
});

test('square and near-square crossings have four castings, uninterrupted checks and transverse sleepers', () => {
  for(const angle of [60,75,89.28,89.99,90,90.01,90.72]) for(const gauge of [1.067,1.435,1.52]) {
    const a=angle*Math.PI/180;
    const x=12*Math.cos(a), y=12*Math.sin(a);
    const layout=buildDrawing([base,line('other',-x,-y,x,y)],{gauge});
    const c=layout.detail.clusters[0];
    assert.equal(c.crossings.length,4);
    assert.equal(c.guards.length,4);
    assert.equal(c.channels.length,4);
    for (const f of c.crossings) {
      assert.equal(f.kind,'block');
      assert.equal(f.casting.bolts.length,4);
      assert.equal(f.channels.length,2);
    }
    for (const {a:from,b:to} of c.bearers) {
      const heading=Math.atan2(to.y-from.y,to.x-from.x);
      assert.ok(Math.min(Math.abs(Math.cos(heading)),Math.abs(Math.cos(heading-a)))<1e-5);
    }
    for (const g of c.guards) assert.ok(distance(g.points[0],g.points.at(-1))>2*gauge);
  }
});

test('dragging a crossing preserves all four outside endpoints', () => {
  const lines=[base,line('cross',0,-35,0,35)];
  const h=handlesFor(lines).find(h=>h.kind==='node');
  const target=p(5,-3);
  const moved=beginHandleEdit(lines,h)(target);
  const net=buildDrawing(moved.lines);
  assert.equal(net.devices.length,1);
  assert.ok(distance(net.devices[0].node.pos,target)<1e-6);
  assert.equal(net.devices[0].crossings.length,4);
  moved.lines.forEach((l,i)=>{
    assert.deepEqual(l.points[0],lines[i].points[0]);
    assert.deepEqual(l.points.at(-1),lines[i].points.at(-1));
  });
});
