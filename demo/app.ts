import { createEditor } from './editor.js';
import { createGallery } from './gallery.js';
import { applyLanguage, setLanguage, t, tr } from './lang.js';
import {
  diagnoseTrack, exportTrackSvg, TURNOUT_NUMBERS, TURNOUT_KINDS, frogAngle, advanceSwitch, targetIndex, driveSwitch,
  type TurnoutKind, type TurnoutNumber, type Vec2,
} from '../src/index.js';
import { frame, routeLine, model, paint, portPoint, type Layers, type Camera } from './view.js';

applyLanguage();
const names: Record<TurnoutKind, [string, string, string]> = {
  simple_turnout: ['单开', 'Simple turnout', 'M1 6H83 M24 6L83 22'],
  symmetric_wye: ['对称双开', 'Symmetric wye', 'M1 14H22L83 3 M22 14L83 25'],
  curved_wye: ['曲线双开', 'Curved wye', 'M1 3H20Q60 3 83 10 M20 3Q60 9 78 25'],
  symmetric_three_way: ['对称三开', 'Three-way turnout', 'M1 14H83 M21 14L83 2 M21 14L83 26'],
  asymmetric_three_way: ['错位三开', 'Staggered three-way', 'M1 14H83 M15 14L69 2 M36 14L83 26'],
  single_slip: ['单式交分', 'Single slip', 'M1 2L83 26 M1 26L83 2 M17 7Q42 14 67 7'],
  double_slip_inside: ['内置复式交分', 'Inside double slip', 'M1 2L83 26 M1 26L83 2 M17 7Q42 13 67 7 M17 21Q42 15 67 21'],
  double_slip_outside: ['外置复式交分', 'Outside double slip', 'M1 3L83 25 M1 25L83 3 M7 5Q42 -2 77 5 M7 23Q42 30 77 23'],
  diamond_crossing: ['固定菱形交叉', 'Fixed diamond', 'M1 2L83 26 M1 26L83 2'],
  movable_point_diamond: ['可动心轨菱形', 'Switch diamond', 'M1 2L83 26 M1 26L83 2 M28 4L42 8L56 4 M28 24L42 20L56 24'],
};
const symbols = {
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  down: 'm6 9 6 6 6-6', minus:'M5 12h14', plus:'M5 12h14M12 5v14',
  fit:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  arrow:'M3 12h18m-6-6 6 6-6 6', play:'M6 4v16l13-8Z', pause:'M8 5v14M16 5v14',
  mouse:'M6 9a6 6 0 0 1 12 0v6a6 6 0 0 1-12 0ZM12 7v4',
  open:'M8 16 19 5M9 5h10v10M5 10v9h9',
};
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const icon = (key: keyof typeof symbols, size = 16) =>
  '<svg aria-hidden="true" width="' + size + '" height="' + size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  symbols[key] + '"/></svg>';
for (const i of document.querySelectorAll<HTMLElement>('[data-symbol]')) {
  i.innerHTML = icon(i.dataset.symbol as keyof typeof symbols, i.dataset.symbol === 'down' ? 13 : 16);
}
function button(parent: string, label: string, click: () => void) {
  const el = document.createElement('button');
  el.innerHTML = label;
  el.onclick = click;
  byId(parent).append(el);
  return el;
}
const pressed = (el: HTMLElement, flag: boolean) => el.setAttribute('aria-pressed', String(flag));
const canvas = byId<HTMLCanvasElement>('plan');
const controls = { gauge: byId<HTMLInputElement>('gauge'), angle: byId<HTMLInputElement>('angle') };
const defaults = {kind: 'double_slip_inside' as TurnoutKind, gauge: 1435, number: 6 as TurnoutNumber | undefined,
  angle: frogAngle(6), selected: 2};
const state = { ...defaults };
const layers: Layers = {track: true, ties: true, notes: true, grid: true};
let scene: ReturnType<typeof model>;
let camera: Camera;
let timer = 0, tick = 0, raf = 0, notification = 0;
function notice(text: string) {
  const el = byId('notice');
  el.textContent = text; el.hidden = false;
  clearTimeout(notification); notification = window.setTimeout(() => { el.hidden = true; }, 2200);
}
const kinds = TURNOUT_KINDS.map(kind => {
  const [name, , d] = names[kind];
  return button('types', '<svg viewBox="0 0 84 28" aria-hidden="true"><path d="' + d +
    '" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.25"/></svg>' + name, () => {
    state.kind = kind;
    state.selected = kind.includes('slip') ? 2 : kind.includes('three_way') ? 1 : 0;
    rebuild();
  });
});
const sizes = [1000, 1067, 1435, 1520];
const gauges = sizes.map(gauge => button('gauges', String(gauge), () => {
  state.gauge = gauge; rebuild();
}));
const numbers = TURNOUT_NUMBERS.map(n => button('numbers', '#' + n, () => {
  state.number = n; state.angle = frogAngle(n); rebuild();
}));
const layerNames: Record<keyof Layers, string> = { track: '进路高亮', ties: '轨枕与扣件', notes: '部件标注', grid: '参考网格' };
for (const k of Object.keys(layers) as (keyof Layers)[]) {
  const el = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox'; input.checked = layers[k]; input.id = k;
  input.onchange = () => { layers[k] = input.checked; draw(); };
  el.append(input, layerNames[k]); byId('layers').append(el);
}

for (const key of ['angle', 'gauge'] as const) {
  const range = controls[key], field = byId<HTMLInputElement>(key + 'Value');
  const update = (value: number) => {
    if (key === 'angle') state.number = undefined;
    state[key] = value;
    rebuild();
  };
  range.oninput = () => update(range.valueAsNumber);
  field.onchange = () => {
    if (!field.checkValidity() || !field.value) {
      notice(t('请输入 ' + field.min + ' 到 ' + field.max + ' 之间的有效数值', 'Enter a value between ' + field.min + ' and ' + field.max + '.'));
      sync();
    } else update(field.valueAsNumber);
  };
  field.onkeydown = e => { if (e.key === 'Enter') field.blur(); };
}
let report: ReturnType<typeof diagnoseTrack>;
function refreshCheckSummary() {
  const passed = report.routes.filter(r => r.clear).length;
  const total = report.routes.length;
  const summary = byId('checkSummary');
  const good = report.clear && !report.warnings.length;
  summary.dataset.clear = String(good);
  summary.textContent = (good ? '✓ ' : '! ') + passed + ' / ' + total + t(' 条进路通过',' routes clear') +
    (report.warnings.length ? t(' · 有提示',' · Check') : '');
  const slip = state.kind === 'single_slip' || state.kind === 'double_slip_inside';
  const target = byId('checkFocus');
  target.hidden = !report.diagnostics.length && !slip && state.kind !== 'asymmetric_three_way';
  target.textContent = report.diagnostics.length ? t('定位问题','Locate issue') :
    slip ? t('查看护轨','Guard detail') : t('第二接头','Second joint');
  target.textContent += ' ↗';
}
byId('checkFocus').onclick = () => {
  auto(false);
  const issue = report.errors[0] ?? report.warnings[0];
  if (issue) {
    if (issue.routeIndex != null) select(issue.routeIndex);
    focus(issue.point);
    return;
  }
  if (state.kind === 'asymmetric_three_way') {
    const blade = scene.cluster.blades[1];
    focus(blade.straight.sections[0].stock);
  } else {
    const index = state.selected >= 2 ? state.selected : 2;
    select(index);
    const blade = scene.cluster.blades.find(b => b.branchRoutes.includes(index))!;
    const line = scene.detail.guides.S[index];
    const station = line.findIndex(p => Math.hypot(p.x-line[0].x,p.y-line[0].y) >= .8*blade.bladeStart);
    const i = station < 1 ? line.length - 1 : station;
    const near = line[i], prev = line[i-1];
    const angle = Math.atan2(near.y-prev.y,near.x-prev.x);
    const offset = -blade.straight.side * (scene.detail.dimensions.gauge - scene.detail.dimensions.guardGap) / 2;
    focus({x:near.x - Math.sin(angle)*offset, y:near.y + Math.cos(angle)*offset});
  }
};
function sync() {
  refreshCheckSummary();
  kinds.forEach((b, i) => pressed(b, TURNOUT_KINDS[i] === state.kind));
  gauges.forEach((b, i) => pressed(b, sizes[i] === state.gauge));
  numbers.forEach((b, i) => pressed(b, TURNOUT_NUMBERS[i] === state.number));
  for (const key of ['angle', 'gauge'] as const) {
    const range = controls[key];
    range.value = byId<HTMLInputElement>(key + 'Value').value = state[key].toFixed(key === 'angle' ? 2 : 0);
    range.style.setProperty('--fill', (state[key] - +range.min) * 100 / (+range.max - +range.min) + '%');
  }
  const [name, english] = names[state.kind];
  byId('title').textContent = t(name + (state.kind.includes('diamond') ? '' : '道岔'),english);
  byId('english').textContent = t(english, 'Trackwork  /  '+String(TURNOUT_KINDS.indexOf(state.kind)+1).padStart(2,'0'));
  const c = scene.cluster;
  byId('throwPanel').hidden = !c.hearts.length;
  byId('metrics').innerHTML = [
    [state.gauge,t('mm 轨距','mm gauge')],[state.angle.toFixed(2) + '°', t('辙叉角','angle')],
    c.hearts.length ? [c.hearts.length, t('片心轨','point rails')] : [c.blades.length, t('对尖轨',c.blades.length===1?'blade pair':'blade pairs')],
    [c.crossings.length, t('处辙叉', c.crossings.length===1?'frog':'frogs')]
  ].map(([value, name]) => '<span><b>' + value + '</b>' + name + '</span>').join('');
}
function fit() {
  camera = { ...scene.center, zoom: 1 };
  draw();
}
function focus(point: Vec2) {
  camera = { ...point, zoom: Math.min(scene.span / 4.5, 25) };
  draw();
}
function autoLabel(on: boolean) {
  const el = byId('auto');
  const text = on ? t('暂停演示','Pause') : t('自动演示','Auto');
  el.innerHTML = icon(on ? 'pause' : 'play', 14) + '<span>' + text + '</span>';
  el.setAttribute('aria-label', text); el.title = text;
  pressed(el, on);
}
function auto(on:boolean) {
  clearInterval(timer);
  autoLabel(on);
  timer = on ? window.setInterval(nextRoute, 2600) : 0;
}
function nextRoute() { select((state.selected + 1) % scene.routes.length); }
function select(index: number) {
  if (state.selected === index && !scene.sw.moving) return;
  state.selected = index;
  const sw = scene.sw;
  driveSwitch(sw, scene.routes.length, index);
  if (scene.fixed || matchMedia('(prefers-reduced-motion:reduce)').matches) advanceSwitch(sw, scene.routes.length, 1);
  tick = performance.now();
  cancelAnimationFrame(raf);
  function animate(now: number) {
    advanceSwitch(sw, scene.routes.length, Math.max(0, now - tick) / 1000);
    tick = now;
    draw();
    if (sw.moving) raf = requestAnimationFrame(animate);
  }
  animate(tick);
}
const stroke = byId<HTMLInputElement>('throw');
stroke.oninput = () => {
  auto(false);
  cancelAnimationFrame(raf);
  const value = stroke.valueAsNumber / 100;
  const sw = scene.sw;
  state.selected = value < .5 ? 0 : 1;
  sw.bladePos = value;
  sw.moving = value > 0 && value < 1;
  sw.targetPosition = state.selected ? 'diverging' : 'straight';
  sw.position = sw.moving ? (state.selected ? 'straight' : 'diverging') : sw.targetPosition;
  sw.progress = state.selected ? value : 1 - value;
  draw();
};
byId('auto').onclick = () => {
  if (!timer) nextRoute();
  auto(!timer);
};
function rebuild() {
  auto(false);
  cancelAnimationFrame(raf);
  scene = model({ kind: state.kind, gauge: state.gauge / 1000,
    ...(state.number ? { number: state.number } : { angleDeg: state.angle }) }, state.selected);
  report = diagnoseTrack(scene);
  sync();
  renderRouteControls();
  fit();
}
function renderRouteControls() {
  byId('paths').replaceChildren();
  byId('ports').replaceChildren();
  byId('details').replaceChildren();
  scene.routes.forEach(({edgePair}, i) => {
    const b = button('paths', edgePair.join(icon('arrow', 15)), () => { auto(false); select(i); });
    b.title = (scene.fixed ? t('查看通道 ','View path ') : t('切换进路 ','Set route ')) + edgePair.join(' → ');
    const row = report.routes[i];
    b.dataset.clear = String(row.clear);
    b.title += ' · ' + (row.clear ? t('通过','Clear') : t('请检查','Check')) +
      ' · ' + row.samples + t(' 个采样点',' samples');
    b.setAttribute('aria-label', b.title);
  });
  for (const id of Object.keys(scene.compiled)) {
    const port = button('ports', id, () => {
      auto(false);
      const candidate = scene.routes.slice(state.selected + 1).concat(scene.routes.slice(0, state.selected + 1))
        .find(r => r.edgePair.includes(id))!;
      select(candidate.index);
    });
    port.dataset.id = id;
    port.title = t('选择经过 ' + id + ' 的进路','Select route via ' + id);
  }
  scene.features.forEach(([title, point], i) => {
    const detail = button('details', '<canvas></canvas><span><em>0' + (i + 1) + '</em>' +
      tr(title) + '</span><i>' + icon('open', 14) + '</i>', () => focus(point));
    detail.title = t('放大查看','Zoom to ') + tr(title);
  });

}
function draw() {
  if (byId('preset').hidden) return;
  const v = paint(canvas, scene, camera, layers);
  byId('zoom').textContent = Math.round(camera.zoom * 100) + '%';
  const ruler = byId('ruler');
  const length = [10,5,2,1,.5,.2,.1,.05,.02,.01].find(d => d * v.scale <= (v.mobile ? 71 : 104))!;
  ruler.style.width = length * v.scale + 'px';
  ruler.textContent = length >= 1 ? length + ' m' : length * 1000 + ' mm';
  if (scene.cluster.hearts.length) {
    stroke.value = String(Math.round(scene.sw.bladePos * 100));
    byId('throwValue').textContent = stroke.value + '%';
  }
  const active = scene.cluster.hearts.length && scene.sw.moving ? -1 : targetIndex(scene.sw);
  [...byId('paths').children].forEach((el, i) => pressed(el as HTMLElement, active === i));
  for (const b of byId('ports').querySelectorAll('button')) {
    const id = b.dataset.id!;
    const p = portPoint(scene.compiled[id], v);
    b.hidden = !p || camera.zoom > 1.75 || !layers.track;
    if (!b.hidden && p) {
      b.style.left = p.x + 'px'; b.style.top = p.y + 'px';
      b.classList.toggle('current', !scene.sw.moving && scene.routes[active].edgePair.includes(id));
    }
  }
  byId('details').querySelectorAll('canvas').forEach((el, i) => {
    paint(el, scene, { ...scene.features[i][1], zoom: scene.span / 2.75 }, layers, true);
  });
}

function zoom(ratio: number, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
  const before = frame(canvas, scene, camera).world(x, y);
  camera.zoom = Math.max(.52, Math.min(25, camera.zoom * ratio));
  const after = frame(canvas, scene, camera).world(x, y);
  camera.x += before.x - after.x; camera.y += before.y - after.y;
  draw();
}
for (const b of byId('tools').querySelectorAll('button')) {
  b.onclick = () => b.dataset.view === 'fit' ? fit() : zoom(b.dataset.view === 'plus' ? 1.35 : 1 / 1.35);
}
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  zoom(Math.exp(-Math.sign(e.deltaY) * .17), e.offsetX, e.offsetY);
}, { passive: false });
canvas.ondblclick = fit;
const pointers = new Map<number, Vec2>();
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
};
canvas.onpointermove = e => {
  const last = pointers.get(e.pointerId);
  if (!last) return;
  const other = [...pointers.values()].find(p => p !== last);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const d = frame(canvas, scene, camera).delta(e.clientX - last.x, e.clientY - last.y);
  camera.x -= d.x / pointers.size;
  camera.y -= d.y / pointers.size;
  if (other) {
    const dist = Math.hypot(other.x - last.x, other.y - last.y);
    const rect = canvas.getBoundingClientRect();
    zoom(Math.hypot(other.x - e.clientX, other.y - e.clientY) / Math.max(1, dist),
      (e.clientX + other.x) / 2 - rect.left, (e.clientY + other.y) / 2 - rect.top);
  } else draw();
};
canvas.onlostpointercapture = e => { pointers.delete(e.pointerId); };
const editor = createEditor(notice);
const gallery = createGallery(data=>{
  switchMode(true);
  editor.openYard(data);
});
let drawing = false, inGallery = false;
function switchMode(next:boolean, yards=false) {
  if (drawing === next && yards === inGallery) return;
  auto(false); menu(false);
  byId('notice').hidden=true;
  drawing = next;
  inGallery = yards;
  byId('preset').hidden = drawing || yards;
  byId('editor').hidden = !drawing;
  byId('yards').hidden = !yards;
  pressed(byId('presetTab'), !drawing && !yards);
  pressed(byId('yardTab'), yards);
  pressed(byId('drawTab'), drawing);
  actionLabels();
  editor.show(drawing);
  gallery.show(yards);
  if (!drawing && !yards) draw();
}
function actionLabels() {
  byId('reset').title = drawing ? t('恢复全图并选择直线','Fit view and select line') :
    inGallery ? tr('全图') : tr('恢复默认参数');
  byId('json').textContent = drawing || inGallery ? t('可编辑图纸 · JSON','Drawing · JSON') : tr('几何数据 · JSON');
}
byId('yardTab').onclick = () => switchMode(false,true);
byId('presetTab').onclick = () => switchMode(false);
byId('drawTab').onclick = () => switchMode(true);
byId('reset').onclick = () => {
  if (drawing) { editor.reset(); return; }
  if (inGallery) { gallery.fit(); return; }
  Object.assign(state, defaults);
  for (const key of Object.keys(layers) as (keyof Layers)[]) layers[key] = byId<HTMLInputElement>(key).checked = true;
  rebuild();
};
function menu(show: boolean) {
  byId('menu').hidden = !show;
  byId('export').setAttribute('aria-expanded', String(show));
}
byId('export').onclick = () => menu(byId('menu').hidden);
document.addEventListener('click', e => { if (!(e.target as Element).closest('.header-actions')) menu(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { menu(false); if(inGallery)gallery.fit(); else if (!drawing) fit(); }
  if (drawing || inGallery) return;
  if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); auto(false); nextRoute(); }
});
function download(blob: Blob, ext: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = inGallery ? 'railform-' + gallery.id() + '.' + ext : drawing ? 'railform-drawing.' + ext : 'railform-' + state.kind + '-' + state.gauge + '-' + state.angle.toFixed(2) + '.' + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
byId('png').onclick = () => {
  menu(false);
  (inGallery ? gallery.canvas : drawing ? editor.canvas : canvas).toBlob(blob => { if (blob) download(blob, 'png'); else notice(tr('PNG 编码失败')); }, 'image/png');
};
function exportVector(full:boolean) {
  menu(false);
  try {
    const text=inGallery?gallery.svg(full):drawing?editor.vector(full):exportTrackSvg(scene.layout,{
      title:byId('title').textContent!, switches:{S:scene.sw},
      view:full?undefined:frame(canvas,scene,camera),
      sleepers:full||layers.ties,
      route:!full && layers.track && !scene.sw.moving?routeLine(scene):undefined,
      labels:!full && layers.notes && camera.zoom<=1.06?scene.features.map(([name,point])=>({
        text:tr(name),point:{x:point.x,y:point.y-.58},
      })):undefined,
    });
    download(new Blob([text],{type:'image/svg+xml;charset=utf-8'}),full?'full.svg':'view.svg');
  } catch(err) {
    notice(t('SVG 导出失败 · ','SVG export failed · ')+(err instanceof Error?err.message:String(err)));
  }
}
byId('svgView').onclick=()=>exportVector(false);
byId('svgFull').onclick=()=>exportVector(true);
byId('json').onclick = () => {
  menu(false);
  const json = JSON.stringify(inGallery ? gallery.save() : drawing ? editor.save() : { version: 1, units: 'm', layout: scene.layout, switchState: scene.sw,
    detail: scene.detail, diagnostics:report.diagnostics,
    routeChecks:report.routes.map(r=>({edges:r.plan.edges,clear:r.clear,samples:r.samples,issues:r.issues})) }, (_, v) => v instanceof Map ? Object.fromEntries(v) : v);
  download(new Blob([json], { type: 'application/json' }), 'json');
};
function localize() {
  kinds.forEach((button,i)=>{
    const [zh,english] = names[TURNOUT_KINDS[i]];
    button.lastChild!.nodeValue = t(zh,english);
  });
  for (const k of Object.keys(layers) as (keyof Layers)[]) {
    byId(k).parentElement!.lastChild!.nodeValue = tr(layerNames[k]);
  }
  if (matchMedia('(pointer:coarse)').matches) byId('hint').textContent = t('双指缩放　单指平移','Pinch to zoom · Drag to pan');
  actionLabels();
  autoLabel(!!timer);
  sync();
  renderRouteControls();
  editor.localize();
  gallery.localize();
  draw();
}
for (const lang of ['zh','en'] as const) {
  byId('lang-'+lang).onclick = () => {
    menu(false);
    byId('notice').hidden=true;
    const stored=setLanguage(lang); localize();
    if(!stored) notice(t('当前浏览器只能在本页记住语言','Language saved for this page only.'));
  };
}
rebuild();
localize();
new ResizeObserver(() => draw()).observe(canvas);
function followLink() {
  if (location.hash.startsWith('#yards')) {
    switchMode(false,true);
    gallery.open(location.hash.split('/')[1]);
  }
  if (location.hash === '#draw') switchMode(true);
  const tandem=/^#tandem(?:\/(9|16|24))?$/.exec(location.hash);
  if(tandem){switchMode(true);editor.tandem(Number(tandem[1]??9));}
  if (location.hash === '#diagnostics') { switchMode(true);editor.tryIssues(); }
  if (location.hash === '#edit' || location.hash === '#square') {
    switchMode(true); editor.demo(location.hash === '#square');
  }
  if (location.hash === '#guard' || location.hash === '#joint') {
    switchMode(false);
    const slip = location.hash === '#guard';
    state.kind = slip ? 'single_slip' : 'asymmetric_three_way';
    state.number = slip ? 9 : 6;
    state.angle = frogAngle(state.number);
    state.selected = 2;
    rebuild();
  }
  if (location.hash === '#heart') {
    switchMode(false);
    state.kind = 'movable_point_diamond';
    state.selected = 0;
    rebuild();
    focus(scene.features[0][1]);
  }
}
followLink();
window.addEventListener('hashchange', followLink);
