# Railform 0.5.1 · API

[English overview](../README.md) · [中文说明](../README.zh-CN.md) · [Types / 类型](../src/types.ts) · [Exports / 导出](../src/index.ts)

Build first and run each JavaScript block as a separate `example.mjs` from the repository root. The module entry is `dist/index.js`, with declarations in `dist/index.d.ts`.

先运行 `pnpm run build`，再把每段示例单独保存为根目录的 `example.mjs`，执行 `node example.mjs`。所有示例使用原生 ES 模块。

## Units / 单位

| Field / 字段 | Unit / 单位 |
|---|---|
| Coordinates, distances, library gauge / 坐标、距离、库轨距 | metres / 米 |
| Saved editor `drawing.gauge` / 图纸轨距 | millimetres / 毫米 |
| `angleDeg`, `device.angleDeg` | degrees / 度 |
| `Pose.angle`, `heartPose().angle` | radians / 弧度 |
| `seconds`, `dt` | seconds / 秒 |

The editor places positive X to the right and positive Y down. In a saved file, `units: "m"` applies to point coordinates. Convert the saved gauge separately.

编辑器中 X 向右增加，Y 向下增加。图纸里的 `units: "m"` 指坐标，调用几何库前将 `drawing.gauge` 除以 1000。

## Centerlines and editing / 中心线与编辑

```js
import { readFileSync } from 'node:fs';
import { buildDrawing, editHandles, beginHandleEdit } from './dist/index.js';

const { drawing } = JSON.parse(readFileSync('examples/pine-ridge.json', 'utf8'));
const { lines, gauge, crossings } = drawing;
const options = { gauge: gauge / 1000, crossings };
const initial = buildDrawing(lines, options);
const handles = editHandles(lines, initial.layout.nodes);
const end = handles.find(h => h.kind === 'endpoint' && h.lines.includes('north-spur'));
const edit = beginHandleEdit(lines, end);
const moved = edit({ x: end.point.x - 3, y: end.point.y - 2 });
const next = buildDrawing(moved.lines, options);
console.log(next.devices.length, next.warnings.length);
```

Expected output / 预期输出　`8 0`

- `inferLayout(lines, options)` splits at-grade strokes into nodes and edges. Each stroke needs a unique ID and at least two distinct points. `snapM` snaps an endpoint to an earlier line within this distance. It defaults to zero.
- `buildDrawing(lines, options)` also returns compiled edges, `detail`, `devices`, warnings and an `origin` map from edge IDs to stroke IDs. Use `junctionKey(point)` to select equipment in `options.crossings`. When moving a crossing, reassign a custom type to the new coordinate key.
- `curveThrough(start, middle, end)` interpolates the middle point. `curveControl(line)` recovers the quadratic control point for uniformly sampled quadratic curves. `editHandles` finds draggable nodes and endpoints, adding a control handle when available.
- `beginHandleEdit(lines, handle)` returns a gesture function. Keep this function for the entire drag and call it with `(point, snapM, slide)`. It returns new lines and the effective point. A true `slide` constrains a junction with a single host to that line.

每笔中心线有唯一 ID 和至少两个不同的点。`inferLayout` 把相交处拆成节点。端点可按 `snapM` 吸附到之前的线。`buildDrawing` 还会生成几何和诊断，`origin` 可追溯每段轨道属于哪一笔。设备类型覆盖表按交点的坐标键保存，移动后要更新对应键。编辑器会按原线组合迁移这个设置。

`curveThrough` 的第二个点是曲线经过的位置，`curveControl` 返回实际控制点。每次按下指针时创建一次编辑函数，移动时反复传入新坐标。松开后只保存最后一次结果。主线形状改变时，接入的支线按弧长比例跟随。

## Equipment and motion / 设备与动作

```js
import { createTurnout, buildTrack, createSwitch, driveSwitch, advanceSwitch,
  activeIndex, targetIndex, heartPose } from './dist/index.js';

const layout = createTurnout({ kind: 'movable_point_diamond', number: 9 });
const { detail } = buildTrack(layout);
const node = layout.nodes[0];
const sw = createSwitch(node, 0, 1);
driveSwitch(sw, node.routes.length, 1);
advanceSwitch(sw, node.routes.length, 0.5);
const pose = heartPose(detail.clusters[0].hearts[0], sw);
console.log(activeIndex(sw), targetIndex(sw), sw.moving, pose.center.length > 0);
```

Expected output / 预期输出　`0 1 true true`

- `createTurnout({ kind, number, gauge, profile })` accepts a type from `TURNOUT_KINDS`. Choose a nominal number (6, 8, 9, 12, 16) or `angleDeg` (3.5–10). The preset gauge range is 0.9–1.7 m. These angle limits apply to presets. The editor also accepts nonstandard angles.
- `buildTrack(layout)` returns sampled edges and track detail. `sampleEdge(edge, s)` returns the pose at arc length `s`. Reuse the layout object to reuse cached geometry. After an in-place edit, call `invalidateMapCaches(layout)` before querying it again.
- `createSwitch(node, route, seconds)` creates mutable motion state. `driveSwitch` sets a zero-based destination. Call `advanceSwitch` with elapsed seconds. While `moving` is true, `activeIndex` still refers to the last settled setting. Use `targetIndex` to read the requested route, `bladeThrow` for blade displacement, and `heartPose` for the rigid tongue outlines.

标准样板通过 `number` 或 `angleDeg` 指定几何，二者只能选一个。直接传入中心线时可使用非标准交角。地图按对象缓存，原地编辑后要调用 `invalidateMapCaches`。`driveSwitch` 和 `advanceSwitch` 会修改传入的开关状态。路由编号从零开始，动作期间 `activeIndex` 仍表示上一次到位的进路。

## Drawing files, diagnostics and SVG / 图纸、诊断与 SVG

```js
import { readFileSync } from 'node:fs';
import { prepareDrawingFile, exportTrackSvg } from './dist/index.js';

const input = JSON.parse(readFileSync('examples/northbank.json', 'utf8'));
const { network, switches } = prepareDrawingFile(input);
const xml = exportTrackSvg(network.layout, {
  switches, title: 'Northbank Terminal', sleepers: true
});
console.log(network.diagnostics.length, xml.includes('id="rails"'));
```

Expected output / 预期输出　`0 true`

### prepareDrawingFile(data)

Pass a parsed JSON value. The result contains `drawing`, `switches` and a freshly computed `network`. The validator accepts version 1 and legacy files without an explicit version, requires `units: "m"`, a gauge of 900–1700 mm and unique line IDs, and validates each crossing and requested switch route. A switch table is optional. Cached `layout` and `detail` values are ignored. A failed check throws before an editor history entry is created.

传入解析后的 JSON 对象，返回经过检查的图纸、岔位表和重新生成的网络。坐标必须是有限数，绝对值小于 10000 米。每条线至少两个不同的点。设备覆盖表使用 `junctionKey` 生成的坐标键，岔位表的值是从零开始的路由编号。图纸可以不含岔位表。导入前检查设备位置和进路范围，重新计算几何，不直接使用保存的绘图缓存。

### TrackDiagnostic

`inferLayout` and `buildDrawing` return structured `diagnostics` alongside the original `warnings` strings. Each result carries `code`, `level`, `message` and a point in world coordinates. When available, `related` identifies the other end of a measurement. Use stable codes to drive UI behavior. A `GeometryInputError` exposes a single `diagnostic` on errors with an identifiable location. Other input exceptions may only carry a message.

几何诊断使用米制坐标。位置明确的拓扑错误通过 `GeometryInputError.diagnostic` 返回，常规格式错误通过异常消息返回。告警保留原有的字符串接口。优先按 `code` 分类，避免解析显示文本。

| Code | Position / 位置 | Data / 数据 |
|---|---|---|
| `wide-angle`, `sharp-joint` | Branch or joint / 分岔或折角 | `angleDeg` |
| `missing-crossing`, `extra-crossing` | Affected device / 对应设备 | `count`, `expected` |
| `blade-clearance`, `heel-clearance` | Pair of measured points / 两处采样点 | `related`, `distanceM` |
| `overlap` | Shared segment / 重合段 | `related`, `distanceM` |
| `loop`, `invalid-junction` | Problem node / 问题节点 | `nodeId` |

## Unified diagnostics · 统一诊断

Use `diagnoseTrack(network, options?)` with the result of `buildTrack(layout)`, `buildDrawing(lines)` or `prepareDrawingFile(data).network`. The result of `buildTrack` now includes `layout`. The static part of the report combines device findings with motion and fit problems across adjacent devices.

`diagnoseTrack` 可直接接收标准样板、自由绘制或图纸导入的编译结果。`buildTrack` 现在也返回 `layout`。静态检查合并单个设备和相邻设备的问题，进路检查按目标岔位另行计算。

```js
import { readFileSync } from 'node:fs';
import { buildTrack, createTurnout, diagnoseTrack, pairRoutes, prepareDrawingFile } from './dist/index.js';

const preset = buildTrack(createTurnout({ kind: 'single_slip', number: 9 }));
const check = diagnoseTrack(preset);
console.log(check.clear, check.routes.length);

const data = JSON.parse(readFileSync('examples/tandem-16m.json', 'utf8'));
const { network } = prepareDrawingFile(data);
const pair = network.detail.turnoutPairs.find(p => p.first === 'N5' && p.second === 'N7');
const report = diagnoseTrack(network, { routes: pairRoutes(network, pair) });
console.log(report.clear, report.errors.map(d => d.code).join(','));
```

Expected output · 预期输出

```text
true 3
false motion-conflict,flange-blocked
```

- `routes: 'all'` is the default. It samples each local port route, in node and route order. Pass `'none'` for static diagnostics only, or pass an array of plans from `deviceRoute` or `pairRoutes` for a selected scope. `settings` supplies other switch positions. Each plan takes precedence at its own switches.
- `diagnostics` contains the combined records. `warnings` and `errors` are filtered arrays of records. `clear` requires no errors anywhere in the layout and a clear result for each sampled route. Warnings remain visible. With `'none'`, a clear result concerns only static checks.
- `routes[i]` holds `plan`, `clear`, `samples` and `issues`. For `flange-blocked` and `missing-support`, the diagnostic's zero-based `routeIndex` refers to this array. The affected rail is indicated by `side`, with the first sample in `point`, optional last sample in `related` and affected length in `distanceM`. Motion conflicts are listed once at the physical location and remain visible in each affected route's issues.

默认按节点和本地进路顺序检查每台设备的全部进路。要检查相邻两组道岔联动后的三条路线，请传入 `pairRoutes` 的结果。拖动时可用 `{ routes: 'none' }` 只查静态结构。指定 `settings` 可以设置其他岔位，进路自身的设置优先。

`diagnostics` 是汇总列表，`warnings` 和 `errors` 分别是警告与错误记录。整个布局无错误且所选进路都通过时，`clear` 为真。只查静态结构时，这个值仅代表静态检查结果。检查单条进路请读 `routes[i].clear`。

`flange-blocked` 表示轮缘槽受阻，`missing-support` 表示轮面支撑缺失。用从零开始的 `routeIndex` 查 `routes` 中的方案，用 `side`、`point`、`related` 和 `distanceM` 定位。共用的运动冲突在汇总中只列一次，受影响的各条进路保留各自的 `issues`。

The original drawing fields retain their 0.5.0 meanings. In particular, `network.warnings` is a list of device-level message strings. Use the report for a full check. Invalid input can still throw before compilation finishes.

旧字段保留 0.5.0 的含义。特别是 `network.warnings` 仍为局部设备的消息字符串数组。需要完整结论时请读取汇总报告。无效输入在编译完成前仍可抛出异常。

## Paired switches and passage · 复合道岔与通行

See [three runnable cases](tandem.md). The drawing format is still v1. The following values are derived again on import. 图纸仍为 v1，以下几何与报告在导入时重新计算。

- `detail.turnoutPairs` lists adjacent opposite-hand candidates. Each has `first`, `second`, `spacingM` and `kind` (`tandem`, `conflict` or `independent`). A conflict can give `reason` (`motion`, `space`, `multiple`) and `point`. 共用 V 形辙叉位于 `detail.clusters[].crossings`，标识为两个节点编号以 + 相连。原节点的 `devices[].crossings` 只统计本节点的辙叉。
- `detail.motionConflicts` gives the swept part, node, location and foreign edge or device. `buildDrawing` adds `panelDiagnostics` for motion conflicts and insufficient space. Existing local clearance warnings take priority at a duplicate location. 汇总接口合并 `diagnostics` 与 `panelDiagnostics`。新代码为 `motion-conflict` 和 `compound-clearance`，原 `warnings` 仍对应局部设备诊断。
- `deviceRoute(network, nodeId, index)` returns one plan. `pairRoutes(network, pair)` returns three in first branch, through, second branch order. A plan contains `points`, `edges`, and target `settings`. 设备按进路索引选路，复合结构依次返回第一支线、直行、第二支线。唯一可接入的相邻岔位一并列入设置。
- `inspectRoute(network, plan, settings?)` uses the plan's settings first, then other supplied route indices and initial positions. It returns `clear`, the number of samples across both sides, and `issues`. Codes are `motion`, `space`, `flange` and `support`. 冲突位置用 `point` 表示，连续区段可含 `end` 和 `lengthM`。沿进路方向，法向量为 (−dy, dx)，`side` 表示沿该法向的正负方向。

### exportTrackSvg(layout, options)

Returns UTF-8 XML text without a DOM. Write the string to a file with a `.svg` suffix. By default the view box covers all rails and sleepers, the background is transparent and one drawing unit is one metre. A browser may display the SVG at any pixel size. The steel group uses a luminance mask for the physical flangeways. Programs that discard SVG masks can fill those gaps.

- `switches` accepts numeric routes or current `SwitchRuntimeState` values keyed by node ID. Use the latter to capture a throw in progress.
- `view` accepts CSS pixel width and height `w` and `h`, screen `origin` of world zero, `scale` in pixels per metre and rotation `angle` in radians. It enables the dark background and camera framing.
- `sleepers`, `centerlines`, `route`, `routeMoving`, `platforms`, `labels` and `diagnostics` control vector layers. See [SvgOptions](../src/svg.ts) for the accepted types.

默认导出透明背景的完整轨道，图纸坐标单位为米。传入 `view` 可按相机参数取景。传数值岔位表示已到位，传运行态可保留中间位置。轮缘槽由 SVG 蒙版切出，忽略蒙版的绘图软件可能把槽位显示为实心。画布纹理、网格、编辑手柄和操作按钮不属于矢量图纸。

## Output / 输出

`detail.rails` contains running rails. Each cluster groups bearers, chairs, blades, guard and wing rails, crossing geometry and channels. `detail.guides` gives local paths through slips and staggered turnouts. Renderer and example itineraries live in `demo/`. The library does not allocate traffic or grant movement authority.

`detail.rails` 是运行钢轨折线。每个 `cluster` 保存岔枕、扣件位置、尖轨、护轨、翼轨、辙叉和轮缘槽。`detail.guides` 记录交分转线及错位三开的局部曲线。站场示例只检查允许的连接，没有接入列车调度和行车授权。几何警告沿用库内文本，演示界面负责英文显示。
