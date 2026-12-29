# Railform

[Live demo](https://lazy-red-panda-qw.github.io/railway-track-geometry/?lang=en) · [Tandem turnout](https://lazy-red-panda-qw.github.io/railway-track-geometry/?lang=en#tandem/9) · [Download the offline demo](https://github.com/lazy-red-panda-qw/railway-track-geometry/releases/download/v0.5.1/Railform-0.5.1.html) · [Releases](https://github.com/lazy-red-panda-qw/railway-track-geometry/releases)

**2D railway geometry for games, map editors and interactive diagrams.** Draw a branch, move its junction and watch the rails, blades, frogs and sleepers follow. Railform includes a TypeScript library with zero runtime dependencies and a bilingual Canvas editor.

[简体中文](README.zh-CN.md) · [API guide](docs/api.md) · [Yard examples](docs/yards.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

![Northbank Terminal with six terminal tracks, platforms and a route through the scissors crossover](docs/northbank.png)

## Try it offline

Open `index.html` in a browser. If you only have the source files, build them first. You can share the resulting HTML as a single file. The MIT notice is embedded in it.

1. Select **EN** and open **Yards**. Pick a route at Northbank Terminal. The orange line follows the selected route from A to B. Zoom into the scissors crossover by selecting its callout.
2. Choose **Open in editor**. The editor copies the layout and the current switch positions. Press **E** to edit, or use **Switch** to throw an individual turnout. Undo restores the previous drawing.
3. Save an editable JSON file through **Export** before reloading. Use **Import JSON** to open it again. PNG export saves the current canvas.

The language switch works without resetting the camera, the selected route or the drawing history. The preference is saved when browser storage is available. Add `?lang=en` or `?lang=zh` before a URL fragment to choose a language on startup. For example, open `index.html?lang=en#yards/pine-ridge` to inspect the narrow-gauge junction.

## 0.5.1 · Check a route

Open the standalone HTML or build the project below. Start at `index.html?lang=en#guard` to inspect a No. 9 single slip. Select **Guard detail** to see the space between the guard and the running rail. Try **Staggered three-way → #6 → Second joint**, or use `#joint`. Changing the angle or gauge recalculates the result for all local routes in the selected preset.

![Guard clearance and three route checks on the single slip](docs/guard-en.png)

The library provides [a unified diagnostic report](docs/api.md#unified-diagnostics--统一诊断) for presets and editable networks. It covers device geometry, moving parts, flange clearance and tread support. The standard test matrix contains 250 layouts and 675 route settings. See [the geometry notes](docs/geometry.md) and [project origins](docs/provenance.md).

## Inspect a tandem turnout

Open **Editor → Tandem turnouts**, or start with `index.html?lang=en#tandem/9`. Select a branch, zoom to the shared frog, then drag the next switch along the line with Shift. The panel checks both flangeways and rail support at each planned setting. A motion conflict blocks automatic cutting even when the straight wheel path is clear.

![Two switches and one shared crossing](docs/tandem-en.png)

Compare the [9 m, 16 m and 24 m drawings](docs/tandem.md) for a shared V, a blade clash and two independent turnouts. The solver follows directly adjacent switches diverging to opposite sides. The drawings use the same angles so the effect of spacing is visible.

## Inspect and export

Open **Editor → Try a diagnostic layout** or start at `index.html?lang=en#diagnostics`. Click a marker or its row to inspect the location. Click again to fit the whole drawing. The **Show** checkbox hides the overlay without dismissing the list.

![The three diagnostic markers and their measured positions](docs/diagnostics-en.png)

1. Inspect the wide left branch at 32.62°.
2. The short right branch has zero of one expected frogs. Press **E** and drag its outer endpoint farther from the main line. The warning clears when a frog fits.
3. Select **Blade clearance** to see a crossing center and the nearby blade sample. Hold Shift to slide the second turnout along the line. The 0.25 m proximity threshold is a drawing aid only.

**Current view · SVG** preserves framing, rotation, active route and visible diagnostics. **Full drawing · SVG** fits all track geometry on a transparent background, including sleepers and switch positions, without route highlights or annotations. SVG uses paths, polygons and masks. It omits UI controls and editing handles. Keep the editable JSON when you need to continue working in Railform.

Undo and redo keep the target switch settings, selected device and camera together with the drawing. Import checks the version, units, centerlines, geometry and route indices before modifying the editor. Valid version 1 and compatible unversioned drawings are accepted. Failed imports preserve both history stacks. Geometry warnings remain editable.

## Build and test

Use Node.js 22.21.0 and pnpm 11.22.0. Run these commands from the project root.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm test
```

The build emits ES modules and declarations in `dist/` and a standalone `index.html`. Unit tests load the compiled modules. For the full build, unit and browser suite, install Google Chrome locally and run `pnpm run check`. See [browser options and automation](CONTRIBUTING.md) for the Chromium alternative.

## Generate a branch

Save this example as `example.mjs` in the project root after building. Run `node example.mjs`.

```js
import { buildDrawing, curveThrough } from './dist/index.js';

const yard = buildDrawing([
  { id: 'main', points: [{ x: -50, y: 0 }, { x: 50, y: 0 }] },
  { id: 'branch', points: curveThrough(
    { x: -12, y: 0 }, { x: 10, y: 5 }, { x: 39, y: 15 }
  ) },
], { gauge: 1.435, snapM: 0.1 });

for (const device of yard.devices) {
  console.log(device.kind, device.angleDeg.toFixed(2), device.crossings.length);
}
```

The output is `curved_wye 7.96 1`. The curve branches at an estimated 7.96 degrees and contains one frog. Coordinates and gauge are in metres.

## Explore the model

- **Turnouts** contains ten equipment presets. Compare blade positions, switch-diamond throw and flangeway cuts at different gauges and angles.
- **Yards** contains three original layouts and fifteen selectable itineraries. Each route is checked against the port connections of the generated track graph. Distances follow the sampled centerline and slip guides.
- **Editor** supports straight lines, three-point curves, freehand strokes, snapping, local switch control and undo. Cyan circles move endpoints, orange diamonds move junctions and purple squares adjust quadratic control points. Hold Shift to slide a junction along its parent track. Alt suspends snapping. Escape cancels a gesture.

Railform models a single plane. Two crossing lines produce a fixed diamond by default. Select a slip to allow line changes. Signs, platforms, end beams and route descriptions in the gallery belong to the illustration layer. Only the editable railway geometry and selected switch positions transfer to the editor.

The geometry originated in Yardmaster. The examples use original centerlines and run independently of that game. Equipment dimensions and throw models illustrate railway geometry. Real track design, clearances and operating limits require engineering verification.

See [geometry references](docs/geometry.md), [release notes](CHANGELOG.md) and the [MIT license](LICENSE).
