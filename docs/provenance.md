# Project origins and distribution · 来源与分发

Railform is distributed under the [MIT license](../LICENSE). The geometry code originated in Yardmaster. It grew into a standalone TypeScript library with a separate browser editor. The game and this repository can be built independently.

Railform 采用 [MIT 许可](../LICENSE)。核心几何算法源于 Yardmaster 的轨道绘制模块，随后发展出独立的 TypeScript 库和网页编辑器。两者可独立构建。

## Code and examples · 代码与示例

- [Track geometry](../src/trackworkGeometry.ts), [blade primitives](../src/turnoutPrimitives.ts) and [steel rendering](../demo/steelLayer.ts) implement the track model and display. The project uses a planar model with configurable illustrative dimensions. [Geometry notes](geometry.md) distinguish the model from engineering references.
- The JSON files in [examples](../examples) contain constructed centerlines, route settings and equipment selections. The three [tandem cases](tandem.md) recreate a synthetic layout at three spacings. The illustrations in this repository are screenshots of the local demo.
- The [TypeScript library](../src/index.ts) uses no runtime packages. TypeScript, esbuild and Playwright are development tools listed in [package.json](../package.json) and pinned in [the lockfile](../pnpm-lock.yaml). The build embeds the project license in the self-contained HTML.

[轨道几何](../src/trackworkGeometry.ts)、[尖轨计算](../src/turnoutPrimitives.ts)和[钢轨绘制](../demo/steelLayer.ts)实现二维模型。设备尺寸可配置，模型假设与结构参考见[几何说明](geometry.md)。

[示例](../examples)使用人工构造的中心线和设备设置。[三份相邻道岔图纸](tandem.md)展示相同分岔角下的不同间距。配图来自本地网页演示。

几何库无运行时依赖。编译、打包和浏览器测试分别使用 TypeScript、esbuild 和 Playwright。版本见 [package.json](../package.json) 与[锁文件](../pnpm-lock.yaml)。离线网页内嵌项目许可。

## Contributions · 贡献

Use original or appropriately licensed material. Identify the origin and license of any code, drawing or image adapted from another project. Keep private layouts and local save files out of public reports.

请提交原创或拥有相应授权的内容。改编外部代码、图纸或图片时附上来源和许可。公开反馈前请移除私人线路和本地存档。
