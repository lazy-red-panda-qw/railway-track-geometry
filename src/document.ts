import { buildDrawing, CROSSING_KINDS, junctionKey, type Centerline, type CrossingKind } from './drawing.js';

/** Version 1 uses metres for coordinates and millimetres for the UI gauge. */
export interface Drawing {
  lines: Centerline[];
  gauge: number;
  crossings: Record<string, CrossingKind>;
}
export interface DrawingState {
  drawing: Drawing;
  switches: Record<string,number>;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Validate in isolation, including the generated network. Never use supplied
 * detail, computed routes or other cached output as authoritative geometry. */
export function prepareDrawingFile(data: unknown) {
  if (!record(data)) throw new Error('请选择由自由绘制导出的 JSON');
  if (data.version !== undefined && data.version !== 1) throw new Error('不支持的图纸版本，仅支持版本 1');
  const source = data.drawing;
  if (data.units !== 'm' || !record(source) || !Array.isArray(source.lines) || !record(source.crossings)) {
    throw new Error('请选择由自由绘制导出的 JSON');
  }
  const gauge = source.gauge;
  if (typeof gauge !== 'number' || !Number.isInteger(gauge) || gauge < 900 || gauge > 1700) {
    throw new Error('轨距范围为 900–1700 mm');
  }
  const lines: Centerline[] = source.lines.map(line => {
    if (!record(line) || typeof line.id !== 'string' || !line.id.trim() ||
        !Array.isArray(line.points) || line.points.length < 2) throw new Error('中心线格式有误');
    const points = line.points.map((point: unknown) => {
      if (!record(point) || typeof point.x !== 'number' || typeof point.y !== 'number' ||
          !(Math.abs(point.x) < 10000 && Math.abs(point.y) < 10000)) {
        throw new Error('图纸坐标必须在正负 10000 米以内');
      }
      return { x:point.x, y:point.y };
    });
    return {id:line.id, points};
  });
  const crossings: Drawing['crossings'] = {};
  for (const [key,value] of Object.entries(source.crossings)) {
    if (!/^-?\d+\/-?\d+$/.test(key) || !CROSSING_KINDS.some(k=>k===value)) throw new Error('未知交叉形式');
    crossings[key]=value as CrossingKind;
  }
  const drawing = { gauge, lines, crossings };
  const network = buildDrawing(lines, { gauge:gauge/1000, crossings });
  const nodes = new Map(network.devices.map(d=>[d.nodeId,d.node]));
  const locations = new Set(network.devices.filter(d=>CROSSING_KINDS.some(k=>k===d.kind))
    .map(d=>junctionKey(d.node.pos)));
  for (const key of Object.keys(crossings)) {
    if (!locations.has(key)) throw new Error('交叉位置与中心线不匹配');
  }
  const requested = data.switches === undefined ? {} : data.switches;
  if (!record(requested)) throw new Error('岔位表格式有误');
  const switches: DrawingState['switches'] = {};
  for (const [id,value] of Object.entries(requested)) {
    const count = nodes.get(id)?.routes?.length;
    if (!count || typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= count) {
      throw new Error('岔位表包含未知设备或无效进路');
    }
    switches[id]=value;
  }
  return { drawing, switches, network };
}
