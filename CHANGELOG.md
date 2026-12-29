# Railform 0.5.1

- Keep full-width blade sections numerically stable. Fit inside slip guards to the turning path and trim both rails at the second toe of a staggered three-way.
- Add `diagnoseTrack` for static findings and sampled route checks. `buildTrack` also returns its input layout. The editor drawing format stays at v1.
- Show live route counts in the preset view. Inspect the guard and second joint via `#guard` and `#joint`. Preset JSON includes `diagnostics` and `routeChecks`.
- Exercise 675 local routes and check both sides of sensitive flangeways in the browser.

- 修正尖轨满宽段的浮点回退。交分护轨按转向曲线预留空间，错位三开的第二接头按两轨交点修剪。
- 新增统一诊断 `diagnoseTrack`。`buildTrack` 同时返回布局。自由绘制图纸沿用 v1。
- 标准样板显示进路通过数，可定位护轨和第二接头。样板 JSON 添加静态与进路检查结果。
- 自动遍历 675 条进路，浏览器检查重点位置的槽边、轨头与护轨。

# Railform 0.5.0

- Recognize adjacent opposite-hand turnouts, fit shared V crossings and trim the stock rails at angled joints. Preserve both switches and their original routes.
- Limit the blade taper to the space between the stock rail and the running face on tight curves.
- Inspect blade and movable point travel, both flangeways and tread support. Try the editable 9 m, 16 m and 24 m cases under `#tandem`.
- 自动识别相邻异向分岔，按空间条件补设共用辙叉，修剪折角处的基本轨接头。保留原节点和岔位。
- 按基本轨与走行面之间的实际空间修剪曲线尖轨内侧。
- 新增尖轨及可动心轨运动干涉、轮缘槽和轮面支撑检查。自由绘制页提供三份可编辑图纸、联动扳岔与定位标记。

# Railform 0.4.1

- Restore switch targets, selection and camera on undo and redo. Keep one history entry per drag. Validate drawing versions, centerlines, equipment and routes before replacing the current document.
- Show numbered diagnostics and measurements in both languages. Select an issue to zoom to its location. The editable example is available at `#diagnostics`.
- Export the current view or a transparent full-layout SVG from all three tabs. The library also exposes `exportTrackSvg` and `prepareDrawingFile`.

- 撤销和重做恢复岔位、选中设备与镜头，拖动仍按一次操作记录。导入先检查版本、中心线、设备、几何和进路。
- 新增可定位的双语几何诊断、测量标记和可编辑示例，入口为 `#diagnostics`。
- 三个页面均可导出当前视图和透明背景完整图纸的 SVG，几何库新增图纸预检及 SVG 接口。

# Railform 0.4.0

## English

- Switch between English and Simplified Chinese in place. Language selection covers controls, callouts, editor guidance, route details and geometry warnings.
- Explore East Quay Yard, Northbank Terminal and Pine Ridge Junction. Follow fifteen connected itineraries, focus on a junction or copy a layout into the editor.
- Retain version 1 drawing files. The editor now rebuilds handles before repainting after undo or import. An inside slip warns when its blade heel is close to an obtuse crossing.
- Add a single verification command, browser automation for both languages, pixel coverage for all three yards and a read-only CI configuration.
- Include the MIT license in the project and offline demo.

## 中文

- 支持中英文原地切换，覆盖按钮、部件标注、绘图提示、进路信息和几何警告。
- 新增东港编组场、北岸终到站、松岭联络站，共 15 条示例进路。支持轮换、标注放大和转入自由绘制。
- 沿用第 1 版图纸格式。修复撤销或导入图纸时旧手柄引用失效的问题，新增内置交分尖轨跟端过近提示。
- 新增一键验证、双语浏览器检查和三组站场的像素采样，提供只读 CI 配置。
- 工程和离线演示均包含 MIT 许可。
