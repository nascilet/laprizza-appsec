import { ovenFeed } from './oven-feed';

describe('VIS08 oven feed', () => {
  it('runs the belt straight into the mouth of the oven in line with it', () => {
    expect(ovenFeed(-2, 2, [{ x: 2.6, y: 0 }])).toEqual({ beltEnd: 2.6, inLine: 0, loader: null });
  });

  it('puts the loading arm between the oven in line and the one beside it, behind their mouths', () => {
    const feed = ovenFeed(-2, 2, [{ x: 2.6, y: 0 }, { x: 2.6, y: -2.3 }]);

    expect(feed.beltEnd).toBeCloseTo(2.6);
    expect(feed.inLine).toBe(0);
    expect(feed.loader!.x).toBeCloseTo(2.95);
    expect(feed.loader!.y).toBeCloseTo(-1.15);
  });

  it('feeds every oven with the arm when none is in line with the belt', () => {
    const feed = ovenFeed(-2, 2, [{ x: 2.6, y: 1 }]);
    expect(feed).toEqual({ beltEnd: 2, inLine: null, loader: { x: expect.closeTo(2.65), y: expect.closeTo(0.5) } });
  });

  it('keeps the belt as it is without ovens ahead of it', () => {
    expect(ovenFeed(-2, 2, [])).toEqual({ beltEnd: 2, inLine: null, loader: null });
    expect(ovenFeed(-2, 2, [{ x: -3, y: 0 }])).toEqual({ beltEnd: 2, inLine: null, loader: null });
  });
});
