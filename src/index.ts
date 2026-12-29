import { compileMapEdges } from './geometry.js';
import { getTrackDetail } from './trackworkGeometry.js';
import type { TrackLayout } from './types.js';

export * from './types.js';
export * from './trackworkGeometry.js';
export * from './trackStandards.js';
export * from './trackwork.js';
export * from './presets.js';
export * from './geometry.js';
export { invalidateMapCaches } from './mapCache.js';
export type { BladeSection, BladeLeaf, OutwardSample, SleeperLine } from './turnoutPrimitives.js';

/** Use a new layout object after edits, or invalidate the existing one first. */
export function buildTrack(layout: TrackLayout) {
  const compiled = compileMapEdges(layout);
  return { layout, compiled, detail: getTrackDetail(layout, compiled) };
}
export { diagnoseTrack, type DiagnosticOptions } from './diagnostics.js';
export * from './drawing.js';
export * from './editing.js';
export * from './document.js';
export * from './svg.js';
export * from './passage.js';
export type { MotionConflict } from './motion.js';
