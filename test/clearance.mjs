import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { launchBrowser } from './browser.mjs';

const bundle = buildSync({
  stdin: {
    contents: "export * from './src/index.ts'; export * from './demo/steelLayer.ts';",
    resolveDir: process.cwd(),
  },
  platform: 'browser', bundle: true, format: 'iife', globalName: 'Rail', write: false,
});
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const result = await page.evaluate(() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const px = 1600;
    const totals = { routes: 0, stations: 0, slots: 0, heads: 0, guards: 0 };
    const failures = [];
    for (const profile of Object.keys(Rail.TRACK_PROFILES)) {
      for (const kind of ['single_slip', 'double_slip_inside', 'asymmetric_three_way']) {
        const staggered = kind === 'asymmetric_three_way';
        for (const number of staggered ? [6] : Rail.TURNOUT_NUMBERS) {
          const layout = Rail.createTurnout({kind, number, profile});
          const node = layout.nodes[0], { detail } = Rail.buildTrack(layout);
          const { gauge, railHead, crossingGap, guardGap } = detail.dimensions;
          const h = (gauge + railHead) / 2, gap = Math.min(crossingGap, guardGap);
          for (const {index} of node.routes.slice(staggered ? 1 : 2)) {
            totals.routes++;
            const switches = {S:Rail.createSwitch(node,index)};
            // Use route normals and the physical width, independently of the slot list.
            function probe(x, y, angle, side, guard) {
              totals.stations++;
              const nx = -side * Math.sin(angle), ny = side * Math.cos(angle);
              const mx = x + nx * gauge/2, my = y + ny * gauge/2;
              ctx.resetTransform();
              ctx.clearRect(0,0,512,512);
              ctx.setTransform(px,0,0,px,256-mx*px,256-my*px);
              Rail.drawSteelLayer(ctx,{switches},detail,px);
              function check(depth, metal, role) {
                const u = Math.floor(256 - nx*depth*px), v = Math.floor(256 - ny*depth*px);
                if (Math.min(u,v) < 0 || Math.max(u,v) >= 512) throw Error('Sample outside raster');
                const alpha = ctx.getImageData(u,v,1,1).data[3];
                if (metal ? alpha===0 : alpha!==0) failures.push({profile,kind,number,index,role,x,y,depth,alpha});
              }
              for (const depth of [.006,gap/2,gap-.006]) { check(depth,false,'slot'); totals.slots++; }
              check(-railHead/2,true,'head'); totals.heads++;
              if (guard) { check(guardGap+railHead/2,true,'guard'); totals.guards++; }
            }
            if (staggered) {
              const toe = node.bladeOffsetM, angle = Rail.frogAngle(number)*Math.PI/180;
              probe(toe-h*Math.sin(angle),0,0,1,false);
              if (index===2) {
                const s = (gauge/2-.006)*Math.tan(angle);
                probe(toe+s*Math.cos(angle),s*Math.sin(angle),angle,1,false);
              }
            } else {
              const line = detail.guides.S[index];
              const blades = detail.clusters[0].blades.filter(b=>b.branchRoutes.includes(index));
              for (const [i,blade] of blades.entries()) {
                const s = .80*blade.bladeStart;
                const station = i===0 ? s : line.at(-1).d-s;
                const p = line.reduce((a,b)=>Math.abs(a.d-station)<Math.abs(b.d-station)?a:b);
                probe(p.x,p.y,p.angle,(i===0?-1:1)*blade.straight.side,true);
              }
            }
          }
        }
      }
    }
    return {totals,failures};
  });
  console.log('Additional steel pixel checks',result.totals);
  assert.equal(result.totals.routes,85);
  assert.equal(result.totals.stations,165);
  assert.equal(result.failures.length,0,JSON.stringify(result.failures.slice(0,4)));
  const { pathToFileURL } = await import('node:url');
  const { resolve } = await import('node:path');
  const url = pathToFileURL(resolve('index.html')).href;
  await page.goto(url+'#guard');
  const ui = id => page.locator('#'+id);
  assert.match(await ui('checkSummary').innerText(),/3 \/ 3/);
  await ui('checkFocus').click();
  assert.ok(parseFloat(await ui('zoom').innerText())>100);
  await ui('lang-en').click();
  assert.match(await ui('checkFocus').innerText(),/Guard detail/);
  await page.goto(url+'#joint');
  assert.match(await ui('checkFocus').innerText(),/Second joint/);
  await ui('checkFocus').click();
  assert.equal(await page.locator('#paths button[data-clear=true]').count(),3);
  await ui('export').click();
  const [download] = await Promise.all([page.waitForEvent('download'),ui('json').click()]);
  const { readFileSync } = await import('node:fs');
  const file = JSON.parse(readFileSync(await download.path(),'utf8'));
  assert.equal(file.routeChecks.length,3);
  assert.ok(file.routeChecks.every(row=>row.clear && row.samples>0));
  assert.deepEqual(file.diagnostics,[]);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
