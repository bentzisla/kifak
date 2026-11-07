/** Pure helpers of the tile builder's drag to reorder (TileBuilder.tsx). */

type Rect = { x: number; y: number; width: number; height: number };

/** `list` with the item at `from` moved to `to` (the others shift); the same array when nothing moves. */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list as T[];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/**
 * The slot a tile dropped at (x, y) lands in: the placed tile whose box holds the point, else the one whose centre is
 * nearest on the same line (a line is a box that spans y). Undefined when no tile has been measured yet.
 */
export function dropTarget(rects: readonly (Rect | undefined)[], x: number, y: number): number | undefined {
  let best: number | undefined;
  let bestD = Infinity;
  rects.forEach((r, i) => {
    if (!r) return;
    const inX = x >= r.x && x <= r.x + r.width;
    const inY = y >= r.y && y <= r.y + r.height;
    if (inX && inY) {
      best = i;
      bestD = -1;
      return;
    }
    if (bestD < 0) return;
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    // A tile on another line counts as much farther away, so a drop beside a line picks that line.
    const d = Math.abs(x - cx) + (inY ? 0 : Math.abs(y - cy) * 4);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}
