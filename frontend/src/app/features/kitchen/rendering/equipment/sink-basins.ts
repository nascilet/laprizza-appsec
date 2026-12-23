// The basins of the sink counter: where the counter top has its holes (counter.builder.ts) and
// where the sink decor draws them, deep enough to see their floor and drain (kitchen-decor.ts).

import type { KitchenEquipment } from '../../models/kitchen-config.model';

export interface SinkBasin {
  x: number;
  y: number;
  width: number;
  depth: number;
}

export const BASIN_DEPTH = 0.22;
const END_MARGIN = 0.3;
const BASIN_GAP = 0.12;

export function isSinkCounter(equipment: Pick<KitchenEquipment, 'id' | 'type'>): boolean {
  return equipment.type === 'counter' && /sink/i.test(equipment.id);
}

export function sinkBasins(width: number, depth: number): SinkBasin[] {
  const basinWidth = Math.min(0.62, width * 0.2);
  const basinDepth = depth * 0.62;
  const first = -width / 2 + END_MARGIN + basinWidth / 2;
  return [0, 1].map(index => ({
    x: first + index * (basinWidth + BASIN_GAP),
    y: -0.03,
    width: basinWidth,
    depth: basinDepth,
  }));
}
