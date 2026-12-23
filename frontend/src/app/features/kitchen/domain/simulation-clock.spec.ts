import { SimulationClock } from './simulation-clock';

describe('VIS08 SimulationClock', () => {
  let wall: number;
  const clock = (start = 0) => new SimulationClock(start, () => wall);

  beforeEach(() => {
    wall = 1_000;
  });

  it('stands still until it is played, then follows the wall clock at normal speed', () => {
    const subject = clock(10);
    wall += 5_000;
    expect(subject.now()).toBe(10);

    subject.play();
    wall += 2_000;
    expect(subject.now()).toBe(12);
  });

  it('keeps the current instant when the speed changes, and runs faster afterwards', () => {
    const subject = clock();
    subject.play();
    wall += 4_000;
    expect(subject.now()).toBe(4);

    subject.setSpeed(10);
    expect(subject.now()).toBe(4);
    expect(subject.speed).toBe(10);

    wall += 1_000;
    expect(subject.now()).toBe(14);

    subject.setSpeed(1);
    wall += 1_000;
    expect(subject.now()).toBe(15);
  });

  it('pauses at the current instant and resumes from it', () => {
    const subject = clock();
    subject.setSpeed(5);
    subject.play();
    wall += 1_000;
    subject.pause();
    wall += 60_000;
    expect(subject.now()).toBe(5);
    expect(subject.isRunning).toBe(false);

    subject.play();
    wall += 1_000;
    expect(subject.now()).toBe(10);
  });

  it('seeks to an instant without changing speed or state', () => {
    const subject = clock();
    subject.setSpeed(2);
    subject.play();
    subject.seek(100);
    wall += 1_000;
    expect(subject.now()).toBe(102);
  });

  it('refuses a speed outside the supported range', () => {
    const subject = clock();
    expect(() => subject.setSpeed(0)).toThrow(RangeError);
    expect(() => subject.setSpeed(Number.NaN)).toThrow(RangeError);
    expect(() => subject.setSpeed(1000)).toThrow(RangeError);
    expect(subject.speed).toBe(1);
  });

  it('stops by itself at its end, and goes on from there when the end moves later', () => {
    const subject = clock();
    subject.stopAt(5);
    subject.play();
    wall += 8_000;
    expect(subject.now()).toBe(5);
    expect(subject.isRunning).toBe(false);

    subject.stopAt(20);
    wall += 3_000;
    expect(subject.now()).toBe(8);
    expect(subject.isRunning).toBe(true);
  });
});
