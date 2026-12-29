import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { launchBrowser } from './browser.mjs';

const browser=await launchBrowser();
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  const base=pathToFileURL(resolve('index.html')).href;
  const el=id=>page.locator('#'+id);
  const click=id=>el(id).click();
  async function vector(full=false) {
    await click('export');
    const [download]=await Promise.all([page.waitForEvent('download'),click(full?'svgFull':'svgView')]);
    assert.ok(download.suggestedFilename().endsWith(full?'.full.svg':'.view.svg'));
    const xml=readFileSync(await download.path(),'utf8');
    assert.doesNotMatch(xml,/NaN|Infinity|data:image|<image|<script|foreignObject/);
    const summary=await page.evaluate(source=>{
      const doc=new DOMParser().parseFromString(source,'image/svg+xml');
      if (doc.querySelector('parsererror') || doc.documentElement.localName!=='svg') throw Error('Invalid XML');
      const has=selector=>!!doc.querySelector(selector);
      return {
        rails:doc.querySelectorAll('#rails path').length, mask:has('mask#flangeways path'),
        route:has('#route path'), background:has('#background'), issues:doc.querySelectorAll('[data-diagnostic]').length,
        sleeps:has('#sleepers path'), points:doc.querySelector('#movable')?.outerHTML,
        platforms:doc.querySelectorAll('#platforms rect').length,
      };
    },xml);
    assert.ok(summary.rails>1 && summary.mask);
    assert.equal(summary.background,!full);
    return {xml,...summary};
  }

  await page.goto(base+'#diagnostics');
  const pins=el('issuePins').locator('button');
  assert.equal(await pins.count(),3);
  assert.equal(await el('issueCount').innerText(),'3');
  const wide=await el('scale').innerText();
  await pins.last().click();
  assert.notEqual(await el('scale').innerText(),wide);
  assert.match(await el('issues').innerText(),/0.121 m/);
  await click('lang-en');
  assert.match(await el('issues').innerText(),/Blade clearance/);
  await click('home');
  assert.equal((await vector()).issues,3);
  assert.equal((await vector(true)).issues,0);
  await el('showIssues').uncheck();
  assert.equal((await vector()).issues,0);
  assert.equal(await el('issuePins').isVisible(),false);
  await el('showIssues').check();
  const box=await el('overlay').boundingBox();
  const s=(box.width-68)/110;
  const at=(x,y)=>[box.x+box.width/2+x*s,box.y+box.height/2+(y+5)*s];
  await page.mouse.move(...at(49,-.9)); await page.mouse.down();
  await page.mouse.move(...at(49,-4),{steps:8});await page.mouse.up();
  assert.equal(await el('issueCount').innerText(),'2');
  await click('undo');assert.equal(await el('issueCount').innerText(),'3');
  await page.goto(base+'#heart');
  const start=await vector();
  await el('throw').evaluate(slider=>{slider.value=50;slider.dispatchEvent(new Event('input'));});
  const half=await vector();
  assert.notEqual(start.points,half.points);
  assert.equal(half.route,false);
  await el('ties').uncheck();
  assert.equal((await vector()).sleeps,false);
  const plan=await vector(true);
  assert.equal(plan.sleeps,true);
  assert.equal(plan.route,false);

  await page.goto(base+'#yards/northbank');
  const station=await vector();
  assert.equal(station.platforms,3);
  assert.ok(station.route);
  assert.equal((await vector(true)).platforms,0);
  await page.goto(base+'#square');
  const square=await vector(true);
  const result=await page.evaluate(async xml=>{
    // Sample a full-resolution near-square crossing with the bearer layer hidden.
    const doc=new DOMParser().parseFromString(xml,'image/svg+xml');
    doc.querySelector('#sleepers').remove();
    doc.querySelector('#chairs').remove();
    const svg=doc.documentElement;
    svg.setAttribute('viewBox','-2 -2 4 4');
    svg.setAttribute('width','1200');svg.setAttribute('height','1200');
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
    try {
      const img=new Image();
      img.src=url;await img.decode();
      const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
      ctx.canvas.width=ctx.canvas.height=1200;
      ctx.drawImage(img,0,0);
      const opacity=(x,y)=>ctx.getImageData(Math.floor((x+2)*300),Math.floor((y+2)*300),1,1).data[3];
      return [-1,1].map(sign=>({slot:opacity(sign*(1.435-.046)/2,0),head:opacity(sign*(1.435+.073)/2,0),
        through:opacity(sign*(1.435-.046)/2,.754)}));
    } finally {URL.revokeObjectURL(url);}
  },square.xml);
  for(const {slot,head,through} of result){
    assert.equal(slot,0);assert.ok(head>0);assert.equal(through,0);
  }
  assert.deepEqual(errors,[]);
  console.log('Live diagnostics, corrected geometry, bilingual overlays, SVG layers, motion and crossing gaps passed');
} finally { await browser.close(); }
