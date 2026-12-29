import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDrawing, curveThrough, deviceRoute, inspectRoute, pairRoutes, prepareDrawingFile } from '../dist/index.js';
import { scanMotion } from '../dist/motion.js';

const file=d=>JSON.parse(readFileSync('examples/tandem-'+d+'m.json','utf8'));
const load=d=>prepareDrawingFile(file(d)).network;
const reports=n=>pairRoutes(n,n.detail.turnoutPairs[0]).map(route=>inspectRoute(n,route));
const frogs=n=>n.detail.clusters.flatMap(c=>c.crossings).filter(f=>['N5','N7','N5+N7'].includes(f.nodeId));

test('9 m · one shared V at the physical inner-rail intersection, no extra routing port',()=>{
  const n=load(9), pair=n.detail.turnoutPairs[0];
  assert.deepEqual([pair.first,pair.second,pair.kind,pair.spacingM],['N5','N7','tandem',9]);
  const x=(.754*(Math.hypot(1,.0784)+Math.hypot(1,.1992))+9*.1992)/(.0784+.1992);
  assert.ok(Math.abs(pair.point.x-x)<1e-6);
  assert.equal(frogs(n).length,3);
  const shared=frogs(n).find(f=>f.nodeId==='N5+N7');
  assert.equal(shared.kind,'V');
  assert.equal(shared.channels.length,2);
  assert.deepEqual(n.devices.map(d=>[d.node.routes.length,d.crossings.length]),Array(4).fill([2,1]));
  assert.deepEqual(pairRoutes(n,pair).map(p=>p.edges),[['E2','E7'],['E2','E3','E4'],['E2','E3','E8']]);
  assert.ok(reports(n).every(r=>r.clear && r.samples>6000));
});

test('16 m · foreign rail in N7 travel blocks automatic cutting and flags affected routes',()=>{
  const n=load(16),pair=n.detail.turnoutPairs[0];
  assert.deepEqual([pair.kind,pair.reason,frogs(n).length],['conflict','motion',2]);
  const [c]=n.detail.motionConflicts;
  assert.deepEqual([c.nodeId,c.edgeId,c.part],['N7','E7','blade']);
  assert.ok(c.point.x>16 && c.point.x<17.5);
  assert.equal(n.panelDiagnostics[0].code,'motion-conflict');
  assert.ok(reports(n).every(r=>r.issues.some(i=>i.kind==='motion')));
  assert.ok(reports(n)[0].issues.some(i=>i.kind==='flange'));
  assert.ok(inspectRoute(n,deviceRoute(n,'N3',1)).clear);
});

test('24 m · an intersection on the backward extension never creates a frog',()=>{
  const n=load(24);
  assert.equal(n.detail.turnoutPairs[0].kind,'independent');
  assert.equal(frogs(n).length,2);
  assert.ok(reports(n).every(r=>r.clear));
  assert.deepEqual(n.panelDiagnostics,[]);
});

test('Missing channel detection is independent of the compiled channel list',()=>{
  const n=load(9);
  const c=n.detail.clusters.find(c=>c.members.includes('N5'));
  const shared=c.crossings.find(f=>f.nodeId==='N5+N7');
  c.channels=c.channels.filter(ch=>!shared.channels.includes(ch));
  const [up,through,down]=reports(n);
  assert.ok(through.clear);
  for(const [r,side] of [[up,1],[down,-1]]){
    assert.ok(r.issues.some(i=>i.kind==='flange' && i.side===side && i.point.x>11 && i.point.x<12));
  }
});

test('Removing a running rail interrupts tread support independently of wheel slots',()=>{
  const n=load(24);
  const rail=n.detail.rails.find(r=>r.edgeId==='E7');
  n.detail.rails=n.detail.rails.filter(r=>r!==rail);
  assert.ok(reports(n)[0].issues.some(i=>i.kind==='support' && i.lengthM>1));
});

test('Swept area catches intermediate-only contact and exempts the host rail',()=>{
  const n=load(9);
  const b=n.devices.find(d=>d.nodeId==='N5').blades[0];
  const s=b.diverging.sections[1];
  const p={x:s.outer.x+s.shift.x/2,y:s.outer.y+s.shift.y/2};
  for(const t of [0,1])assert.ok(Math.hypot(p.x-s.outer.x-s.shift.x*t,p.y-s.outer.y-s.shift.y*t)>.04);
  const rail={edgeId:'E8',points:[p,{x:p.x+.001,y:p.y}],bbox:{minX:p.x,minY:p.y,maxX:p.x+.001,maxY:p.y}};
  const parts=[{blades:[b],hearts:[]}];
  assert.equal(scanMotion(n.layout,parts,[rail],.073).length,1);
  assert.deepEqual(scanMotion(n.layout,parts,[{...rail,edgeId:'E7'}],.073),[]);
});

test('Curved branches, mirrored axes and reverse stroke order preserve the three outcomes',()=>{
  for(const [d,kind] of [[9,'tandem'],[16,'conflict'],[24,'independent']]){
    const [main,,first,second]=file(d).drawing.lines;
    for(const sign of [-1,1]){
      const branches=[second,first].map(l=>{
        const [p,q]=l.points;
        const points=curveThrough(p,{x:p.x+20,y:q.y/2+.08},q).map(pt=>({x:pt.x,y:sign*pt.y}));
        return {...l,points:points.reverse()};
      });
      const n=buildDrawing([branches[0],{...main,points:[...main.points].reverse()},branches[1]]);
      assert.equal(n.detail.turnoutPairs[0].kind,kind);
      assert.ok(reports(n).every(r=>r.clear===(kind!=='conflict')));
    }
  }
});

test('A new guard slot may not mill the straight blade at intermediate spacings',()=>{
  for(const d of [6,8,10,11,12,12.5,13]){
    const {lines}=file(9).drawing;
    const [a,b]=lines[3].points;
    a.x=d;b.x=d+40;
    const n=buildDrawing(lines);
    assert.equal(n.detail.turnoutPairs[0].kind,'tandem');
    assert.ok(reports(n).every(r=>r.clear),String(d));
  }
});

test('Every local route in all three yards retains flange and tread clearance, including the narrow slip',()=>{
  for(const yard of ['east-quay','northbank','pine-ridge']){
    const data=JSON.parse(readFileSync('examples/'+yard+'.json','utf8'));
    const n=prepareDrawingFile(data).network;
    for(const d of n.devices)for(const r of d.node.routes){
      const report=inspectRoute(n,deviceRoute(n,d.nodeId,r.index));
      assert.ok(report.samples>0);
      assert.deepEqual(report.issues,[],yard+'/'+d.nodeId+'/'+r.index);
    }
  }
});
