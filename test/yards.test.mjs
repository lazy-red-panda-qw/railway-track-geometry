import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { buildDrawing } from '../dist/index.js';

const bundle = buildSync({
  entryPoints: ['demo/itineraries.ts'], write: false, platform: 'node', bundle: true, format: 'esm',
});
const { yards, yardNetwork, traceRoute } = await import('data:text/javascript;base64,' +
  Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const expected = {
  'east-quay': [1435, 14, 4],
  northbank: [1435, 11, 6],
  'pine-ridge': [1067, 8, 5],
};

test('the standalone page bundles its MIT notice and avoids external files', () => {
  const html = readFileSync('index.html','utf8');
  const notice = readFileSync('LICENSE','utf8').trim();
  assert.ok(notice.startsWith('MIT License'));
  assert.ok(html.includes(notice));
  assert.doesNotMatch(html, /<(script|link|img|iframe)\b[^>]*\s(?:src|href)=["']https?:/i);
  assert.deepEqual(yards.map(y=>y.id), Object.keys(expected));
});
for (const yard of yards) {
  const net = yardNetwork(yard);
  test(yard.id + ' layout can be loaded independently', () => {
    const json = JSON.parse(readFileSync('examples/'+yard.id+'.json','utf8'));
    assert.equal(json.version, 1);
    assert.equal(json.units,'m');
    assert.deepEqual(json.drawing,yard.drawing);
    const {lines,gauge,crossings} = json.drawing;
    const rebuilt=buildDrawing(lines,{gauge:gauge/1000,crossings});
    assert.deepEqual([gauge,rebuilt.devices.length,yard.routes.length], expected[yard.id]);
    assert.deepEqual(rebuilt.warnings, []);
    assert.deepEqual(rebuilt.layout,net.layout);
    assert.ok(rebuilt.devices.every(d=>d.crossings.length>0));
  });
  for(const plan of yard.routes) test(yard.id + ' / ' + plan.name[1], () => {
    const {points,length,legs,settings}=traceRoute(net,plan);
    assert.deepEqual(legs.map(l=>l.line).filter((id,i)=>id!==legs[i-1]?.line),plan.via);
    assert.equal(legs[0].from.kind,'buffer');
    assert.equal(legs.at(-1).to.kind,'buffer');
    assert.ok(length>=Math.hypot(points[0].x-points.at(-1).x,points[0].y-points.at(-1).y)-1e-8);
    for(let i=1;i<legs.length;i++) {
      const prev=legs[i-1],next=legs[i];
      assert.equal(prev.to.id,next.from.id);
      if(!next.from.routes)continue;
      const r=next.from.routes[settings.get(next.from.id)];
      assert.deepEqual([...r.edgePair].sort(),[prev.id,next.id].sort());
      if(next.from.kind==='crossing' || next.from.assemblyKind==='movable_point_diamond') {
        assert.equal(prev.line,next.line);
      }
    }
    for(const {from,to} of legs)assert.ok(to.pos.x>from.pos.x);
    for(const p of points)assert.ok(Number.isFinite(p.x+p.y));
    if (yard.id==='east-quay' && plan.via.length===1) assert.equal(length,316);
  });
}
test('a through-only crossing refuses a line change', () => {
  const station=yardNetwork(yards[1]);
  assert.throws(()=>traceRoute(station,{via:['north','across','back','north']}),/Disconnected/);
});

test('a cramped narrow-gauge inside slip reports its own blade-to-frog clearance', () => {
  const { lines, gauge, crossings } = yards.find(y=>y.id==='pine-ridge').drawing;
  const inner = buildDrawing(lines, {gauge:gauge/1000, crossings:{...crossings,'-36000/-12000':'double_slip_inside'}});
  assert.ok(inner.warnings.some(w=>w.includes('尖轨跟端')));
  const outside = buildDrawing(lines, {gauge:gauge/1000,crossings});
  assert.equal(outside.devices.find(d=>d.kind==='double_slip_outside').crossings.length,8);
  assert.deepEqual(outside.warnings,[]);
});
