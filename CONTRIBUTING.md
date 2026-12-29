# Contributing · 贡献指南

## Local checks / 本地检查

Use Node.js 22.21.0 and pnpm 11.22.0. The geometry library has no runtime dependencies. TypeScript, esbuild and Playwright are development tools.

使用 Node.js 22.21.0 和 pnpm 11.22.0。几何库没有运行时依赖，构建和测试工具按锁文件安装。装有 Google Chrome 时直接运行以下命令。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run check
```

To use Playwright's browser on Linux, install Chromium and set the channel for the checks. The local [CI workflow](.github/workflows/check.yml) follows this sequence. Its token has read-only access to repository contents. It performs no deployment.

Linux 环境可以使用 Playwright 管理的 Chromium。以下命令与 CI 选择相同的浏览器。PowerShell 里用 `$env:RAILFORM_BROWSER='chromium'` 选择它。安装浏览器和系统依赖需要联网，打开演示无需联网。

```sh
pnpm exec playwright install --with-deps chromium
RAILFORM_BROWSER=chromium pnpm run check
```

## What gets checked / 覆盖范围

- `pnpm run build` compiles the library and type-checks the browser app. It bundles scripts, styles, yard JSON and the MIT notice into one HTML file. 构建几何库、声明文件和独立网页。
- `pnpm test` runs geometry, connectivity, movement, editing, example and documentation checks against the built version. 先构建，再执行单元测试。
- `pnpm run test:browser` runs seven Playwright scripts with networking disabled. They cover editing and undo, languages and responsive layouts, route selection, saved drawings, and actual rail-layer pixels. 浏览器测试从本地打开页面，覆盖交互、图纸往返及像素采样。

The [tandem suite](test/tandem.test.mjs) removes slots and a running rail to verify detection. Its [browser companion](test/tandem.mjs) moves a toe, tests paired undo and samples both wheel paths from the fixture equations. Keep the pixel probes independent of generated channel data.

[复合道岔测试](test/tandem.test.mjs)通过移除槽口和走行轨验证检查能力。[浏览器专项](test/tandem.mjs)模拟节点拖动和联动撤销，并从样例直线方程独立计算轮缘位置。新增案例时，检测依据应独立于被测算法生成的槽口。

The history suite uses non-default routes across undo, redo and failed imports. The SVG suite opens the generated XML, validates separate layers, decodes a crossing as an image and samples the rail head and the slot. For a new diagnostic, test the code, position and measurements, plus the corrected layout that should clear it.

历史测试对比非默认岔位与视角，验证无效导入保留重做历史。SVG 测试检查真实下载的 XML、部件图层和轮缘槽透明度。新增诊断时，请覆盖问题位置、测量值及修正后警告消失的情况。

The pixel test samples flangeway centers and corresponding running heads at intervals of at most 25 mm, at 76 and 96 physical pixels per metre. The alpha value at the center of a gap must be zero. A rail head must contain metal except where a second fixed channel crosses its center. The excluded count is reported separately as `harmful`.

轮缘槽中心须完全透明。应连续处的轨头须有金属像素。另一固定通道会切断轨头的范围单独计数。若某个样本失败，先定位设备、进路和坐标，再检查线形、开槽或采样密度，不要放宽检查条件。

[All preset routes](test/routes.test.mjs) exercises all 10 types × 5 numbers × 5 profiles and their 675 local routes. The [independent Canvas checks](test/clearance.mjs) revisit the 85 sensitive routes at 165 stations. Each station probes three depths, including both slot edges, and checks tread metal. At 150 slip stations the guard must also remain present. Keep the tests independent of generated channel coordinates.

[全进路测试](test/routes.test.mjs)覆盖 10 种设备、5 个号数、5 种配置，共 675 条进路。[钢轨图层复核](test/clearance.mjs)在 85 条重点进路上选择 165 个横断面，每处检查三个槽内位置和轨头。另查 150 个交分位置的护轨实体。测试按进路线推导采样位置，避免只检查已生成的槽。

## Reporting and changes / 反馈与修改

Share a minimal drawing, the tool or route used, the expected connection, a screenshot and the browser version. Remove private project names and real-world data you cannot share. For a geometry change, include a small test that reproduces the problem. For a UI change, check both languages on a narrow screen and a desktop.

报告问题请附可复现的最小图纸、所选工具或进路、预期连接、截图和浏览器版本。分享前清理私人项目名和不可公开的数据。修改几何时补充小图回归，修改界面时检查中英文及手机和桌面布局。

Keep browser code in `demo/` and reusable geometry in `src/`. The three JSON layouts in `examples/` are the editor's version 1 format. A new itinerary should name the original stroke IDs in order. Verify every port transition and both endpoints before adding it to the gallery.

浏览器逻辑放在 `demo/`，可复用几何放在 `src/`。新站场使用编辑器的第 1 版 JSON 格式。示例进路按实际通过顺序写中心线 ID，逐项验证端口连接及两端位置。
