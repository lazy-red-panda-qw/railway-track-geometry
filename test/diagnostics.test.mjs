import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildTrack, createTurnout, diagnoseTrack, pairRoutes, prepareDrawingFile, deviceRoute,
} from '../dist/index.js';

function drawing(d) {
  return prepareDrawingFile(JSON.parse(readFileSync('examples/tandem-'+d+'m.json','utf8'))).network;
}

test('the same API accepts a compiled preset and a drawn track with local warnings', () => {
  const n = buildTrack(createTurnout({kind:'double_slip_inside',number:9}));
  const result = diagnoseTrack(n);
  assert.equal(result.routes.length,4);
  assert.equal(result.clear,true);
  assert.deepEqual(result.diagnostics,[]);
  assert.ok(result.routes.every(({clear,samples})=>clear && samples>0));
  const data = JSON.parse(readFileSync('examples/tandem-9m.json','utf8'));
  data.drawing.lines[1].points[1].y = -16;
  const { network } = prepareDrawingFile(data);
  const stat = diagnoseTrack(network,{routes:'none'});
  assert.ok(stat.warnings.some(d=>d.code==='wide-angle'));
  assert.deepEqual(stat.diagnostics,[...network.diagnostics,...network.panelDiagnostics]);
  assert.equal(stat.routes.length,0);
});

test('panel conflicts stay visible without sampling and are not repeated per route', () => {
  const n = drawing(16);
  assert.deepEqual(n.diagnostics,[]);
  const before = JSON.stringify(n.panelDiagnostics);
  const stat = diagnoseTrack(n,{routes:'none'});
  assert.equal(stat.clear,false);
  assert.deepEqual(stat.errors.map(d=>d.code),['motion-conflict']);
  const report = diagnoseTrack(n,{routes:pairRoutes(n,n.detail.turnoutPairs[0])});
  assert.deepEqual(report.errors.map(d=>d.code),['motion-conflict','flange-blocked']);
  assert.deepEqual(report.routes.map(r=>r.clear),[false,false,false]);
  const issue = report.errors[1];
  assert.equal(issue.routeIndex,0);
  assert.equal(issue.side,1);
  assert.ok(issue.distanceM>0 && issue.related);
  assert.deepEqual(report.routes[issue.routeIndex].plan.edges,['E2','E7']);
  assert.equal(JSON.stringify(n.panelDiagnostics),before);
});

test('a missing rail is attributed to its route even when the static structure is valid', () => {
  const n = drawing(24);
  // Only the inner rail past the heel belongs exclusively to the branch.
  const shared = n.detail.rails.find(rail=>rail.edgeId==='E7' && rail.points[0].x<0);
  assert.ok(shared);
  n.detail.rails=n.detail.rails.filter(rail=>rail.edgeId!=='E7' || rail===shared);
  const a=deviceRoute(n,'N5',0),b=deviceRoute(n,'N5',1);
  const report=diagnoseTrack(n,{routes:[a,b]});
  assert.deepEqual(report.routes.map(r=>r.clear),[true,false]);
  assert.ok(report.errors.some(d=>d.code==='missing-support' && d.routeIndex===1));
  assert.ok(report.errors.every(d=>d.routeIndex===1));
  // Removing the stock rail as well must flag both paths, including the short common section.
  n.detail.rails=n.detail.rails.filter(rail=>rail!==shared);
  const both=diagnoseTrack(n,{routes:[a,b]});
  assert.deepEqual(both.routes.map(r=>r.clear),[false,false]);
  const start=both.errors.find(d=>d.routeIndex===0 && d.code==='missing-support');
  assert.ok(start && start.point.x<.02 && start.distanceM>.40 && start.distanceM<.50);
});
