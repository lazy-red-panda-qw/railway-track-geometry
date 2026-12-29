# Tandem turnouts and route checks · 复合道岔与进路检查

[English overview](../README.md) · [中文概览](../README.zh-CN.md) · [API](api.md)

## Three layouts, the same branch angles

Open the offline page and choose **Editor → Tandem turnouts**. The three buttons load editable drawings. The 1,435 mm gauge and branch angles of approximately 4.48° and 11.27° are the same in each one. The distances below describe these examples only.

- [9 m](../examples/tandem-9m.json) · `#tandem/9`. The inner running rails of the two branches intersect beyond both blades. Select **Locate shared frog** to see the extra V and its two slots. The original two switches still have two positions each.
- [16 m](../examples/tandem-16m.json) · `#tandem/16`. N7's blade sweeps through rail E7. The editor marks the collision and withholds the shared frog. Branch 1 also has a measured flange obstruction. The through route may have clear slots while the mechanism is obstructed.
- [24 m](../examples/tandem-24m.json) · `#tandem/24`. Only the backward extension of the second branch intersects the first inner rail. Two ordinary turnouts suffice.

Select a route in the side panel to set the required switches together. Undo restores the previous positions in one step. The floating controls on the canvas still operate one device. Hold Shift and drag N7 along the main track. The far end stays in place during a drag, so the angle changes too. Reload a case to compare at constant angles.

![Shared frog and branch routes](tandem-en.png)
![Blade movement through a foreign rail](clash-en.png)

## 三份图纸，两个相同的分岔角

打开离线网页，进入 **自由绘制 → 复合道岔**。三张图的轨距都是 1,435 毫米，分岔角约为 4.48° 和 11.27°。间距只用于复现案例，工程判断取决于实际轨形。

- [9 米](../examples/tandem-9m.json) · 两条支线内轨在尖轨尾部之后相交。点“定位共用辙叉”，可以看到第三副 V 形辙叉及两道轮缘槽。两组道岔各自保留原有的两个岔位。
- [16 米](../examples/tandem-16m.json) · N7 尖轨运动时会碰到 E7 钢轨。引擎标红干涉区并停止补叉。第一支线的轮缘槽也有阻挡。直行即使槽口通畅，转辙机构仍有干涉风险。
- [24 米](../examples/tandem-24m.json) · 两条支线内轨只有反向延长线相交，实际轨段分离，保留两组独立单开。

点侧栏的第一支线、直行或第二支线，相关设备会按进路联动，撤销一次恢复原有岔位。画布下方的按钮仍可单独扳动一组道岔。按住 Shift 沿正线拖动 N7，远端固定，分岔角也随之变化。要在相同角度比较不同间距，可重新点三份样例。

![共用辙叉与三条进路](tandem-zh.png)
![尖轨运动范围与另一条钢轨相交](clash-zh.png)

## Using the library · 调用几何库

Run from the project root after building. 构建后在项目根目录运行。

```js
import { readFileSync } from 'node:fs';
import { prepareDrawingFile, pairRoutes, inspectRoute } from './dist/index.js';

for (const spacing of [9, 16, 24]) {
  const source = readFileSync('./examples/tandem-' + spacing + 'm.json', 'utf8');
  const { network } = prepareDrawingFile(JSON.parse(source));
  const pair = network.detail.turnoutPairs.find(p => p.first === 'N5' && p.second === 'N7');
  const reports = pairRoutes(network, pair).map(plan => inspectRoute(network, plan));
  console.log(spacing, pair.kind, reports.filter(r => r.clear).length);
}
```

Expected output · 预期输出

```text
9 tandem 3
16 conflict 0
24 independent 3
```

## What the checks measure · 检查范围

**Geometry.** The solver follows the straight exit to the next facing turnout and compares opposite-hand branch rails at their gauge and head offsets. It uses the finite sampled curves. A single intersection with enough space for the throat and clear of moving parts receives a shared V, wing rails, checks and flangeways. Guards start beyond the blade heels. A shared V adds steel geometry only. It never connects the two branches as a new route. The automatic solver covers directly adjacent, opposite-hand binary turnouts. More complex ladders are considered one adjacent pair at a time.

**几何。** 引擎沿直行出口寻找下一组同向驶入、向相反侧分岔的单开道岔，按轨距和轨头宽度求两条支线实际内轨的交点。若只有一个交点，活动区和咽喉空间都合适，就生成共用辙叉、翼轨、护轨和轮缘槽。护轨从尖轨尾端之后开始。共用辙叉只改变钢轨形状，不增加两支线之间的通路。自动处理范围为直接相邻的异向分岔，密集站场逐对判断。

**Motion.** Short strips of a blade are bounded over their travel. Movable K points use nine angular positions per strip. The resulting areas are compared with non-incident running rails and with moving parts of other devices. A conflict indicates a possible collision during a throw. The check is conservative across switch positions.

**运动。** 逐小段计算尖轨在整个行程内扫过的区域。可动心轨每段取九个角度位置。与其他线路的固定走行轨、其他设备的活动区域比较。出现干涉表示扳动过程中存在碰撞风险，检查覆盖多个岔位。

**Passage.** At the planned switch settings, Railform derives left and right tracks from the requested route, independently of the slot list. Stations are at most 20 mm apart. Each side uses three transverse probes inside the flange channel and three possible support locations across the rail head. A designed crossing slot over a rail body is allowed. The reported length is the sum of affected sample intervals. These are sampled 2D checks for simulation and illustration. They omit wheel profiles, dynamic loads, vehicle envelopes and interlocking.

**通行。** 引擎根据目标进路独立推导左右轮迹。沿线采样间距不超过 20 毫米，每侧在槽内横向检查三个位置，并在轨头宽度内寻找轮面支撑。已有钢轨上按设计开出的辙叉槽允许短暂中断。报告长度为受影响采样小段的长度之和。二维采样适合游戏和图解，不包含真实轮型、动力载荷、车体限界和联锁验证。
