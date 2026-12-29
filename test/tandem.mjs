import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { launchBrowser } from './browser.mjs';

const browser=await launchBrowser();
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},offline:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const base=pathToFileURL(resolve('index.html')).href;
  const el=id=>page.locator('#'+id);
  const kind=()=>el('pairStatus').getAttribute('data-kind');
  const rows=el('passageRoutes').locator('button');
  async function save(){
    await el('export').click();
    const [download]=await Promise.all([page.waitForEvent('download'),el('json').click()]);
    return JSON.parse(readFileSync(await download.path(),'utf8'));
  }
  await page.goto(base+'#tandem/9');
  assert.equal(await kind(),'tandem');
  assert.equal(await el('passageRoutes').locator('[data-clear=true]').count(),3);
  const start=await save();
  assert.ok(start.detail.clusters.some(c=>c.crossings.some(f=>f.nodeId==='N5+N7')));
  await rows.nth(2).click();
  const end=await save();
  assert.deepEqual([end.switches.N5,end.switches.N7],[0,1]);
  await el('undo').click();
  assert.deepEqual((await save()).switches,start.switches);
  await el('redo').click();
  assert.deepEqual((await save()).switches,end.switches);
  const box=await el('overlay').boundingBox();
  const scale=parseFloat(await el('scale').innerText());
  const x=box.x+box.width/2+1.5*scale,y=box.y+box.height/2-.4*scale;
  await page.mouse.move(x,y);
  await page.keyboard.down('Shift');await page.mouse.down();
  await page.mouse.move(x+7*scale,y,{steps:10});
  await page.waitForFunction(()=>document.querySelector('#pairStatus').dataset.kind==='conflict');
  await page.mouse.up();await page.keyboard.up('Shift');
  assert.equal(await kind(),'conflict');
  await el('undo').click();
  assert.equal(await kind(),'tandem');
  await el('passageSpots').locator('button').first().click();
  assert.ok(parseFloat(await el('scale').innerText())>scale);
  await el('tandemCases').locator('button').nth(1).click();
  assert.equal(await kind(),'conflict');
  assert.equal(await el('passageRoutes').locator('[data-clear=false]').count(),3);
  assert.equal(await el('issues').locator('[data-issue=motion-conflict]').count(),1);
  await el('lang-en').click();
  assert.match(await el('issues').innerText(),/blade sweep intersects E7/);
  assert.doesNotMatch(await el('tandemSection').innerText(),/\p{Script=Han}/u);
  await el('tandemCases').locator('button').last().click();
  assert.equal(await kind(),'independent');
  assert.equal(await el('passageRoutes').locator('[data-clear=true]').count(),3);
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390));

  // Use the real Canvas renderer. Probe both flanges from the fixture equations,
  // independently of Railform's route report, including the former missing V.
  const bundle=buildSync({stdin:{contents:"export * from './src/index.ts'; export * from './demo/steelLayer.ts';",
    resolveDir:process.cwd()},platform:'browser',bundle:true,format:'iife',globalName:'Rail',write:false});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const counts=await page.evaluate(file=>{
    const {network:n}=Rail.prepareDrawingFile(file);
    const cv=document.createElement('canvas');
    cv.width=4900;cv.height=2700;
    const ctx=cv.getContext('2d',{willReadFrequently:true});
    return [-.0784,0,.1992].map((slope,i)=>{
      const switches=Object.fromEntries(n.devices.map(d=>[d.nodeId,Rail.createSwitch(d.node,
        Number(d.nodeId==='N5' && i===0 || d.nodeId==='N7' && i===2))]));
      ctx.resetTransform();ctx.clearRect(0,0,cv.width,cv.height);
      ctx.setTransform(400,0,0,400,-4150,1100);
      Rail.drawSteelLayer(ctx,{switches},n.detail,400);
      const pixels=ctx.getImageData(0,0,cv.width,cv.height).data;
      let hits=0;
      for(const side of [-1,1])for(let j=0;j<=4800;j++){
        const x=10.5+j/400;
        const y=slope*(x-(i===2?9:0))+side*.6945*Math.hypot(1,slope);
        const row=Math.floor(400*y+1100);
        if(row<0 || row>=cv.height || 50+j>=cv.width)throw Error('Flange sample outside canvas');
        const alpha=pixels[4*(50+j+row*cv.width)+3];
        if(alpha!==0)hits++;
      }
      return hits;
    });
  },JSON.parse(readFileSync('examples/tandem-9m.json','utf8')));
  assert.deepEqual(counts,[0,0,0]);
  assert.deepEqual(errors,[]);
  console.log('Tandem selection, paired undo, live drag, conflict, EN, narrow layout and 28,806 independent flange pixels passed');
} finally {await browser.close();}
