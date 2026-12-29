import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from './browser.mjs';

const browser=await launchBrowser();
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},offline:true});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(resolve('index.html')).href+'#draw');
  const el=id=>page.locator('#'+id);
  const click=id=>el(id).click();
  async function read(){
    await click('export');
    const [d]=await Promise.all([page.waitForEvent('download'),click('json')]);
    const {drawing,switches}=JSON.parse(readFileSync(await d.path(),'utf8'));
    return {drawing,switches};
  }
  async function load(value){
    await el('openFile').setInputFiles({name:'probe.json',mimeType:'application/json',
      buffer:Buffer.from(typeof value==='string'?value:JSON.stringify(value))});
    await page.waitForFunction(()=>document.querySelector('#openFile').value==='');
  }
  await el('routesDraw').locator('button').last().click();
  await click('in');
  const before=await read(), zoom=await el('scale').innerText(), id=await el('deviceName').innerText();
  assert.equal(before.switches.N9,1);
  await click('yardTab');
  await el('yardList').locator('button').last().click();
  await el('yardRoutes').locator('button').nth(2).click();
  await click('copyYard');
  const pine=await read();
  assert.equal(pine.switches.N15,3);
  await click('undo');
  const restored=await read();
  assert.deepEqual(restored.switches,before.switches);
  assert.deepEqual(restored.drawing,before.drawing);
  assert.equal(await el('scale').innerText(),zoom);
  assert.equal(await el('deviceName').innerText(),id);
  const saved={version:1,units:'m',...pine};
  const bad={...pine.drawing,lines:[pine.drawing.lines[0],pine.drawing.lines[0]]};
  for(const item of ['{', {...saved,version:99}, {...saved,drawing:bad},
    {...saved,switches:{N15:11}}, {...saved,switches:{missing:1}},
    {...saved,drawing:{...pine.drawing,gauge:500}},
    {...saved,drawing:{...pine.drawing,crossings:{'0/0':'wrong'}}}]){
    await load(item);
    assert.match(await el('notice').textContent(),/导入失败/);
    assert.deepEqual(await read(),before);
    assert.equal(await el('scale').innerText(),zoom);
    assert.equal(await el('deviceName').innerText(),id);
    assert.equal(await el('redo').isEnabled(),true);
  }
  await click('redo');
  assert.deepEqual(await read(),pine);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await read(),before);
  await click('undo');
  assert.equal((await read()).switches.N9,0);
  await click('redo');
  assert.deepEqual(await read(),before);
  await load(saved);
  assert.deepEqual(await read(),pine);
  await click('undo');
  assert.deepEqual(await read(),before);
  await click('redo');
  assert.deepEqual(await read(),pine);
  assert.deepEqual(errors,[]);
  console.log('Route state, camera, selection, rejected imports, history and drawing round trips passed');
} finally {await browser.close();}
