import { PlaybackClock } from './playback-clock';

describe('PlaybackClock', () => {
  it('stays at the start until it plays', () => {
    const clock = new PlaybackClock(0, 240);

    expect(clock.playing).toBe(false);
    expect(clock.offsetAt(5000)).toBe(0);
  });

  it('advances the plan offset by the real elapsed time times the speed', () => {
    const clock = new PlaybackClock(0, 240);

    clock.play(1000);
    expect(clock.offsetAt(3000)).toBe(2);

    clock.setSpeed(10, 3000);
    expect(clock.offsetAt(4000)).toBe(12);
  });

  it('keeps the offset when paused and resumes from it', () => {
    const clock = new PlaybackClock(0, 240);

    clock.play(0);
    clock.pause(4000);
    expect(clock.offsetAt(60000)).toBe(4);

    clock.play(60000);
    expect(clock.offsetAt(61000)).toBe(5);
  });

  it('seeks within the plan and stops at its end', () => {
    const clock = new PlaybackClock(-120, 240);

    clock.seek(-500, 0);
    expect(clock.offsetAt(0)).toBe(-120);

    clock.seek(230, 0);
    clock.setSpeed(60, 0);
    clock.play(0);
    expect(clock.offsetAt(10000)).toBe(240);
    expect(clock.finished(10000)).toBe(true);
  });

  it('starts again from the beginning when played after the end', () => {
    const clock = new PlaybackClock(0, 10);

    clock.seek(10, 0);
    clock.play(0);

    expect(clock.offsetAt(0)).toBe(0);
  });

  it('refuses a speed that is not positive', () => {
    const clock = new PlaybackClock(0, 10);

    expect(() => clock.setSpeed(0, 0)).toThrow();
    expect(() => clock.setSpeed(-2, 0)).toThrow();
    expect(clock.speed).toBe(1);
  });
});
