// Paths of straight segments, for the pizzas sliding in and out of the ovens.

import type { Vector3 } from 'three';

export function pathLength(points: Vector3[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    length += points[index].distanceTo(points[index - 1]);
  }
  return length;
}

// The point at a distance along the path.
export function pointAlong(points: Vector3[], distance: number, target: Vector3): Vector3 {
  let left = Math.max(0, distance);
  for (let index = 1; index < points.length; index++) {
    const segment = points[index].distanceTo(points[index - 1]);
    if (left <= segment && segment > 0) {
      return target.copy(points[index - 1]).lerp(points[index], left / segment);
    }
    left -= segment;
  }
  return target.copy(points[points.length - 1]);
}
