export type Language = 'zh' | 'en';
const key = 'railform.language';
const preferred = new URLSearchParams(location.search).get('lang');
function readPreference(): Language {
  if (preferred === 'en' || preferred === 'zh') return preferred;
  try {
    return localStorage.getItem(key) === 'en' ? 'en' : 'zh';
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    // Some browsers block file:// storage. Language switching still works in memory.
    return 'zh';
  }
}
let current = readPreference();
export const en = () => current === 'en';
export const t = (zh: string, english: string) => en() ? english : zh;
export const pick = (pair: readonly [string, string]) => t(...pair);

const english: Record<string,string> = {
  '复合道岔':'Tandem turnouts','共用辙叉':'Shared frog','尖轨干涉':'Blade clash','独立单开':'Separate',
  '几何诊断':'Diagnostics','标记':'Show','打开诊断示例':'Try a diagnostic layout',
  'Railform · 道岔几何实验室':'Railform · Track Geometry Lab',
  '道岔几何实验室':'Track Geometry Lab','标准样板':'Turnouts','自由绘制':'Editor','站场示例':'Yards',
  '重置':'Reset','恢复默认参数':'Restore defaults','导出':'Export',
  '当前视图 · SVG':'Current view · SVG','完整图纸 · SVG':'Full drawing · SVG',
  '当前视图 · PNG':'Current view · PNG','几何数据 · JSON':'Geometry · JSON',
  '道岔类型':'Trackwork','10 种':'10 types','几何参数':'Geometry','轨距':'Gauge',
  '轨距数值':'Gauge in millimetres','辙叉角':'Frog angle','辙叉角数值':'Frog angle in degrees',
  '显示图层':'Layers','进路高亮':'Route','轨枕与扣件':'Sleepers','部件标注':'Callouts','参考网格':'Grid',
  '道岔俯视图，可拖动并用滚轮缩放':'Trackwork plan. Drag to pan and scroll to zoom.',
  '缩小':'Zoom out','放大':'Zoom in','恢复全景':'Fit view','恢复全景 · 双击画布':'Fit view · double-click the canvas',
  '心轨行程':'Throw','心轨行程，从 A 到 C 切换至 B 到 D':'Throw from A–C to B–D',
  '滚轮缩放　拖动平移　双击复位':'Scroll to zoom · Drag to pan · Double-click to fit',
  '点击局部放大':'Select a detail to zoom in',
  '绘制工具':'Tools','＋ 新建空白':'+ New drawing','编辑节点 · E':'Edit nodes · E','编辑节点':'Edit nodes',
  '端点':'End','道岔 / 交叉':'Junction','控制点':'Control','自动吸附':'Snap','中心线':'Centerlines','轨枕':'Sleepers','编号':'IDs',
  '试验场景':'Test layouts','导入 JSON':'Import JSON','识别结果':'Junctions',
  '点列表定位，点图上编号切换进路。绘制内容可导出 JSON，下次导入继续编辑。':'Select a row to zoom in. Click a numbered marker to switch routes. Export JSON to keep editing later.',
  '中心线自由绘图区域':'Drawing canvas','中心线绘图和吸附提示':'Drawing tools and snap guides',
  '从一条中心线开始':'Start with a centerline','点击两端或拖出直线。再从线上拉出一条支线。':'Click two points or drag a line. Then start a branch on it.',
  '撤销 Ctrl+Z':'Undo · Ctrl+Z','重做 Ctrl+Y':'Redo · Ctrl+Y','撤销':'Undo','重做':'Redo',
  '查看全图':'Fit view','交叉形式':'Crossing type',
  '上侧心轨':'Upper points','下侧心轨':'Lower points','尖轨':'Switch blade',
  '锐角辙叉':'V-crossing','钝角辙叉':'K-crossing','护轨':'Check rail','岔枕':'Bearer',
  '直线':'Line','曲线':'Curve','手绘':'Sketch','扳岔':'Switch','平移':'Pan','擦除':'Erase',
  '单开':'Turnout','曲线分支':'Curved branch','对称双开':'Wye','三开':'Three-way',
  '固定菱形':'Fixed diamond','可动心轨':'Switch diamond','单式交分':'Single slip',
  '内置复式交分':'Inside double slip','外置复式交分':'Outside double slip',
  '非标角度':'Custom angle','密集咽喉':'Yard throat','交叉':'Diamond','近直角 89.28°':'89.28°','直角 90°':'90°',
  '点两端或拖出直线。从既有轨道上起笔画出分支，穿过它会生成交叉。':'Click two points or drag. Start on a track to branch, or draw across it to create a diamond.',
  '先定两个端点，再点曲线经过的位置。移动鼠标可预览弧度。':'Set both ends, then click a point the curve should pass through. Move to preview.',
  '按住拖动绘制中心线，松开后平滑轨迹。端点靠近线路时可吸附。':'Drag to sketch a centerline. Release to smooth. Snap the ends to nearby tracks.',
  '点击道岔编号或岔心切换进路。选中交叉后可改变设备形式。':'Click a junction or its number to change the route. Select a diamond to change its type.',
  '按住拖动平移画布。滚轮缩放，双击恢复全图。其他工具也可按住空格拖动。':'Drag to pan. Scroll to zoom, double-click to fit. Hold Space to pan with any tool.',
  '点击高亮中心线擦除整笔。误操作可按 Ctrl + Z 撤销。':'Click a highlighted line to erase its whole stroke. Ctrl+Z undoes the last change.',
  '拖动标记调整。按 Shift 沿干线滑动节点，Alt 取消吸附。Esc 取消本次拖动。':'Drag a handle. Shift slides a junction along its track. Alt disables snapping. Esc cancels.',
  '连接节点':'Junction','轨道端点':'Endpoint','曲线控制点':'Curve control',
  '当前几何无效，松开将恢复':'Invalid geometry. Release to restore.','已吸附':'Snapped',
  '未能生成轨道，已恢复拖动前的图纸':'Could not generate track. Previous drawing restored.',
  '移动并点击确定弧度 · Esc 取消':'Click to set curve · Esc cancels','选择终点 · Esc 取消':'Pick end · Esc cancels',
  '滚轮缩放 · 空格拖动':'Scroll to zoom · Space to pan','拖动调整 · Esc 取消':'Drag to adjust · Esc cancels',
  '拖动标记编辑 · 拖动空白平移':'Drag handles to edit · Drag background to pan',
  '端点太近，请拉开至少 0.3 米':'Place endpoints at least 0.3 m apart.',
  '点击岔心或圆形编号切换进路':'Click a junction or a numbered marker to switch routes.',
  '请先确定两个不同端点':'Choose two distinct endpoints.','轨距范围为 900–1700 mm':'Gauge must be 900–1700 mm.',
  '请选择由自由绘制导出的 JSON':'Choose an editable drawing exported from the editor.',
  'PNG 编码失败':'Could not encode PNG.',
  '站场图集':'Yard collection','示例进路':'Routes','转入自由绘制':'Open in editor','全图':'Fit view',
  '站场俯视图':'Yard plan','已选进路':'Selected route','自动轮换':'Cycle routes','上一站场':'Previous yard','下一站场':'Next yard',
};

export function tr(source:string) {
  if (!en()) return source;
  if (!Object.hasOwn(english,source)) throw new Error('Missing translation for '+source);
  return english[source];
}

// Bind the static template once, before the app adds runtime labels. Do not
// replace elements, so inputs, pointer capture and canvas cameras survive.
const updates: Array<()=>void> = [];
function bindTemplate() {
  const walker = document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
  for(let n=walker.nextNode();n;n=walker.nextNode()) {
    const raw=n.nodeValue!, zh=raw.trim();
    if (n.parentElement?.closest('script,style,.langPick') || !/\p{Script=Han}/u.test(zh)) continue;
    const node=n;
    updates.push(()=>{node.nodeValue=raw.replace(zh,tr(zh));});
  }
  for(const el of document.querySelectorAll('[title],[aria-label]')) {
    if (el.closest('.langPick')) continue;
    for(const name of ['title','aria-label']) {
      const zh=el.getAttribute(name);
      if(zh && /\p{Script=Han}/u.test(zh))updates.push(()=>el.setAttribute(name,tr(zh)));
    }
  }
}
export function applyLanguage() {
  if (!updates.length) bindTemplate();
  document.documentElement.lang=t('zh-CN','en');
  for(const update of updates)update();
  for(const lang of ['zh','en']){
    document.getElementById('lang-'+lang)!.setAttribute('aria-pressed',String(current===lang));
  }
}

export function setLanguage(lang:Language) {
  current=lang;
  applyLanguage();
  try {
    localStorage.setItem(key,current);
    return true;
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    return false;
  }
}

// Diagnostics belong to the geometry API. Keep its existing messages stable
// and localize the explanations only at the presentation boundary.
const diagnosticPhrases: Array<[RegExp,string]> = [
  [/ 轮缘槽受阻/g,' · Flangeway blocked'],
  [/ 轮面缺少支撑/g,' · Missing tread support'],
  [/ 的尖轨运动范围与 /g,' blade sweep intersects '],
  [/ 的可动心轨运动范围与 /g,' moving point sweep intersects '],
  [/ 相交，请调整节点或偏角/g,'. Move a toe or change the angle.'],
  [/ 无法布置共用辙叉，请调整曲线或间距/g,' cannot fit a shared frog. Adjust curvature or spacing.'],
  [/请选择由自由绘制导出的 JSON/g,'Choose an editable drawing exported from the editor'],
  [/不支持的图纸版本，仅支持版本 1/g,'Unsupported drawing version. Use version 1'],
  [/轨距范围为 900–1700 mm/g,'Gauge must be 900–1700 mm'],
  [/中心线格式有误/g,'Invalid centerline format'],
  [/图纸坐标必须在正负 10000 米以内/g,'Coordinates must be within ±10,000 m'],
  [/交叉位置与中心线不匹配/g,'Crossing does not match the centerlines'],
  [/岔位表格式有误/g,'Invalid switch table'],
  [/岔位表包含未知设备或无效进路/g,'Unknown device or invalid route in switch table'],
  [/ 的四个方向无法配成两条贯通线，请调整分支/g,' cannot form two through routes. Move a branch'],
  [/ 形成了丁字或反向接入，请把支线朝干线的行进方向延伸/g,' is a T or reversed junction. Draw the branch along the direction of travel'],
  [/ 分支方向重合，请调整曲线或分岔角度/g,' has coincident branches. Adjust the curve or angle'],
  [/中心线编号重复或为空/g,'Missing or duplicate centerline ID'],
  [/坐标必须是有限数/g,'Coordinates must be finite'],
  [/ 长度不足/g,' is too short'],
  [/两条中心线有重合段，请从分岔点直接画支线/g,'Overlapping centerlines. Start at the junction'],
  [/ 存在自环，请分成两笔绘制/g,' contains a loop. Split it into two strokes'],
  [/ 汇集超过四个方向，请拆成相邻道岔/g,' has more than four arms. Split it into adjacent turnouts'],
  [/ 接头转折较急，可改用曲线/g,' has an abrupt bend. Try a curve.'],
  [/ 分岔角较大，请放大查看尖轨/g,' has a wide angle. Zoom in to inspect the blades.'],
  [/未知交叉形式/g,'Unknown crossing type'],
  [/ 仅生成 (\d+\/\d+) 处辙叉，尝试加长支线、拉开间距或增大夹角/g,' has $1 crossings. Extend the branch, increase spacing or widen the angle.'],
  [/ 出现额外交叉，请检查曲线走向/g,' has extra crossings. Check the curve.'],
  [/ 的尖轨跟端过近，建议减小交角或改用外置交分/g,' has too little heel clearance. Reduce the angle or use an outside slip.'],
  [/ 的辙叉接近 (N\d+) 的活动尖轨，请拉开间距/g,' is close to moving blades at $1. Increase the spacing.'],
  [/道岔分支在咽喉前未达到尖端偏距/g,'Branches do not separate enough for the blade tips'],
  [/道岔尖轨的可用长度必须为正/g,'The blade needs more room'],
  [/可动心轨的跟端空间不足/g,'Not enough room for the switch heel'],
  [/可动心轨转动半径不足/g,'Insufficient swing radius'],
  [/大角度辙叉处的两条钢轨趋于重合，请调整曲线/g,'Rails overlap at the crossing. Adjust the curve'],
  [/工务尺寸超出轨距或轮缘净空范围/g,'Dimensions exceed gauge or flange clearance'],
];
export function diagnostic(text:string) {
  if(!en())return text;
  return diagnosticPhrases.reduce((s,[pattern,replacement])=>s.replace(pattern,replacement),text);
}
