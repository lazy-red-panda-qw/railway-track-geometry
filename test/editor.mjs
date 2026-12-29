import { launchBrowser } from './browser.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { curveControl } from '../dist/index.js';

const browser = await launchBrowser();
try {
  const page = await browser.newPage({viewport:{width:1440,height:900},offline:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(10000);
  await page.goto(pathToFileURL(resolve('index.html')).href+'#edit');
  const el = id => page.locator('#'+id);
  const example = i => el('cases').locator('button').nth(i).click();
  const results = () => el('results').innerText();
  async function exported() {
    await el('export').click();
    const [file] = await Promise.all([page.waitForEvent('download'), el('json').click()]);
    return JSON.parse(readFileSync(await file.path(),'utf8'));
  }
  const box=await el('overlay').boundingBox();
  const center=[box.x+box.width/2,box.y+box.height/2];
  async function dragFrom(from,to) {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to,{steps:12});
    await page.waitForTimeout(140);
  }
  const initial=await exported();
  const s=(box.width-68)/106;
  const dense=(x,y)=>[center[0]+x*s,center[1]+(y+1.5)*s];
  await page.keyboard.down('Shift');
  await dragFrom(dense(-31,0),dense(-22,7));
  const live=await results();
  assert.match(await el('editTip').innerText(),/直距/);
  await page.mouse.up();await page.keyboard.up('Shift');
  assert.equal(await results(),live);
  const slid=await exported();
  assert.ok(Math.abs(slid.drawing.lines[1].points[0].x+22)<.1);
  assert.ok(Math.abs(slid.drawing.lines[1].points[0].y)<1e-8);
  await page.keyboard.press('Control+z');
  assert.deepEqual((await exported()).drawing,initial.drawing);
  await page.keyboard.press('Control+y');
  assert.deepEqual((await exported()).drawing,slid.drawing);
  await dragFrom(dense(39,-14),dense(31,-19));
  await page.keyboard.press('Escape');await page.mouse.up();
  assert.deepEqual((await exported()).drawing,slid.drawing);
  await dragFrom(dense(39,-14),dense(34,-18));await page.mouse.up();
  const end=(await exported()).drawing.lines[1].points.at(-1);
  assert.ok(Math.hypot(end.x-34,end.y+18)<.1);
  console.log('node / undo / redo / Esc / endpoint passed',end);

  await example(1);
  const k=(box.width-68)/100;
  const curve=(x,y)=>[center[0]+x*k,center[1]+(y+3.75)*k];
  const oldCurve=await exported();
  const control=curveControl(oldCurve.drawing.lines[0]);
  // The fitted bounds include both quadratic controls.
  const samples=oldCurve.drawing.lines.flatMap(l=>[...l.points,curveControl(l)]);
  const middle=(Math.min(...samples.map(p=>p.y))+Math.max(...samples.map(p=>p.y)))/2;
  const at=curve(control.x,control.y-middle-3.75);
  const dest=[at[0]+23,at[1]-66];
  await dragFrom(at,dest);
  assert.match(await el('editTip').innerText(),/控制点/);
  await page.mouse.up();
  const after=await exported();
  const newControl=curveControl(after.drawing.lines[0]);
  assert.ok(Math.abs(newControl.y-control.y+66/k)<.1);
  assert.equal(after.layout.nodes.filter(n=>n.routes).length,1);
  await el('blank').click();
  await el('openFile').setInputFiles({name:'curve.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(after))});
  await el('results').locator('button').first().waitFor();
  assert.deepEqual((await exported()).drawing,after.drawing);
  console.log('control / branch attachment / JSON passed',newControl);

  await example(4);
  const fixed=await exported();
  assert.match(await results(),/89.28/);
  const zoom=Math.min(55,(box.width-68)/16,(box.height-206)/14);
  const right=[center[0]+8*zoom,center[1]-39-.100536*zoom];
  await dragFrom(right,[right[0],right[1]+.201072*zoom]);
  await page.mouse.up();
  const next=await exported();
  assert.ok(next.drawing.lines[1].points[1].y>0);
  assert.equal(next.detail.clusters[0].crossings.filter(c=>c.casting).length,4);
  await el('undo').click();
  assert.deepEqual((await exported()).drawing,fixed.drawing);
  assert.deepEqual(errors,[]);
  console.log('89.28 to 90.72 degrees and back passed');
} finally {
  await browser.close();
}
