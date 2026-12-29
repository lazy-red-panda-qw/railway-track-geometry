import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildDrawing, prepareDrawingFile, GeometryInputError, TURNOUT_KINDS,
  createTurnout, createSwitch, driveSwitch, advanceSwitch, exportTrackSvg,
} from '../dist/index.js';

const line=(id,x,y,u,v)=>({id,points:[{x,y},{x:u,y:v}]});
const base=line('main',-55,0,55,0);
const pine=JSON.parse(readFileSync('examples/pine-ridge.json','utf8'));
const sample=[base,line('wide',-38,0,-13,-16),line('up',-10,0,30,-6),
  line('down',-1,0,39,6),line('short',30,0,49,-.9)];

test('legacy files, v1 and explicit switch positions rebuild from authoritative strokes',()=>{
  const {version,...legacy}=pine;
  assert.equal(version,1);
  assert.deepEqual(prepareDrawingFile(legacy).drawing,pine.drawing);
  const state=prepareDrawingFile({...pine,detail:{broken:true},switches:{N15:3}});
  assert.equal(state.switches.N15,3);
  assert.equal(state.network.devices.length,8);
  assert.notEqual(state.drawing.lines[0],pine.drawing.lines[0]);
});
test('invalid files fail before any active drawing needs to change',()=>{
  for(const invalid of [null,{}, {...pine,version:'1'}, {...pine,version:null}, {...pine,version:99},
    {...pine,units:'mm'}, {...pine,switches:[]}, {...pine,switches:{N15:-1}},
    {...pine,switches:{N15:2.5}}, {...pine,switches:{N15:4}}, {...pine,switches:{N111:0}}]) {
    assert.throws(()=>prepareDrawingFile(invalid));
  }
  for(const invalid of [{lines:[base,base]}, {lines:[line('flat',0,0,0,0)]},
    {lines:[line('bad',Infinity,0,1,2)]},{gauge:899},{gauge:'1435'},{crossings:[]},
    {crossings:{'0/0':'single_slip'}},{crossings:{'0/0':'not-a-slip'}}]){
    assert.throws(()=>prepareDrawingFile({...pine,drawing:{...pine.drawing,...invalid}}));
  }
});
test('warnings remain importable, with geometric coordinates, distances and reversible corrections',()=>{
  const {network}=prepareDrawingFile({version:1,units:'m',drawing:{lines:sample,gauge:1435,crossings:{}}});
  const report=network.diagnostics;
  assert.deepEqual(network.warnings,report.map(d=>d.message));
  assert.deepEqual(report.map(d=>d.code),['wide-angle','missing-crossing','blade-clearance']);
  assert.equal(report[0].angleDeg.toFixed(2),'32.62');
  assert.deepEqual(report[0].point,{x:-38,y:0});
  assert.deepEqual([report[1].count,report[1].expected],[0,1]);
  assert.equal(report[2].distanceM.toFixed(3),'0.121');
  assert.equal(Math.hypot(report[2].point.x-report[2].related.x,report[2].point.y-report[2].related.y),report[2].distanceM);
  const corrected=buildDrawing([base,line('wide',-38,0,-13,-6),sample[2],line('down',-3,0,37,6),line('short',30,0,49,-4)]);
  assert.deepEqual(corrected.diagnostics,[]);
});
test('overlap reports the actual interval and invalid junctions carry a point',()=>{
  assert.throws(()=>buildDrawing([base,line('overlap',-5,0,10,0)]),e=>
    e instanceof GeometryInputError && e.diagnostic.code==='overlap' && e.diagnostic.distanceM===15);
  assert.throws(()=>buildDrawing([base,line('tee',0,0,0,15)]),e=>
    e instanceof GeometryInputError && e.diagnostic.point.x===0 && e.diagnostic.code==='invalid-junction');
});

test('all preset SVGs contain finite, editable metric geometry without raster content',()=>{
  for (const kind of TURNOUT_KINDS) {
    const svg=exportTrackSvg(createTurnout({kind}),{title:'A&B <test> "x"'});
    assert.match(svg,/A&amp;B &lt;test&gt; &quot;x&quot;/);
    assert.doesNotMatch(svg,/NaN|Infinity|<image|<script|foreignObject|data:image/);
    for(const id of ['steel','rails','guards','wings','movable','sleepers','flangeways']) {
      assert.ok(svg.includes('id="'+id+'"'));
    }
    assert.doesNotMatch(svg,/id="background"/);
  }
  assert.throws(()=>exportTrackSvg({nodes:[],edges:[]}), /No tracks/);
});
test('half throw changes the actual polygons and omits the moving flangeway cuts',()=>{
  const layout=createTurnout({kind:'movable_point_diamond'});
  const sw=createSwitch(layout.nodes[0]);
  const render=()=>exportTrackSvg(layout,{switches:{S:sw},sleepers:false});
  const still=render();
  driveSwitch(sw,2,1);
  advanceSwitch(sw,2,sw.throwDurationSec/2);
  const half=render();
  advanceSwitch(sw,2,1);
  const end=render();
  const shape=svg=>svg.match(/<g id="movable">[\s\S]*?<\/g>/)[0];
  assert.notEqual(shape(still),shape(half));
  assert.notEqual(shape(end),shape(half));
  const slots=svg=>new Set(svg.match(/<mask[\s\S]*?<\/mask>/)[0].match(/<path [^>]+>/g));
  const [a,b,mid]=[still,end,half].map(slots);
  const openedA=[...a].filter(slot=>!mid.has(slot));
  const openedB=[...b].filter(slot=>!mid.has(slot));
  // Both through routes share the fixed cuts and open separate pairs of K channels.
  assert.equal(openedA.length,2);
  assert.equal(openedB.length,2);
  assert.equal(new Set([...openedA,...openedB]).size,4);
  assert.deepEqual(mid,new Set([...a].filter(slot=>b.has(slot))));
  assert.doesNotMatch(half,/id="sleepers"/);
});
