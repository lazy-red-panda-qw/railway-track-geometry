import { launchBrowser } from './browser.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('request', req=>{ if (/^https?:/.test(req.url())) errors.push(req.url()); });
  const base = pathToFileURL(resolve('index.html')).href;
  const el = id=>page.locator('#'+id);
  const buttons = id=>el(id).locator('button');
  const click = id=>el(id).click();
  const lang = async code=>{
    await click('lang-'+code);
    assert.equal(await page.locator('html').getAttribute('lang'), code==='zh'?'zh-CN':'en');
  };
  async function english() {
    const leftovers=await page.evaluate(()=>{
      const all=[...document.querySelectorAll('body *')].filter(n=>
        !n.closest('.langPick') && n.getClientRects().length && !n.matches('script,style'));
      return all.flatMap(n=>[n.title,n.getAttribute('aria-label'),
        ...[...n.childNodes].filter(c=>c.nodeType===3).map(c=>c.textContent)])
        .filter(x=>typeof x==='string' && /\p{Script=Han}/u.test(x));
    });
    assert.deepEqual(leftovers,[]);
  }
  async function download(kind) {
    await click('export');
    const [file]=await Promise.all([page.waitForEvent('download'),click(kind)]);
    const bytes=readFileSync(await file.path());
    if(kind==='png') {
      assert.equal(bytes.readUInt32BE(0),0x89504e47);
      return;
    }
    return JSON.parse(bytes.toString());
  }
  async function importDrawing(data) {
    await el('openFile').setInputFiles({name:'sample.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(data))});
    await page.waitForFunction(()=>document.getElementById('openFile').value==='');
  }
  async function noOverflow(){
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const clipped=await page.evaluate(()=>[...document.querySelectorAll('header button,aside button,nav button')]
      .filter(b=>b.offsetWidth && b.scrollWidth>b.clientWidth+2).map(b=>b.innerText));
    assert.deepEqual(clipped,[]);
  }
  await page.goto(base+'#heart');
  await el('throw').evaluate(s=>{s.value=37;s.dispatchEvent(new Event('input'));});
  const zoom=await el('zoom').innerText();
  await lang('en');
  assert.equal(await el('throw').inputValue(),'37');
  assert.equal(await el('zoom').innerText(),zoom);
  assert.equal(await el('title').innerText(),'Switch diamond');
  await english();
  for(const b of await buttons('types').all()) {
    await b.click();
    await english();
    assert.equal(await buttons('details').count(),3);
  }
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  await click('drawTab');
  const original=await download('json');
  await buttons('cases').nth(1).click();
  await click('editTool');
  const edited=await download('json');
  await lang('zh');await lang('en');await english();
  assert.deepEqual((await download('json')).drawing,edited.drawing);
  await click('undo');
  assert.deepEqual((await download('json')).drawing,original.drawing);
  for(const b of await buttons('pens').all()) {await b.click();await english();}
  await importDrawing({units:'m',drawing:{gauge:1435,crossings:{},lines:[
    {id:'one',points:[{x:-50,y:0},{x:50,y:0}]},
    {id:'two',points:[{x:-5,y:0},{x:20,y:23}]}
  ]}});
  assert.match(await el('issues').textContent(),/wide angle/);
  await lang('zh');assert.match(await el('issues').textContent(),/分岔角/);
  await lang('en');await english();
  await click('undo');
  await click('yardTab');
  for(const [index,slug] of ['east-quay','northbank','pine-ridge'].entries()){
    await buttons('yardList').nth(index).click();
    const data=JSON.parse(readFileSync('examples/'+slug+'.json','utf8'));
    assert.equal(await buttons('yardRoutes').count(),[4,6,5][index]);
    for(const route of await buttons('yardRoutes').all()){
      await route.click();
      assert.equal(await route.getAttribute('aria-pressed'),'true');
      assert.ok((await el('tripStats').innerText()).includes(await route.locator('span').innerText()));
    }
    await page.waitForFunction(()=>document.querySelector('#trackCue').textContent==='Route');
    await english();
    const name=await el('tripName').innerText();
    await buttons('spotLabels').first().click();
    const percent=await el('yardPercent').innerText();
    assert.notEqual(percent,'100%');
    await lang('zh');await lang('en');
    assert.equal(await el('yardPercent').innerText(),percent);
    assert.equal(await el('tripName').innerText(),name);
    await click('yardFit');
    assert.equal(await el('yardPercent').innerText(),'100%');
    const saved=await download('json');
    assert.deepEqual(saved.drawing,data.drawing);
    assert.equal(Object.keys(saved.switches).length,[14,11,8][index]);
    await download('png');
    await click('copyYard');await english();
    const copied=await download('json');
    assert.deepEqual(copied.drawing,saved.drawing);
    assert.deepEqual(copied.switches,saved.switches);
    await click('undo');
    assert.deepEqual((await download('json')).drawing,original.drawing);
    await importDrawing(saved);
    assert.deepEqual((await download('json')).switches,saved.switches);
    await click('undo');await click('yardTab');
    console.log(slug, 'routes, zoom, language, export, editable copy and import passed');
  }
  await click('cycle');
  const start=await el('tripName').innerText();
  await page.waitForFunction(name=>document.getElementById('tripName').innerText!==name,start);
  await click('cycle');
  assert.equal(await el('cycle').getAttribute('aria-pressed'),'false');
  for(const width of [320,390,768,1024,1440]){
    await page.setViewportSize({width,height:820});
    for(const locale of ['zh','en']){
      await lang(locale);
      for(const tab of ['presetTab','yardTab','drawTab']) {
        await click(tab);
        await noOverflow();
        if(locale==='en')await english();
      }
    }
  }
  await page.goto(base+'?lang=en#yards/northbank');
  assert.equal(await el('yardName').innerText(),'Northbank Terminal');
  assert.deepEqual(errors,[]);
  console.log('Bilingual presets, warnings, editor history, route cycling, offline layout and deep links passed');
} finally {
  await browser.close();
}
