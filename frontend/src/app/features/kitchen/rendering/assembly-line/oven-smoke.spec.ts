import { BoxGeometry, BufferAttribute, Group, Mesh, Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { OVEN_PARTS } from './glb-parts';
import { OvenSmoke } from './oven-smoke';

// An oven: the fire against its wall, the chimney on top of the dome.
function oven() {
  const root = new Group();
  const chimney = new Mesh(new BoxGeometry(0.4, 0.4, 0.6));
  chimney.name = OVEN_PARTS.chimney;
  chimney.position.set(0, 0, 2.2);
  const anchor = new Object3D();
  anchor.position.set(0.6, 0, 1.1);
  root.add(chimney, anchor);
  return { root, anchor };
}

function puffs(smoke: OvenSmoke) {
  const position = smoke.points.geometry.getAttribute('position') as BufferAttribute;
  const colour = smoke.points.geometry.getAttribute('color') as BufferAttribute;
  return Array.from({ length: position.count }, (_, i) => ({
    at: smoke.points.localToWorld(new Vector3().fromBufferAttribute(position, i)),
    alpha: colour.getW(i),
  }));
}

describe('VIS08 oven smoke', () => {
  it('rises from the fire under the dome to the chimney', () => {
    const { root, anchor } = oven();
    const smoke = new OvenSmoke(anchor, new Vector3(0, 0, 1.5), null);
    root.updateMatrixWorld(true);
    smoke.update(1.3, 1);
    const all = puffs(smoke);

    const lowest = all.reduce((a, b) => (a.at.z < b.at.z ? a : b));
    const highest = all.reduce((a, b) => (a.at.z > b.at.z ? a : b));
    // Low by the fire at the wall, high by the chimney (its foot at z 1.9).
    expect(lowest.at.z).toBeLessThan(1.3);
    expect(lowest.at.x).toBeGreaterThan(0.35);
    expect(highest.at.z).toBeGreaterThan(1.75);
    expect(Math.abs(highest.at.x)).toBeLessThan(0.25);
  });

  it('rises from all along the logs, not from one point', () => {
    const { root, anchor } = oven();
    const smoke = new OvenSmoke(anchor, new Vector3(0, 0, 1.5), null);
    root.updateMatrixWorld(true);
    smoke.update(2.1, 1);
    // The logs run along y at the fire (x 0.6); low puffs are the fresh ones.
    const low = puffs(smoke).filter(puff => puff.at.z < 1.25 && puff.at.x > 0.4).map(puff => puff.at.y);

    expect(Math.max(...low) - Math.min(...low)).toBeGreaterThan(0.2);
  });

  it('is a haze, moving with the time', () => {
    const { anchor } = oven();
    const smoke = new OvenSmoke(anchor, new Vector3(0, 0, 1.5), null);
    smoke.update(0.5, 1);
    const before = puffs(smoke).map(puff => puff.at.z);
    smoke.update(1.5, 1);

    expect(puffs(smoke).every(puff => puff.alpha >= 0 && puff.alpha <= 0.301)).toBe(true);
    expect(puffs(smoke).map(puff => puff.at.z)).not.toEqual(before);
  });

  it('fills the dome with haze, all of it inside the dome', () => {
    const { root, anchor } = oven();
    const smoke = new OvenSmoke(anchor, new Vector3(0, 0, 1.5), null);
    root.updateMatrixWorld(true);
    // The hearth at z 1.03, the inside of the dome 0.69 m in radius.
    for (const time of [0.4, 2.7, 9.1]) {
      smoke.update(time, 1);
      const all = puffs(smoke);
      expect(all.filter(puff => puff.alpha > 0.05).length).toBeGreaterThan(60);
      // Below the foot of the chimney (z 1.78), up which the smoke leaves.
      for (const { at } of all.filter(puff => puff.at.z < 1.78)) {
        const r = Math.hypot(at.x, at.y) / 0.69;
        const h = (at.z - 1.03) / (0.69 * 1.08);
        expect(r * r + h * h).toBeLessThan(1.15);
      }
    }
  });

  it('follows the fire: thicker with a bigger fire, none with the fire out', () => {
    const { anchor } = oven();
    const smoke = new OvenSmoke(anchor, new Vector3(0, 0, 1.5), null);
    const total = () => puffs(smoke).reduce((sum, puff) => sum + puff.alpha, 0);
    smoke.update(1, 1);
    const normal = total();
    smoke.update(1, 1.5);

    expect(total()).toBeGreaterThan(normal);
    smoke.update(1, 0);
    expect(smoke.points.visible).toBe(false);
  });

  it('is removed on dispose', () => {
    const { anchor } = oven();
    const smoke = new OvenSmoke(anchor, new Vector3(0, 0, 1.5), null);
    smoke.dispose();
    expect(smoke.points.parent).toBeNull();
  });
});
