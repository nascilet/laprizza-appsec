// VIS08: how the conveyor reaches the ovens.

export interface Point2 {
  x: number;
  y: number;
}

export interface OvenFeed {
  // Where the belt ends: the mouth of the oven in line, else where it did.
  beltEnd: number;
  // Index (in the entries given) of the oven the belt runs into, if any.
  inLine: number | null;
  // Where the loading arm stands, when an oven is beside the belt.
  loader: Point2 | null;
}

// Entries further across than this are not in line with the belt.
export const IN_LINE = 0.15;
// The loader stands this far behind the mouths, between the oven in line
// (or the belt) and the nearest oven beside it.
export const LOADER_BACK = 0.35;

export function ovenFeed(beltStart: number, beltEnd: number, entries: Point2[]): OvenFeed {
  const ahead = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.x > beltStart);
  const aligned = ahead
    .filter(({ entry }) => Math.abs(entry.y) < IN_LINE)
    .sort((a, b) => a.entry.x - b.entry.x)[0];
  const end = aligned ? aligned.entry.x : beltEnd;
  const nearest = ahead
    .filter(item => item !== aligned)
    .sort((a, b) => Math.abs(a.entry.y) - Math.abs(b.entry.y))[0];
  const from = aligned?.entry ?? { x: end, y: 0 };
  return {
    beltEnd: end,
    inLine: aligned?.index ?? null,
    loader: nearest
      ? { x: (from.x + nearest.entry.x) / 2 + LOADER_BACK, y: (from.y + nearest.entry.y) / 2 }
      : null,
  };
}
