import { AudioContext, AudioLoader, Group, type Object3D, PerspectiveCamera, PositionalAudio, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AssemblyLineRig } from '../assembly-line/assembly-line-rig';
import type { LineActivity } from '../playback/kitchen-animator';
import { KitchenSounds } from './kitchen-sounds';

// Just the Web Audio nodes three.js uses (jsdom has no audio).
function fakeAudioContext() {
  const param = () => ({ value: 1, setTargetAtTime: vi.fn() });
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  return {
    currentTime: 0,
    sampleRate: 44100,
    destination: {},
    createBuffer: () => ({ clip: 'silence' }),
    createGain: () => ({ ...node(), gain: param() }),
    createPanner: () => node(),
    createBufferSource: () => ({ ...node(), start: vi.fn(), stop: vi.fn(), playbackRate: param() }),
  };
}

const IDLE: LineActivity = {
  beltRunning: false, workingArms: [], armsMoving: [], armsGripped: [], toppingsLanded: [], loaderWorking: false, ovenBelts: [], ovensBaking: [], crustLanded: false,
};
const BUSY: LineActivity = {
  beltRunning: true,
  workingArms: [{ arm: 0, kind: 'sauce' }, { arm: 1, kind: 'cheese' }, { arm: 2, kind: 'topping' }],
  armsMoving: [0, 2],
  armsGripped: [2],
  toppingsLanded: [2],
  loaderWorking: true,
  ovenBelts: [1],
  ovensBaking: [0],
  crustLanded: true,
};

describe('KitchenSounds', () => {
  let camera: PerspectiveCamera;
  let rig: AssemblyLineRig;
  let dishwasher: Group;
  let sounds: KitchenSounds;

  const audioOn = (object: Object3D) => object.children.filter(child => child instanceof PositionalAudio);
  const clipOf = (audio: PositionalAudio) => (audio.buffer as unknown as { clip: string }).clip;
  const soundOn = (object: Object3D, clip: string) => audioOn(object).find(audio => clipOf(audio) === clip);
  const fades = (audio: PositionalAudio | undefined) => vi.mocked(audio!.gain.gain.setTargetAtTime).mock.calls;
  const lastVolume = (audio: PositionalAudio | undefined) => fades(audio).at(-1)?.[0];
  const arm = (index: number) => rig.arms[index].root;
  const belt = () => soundOn(rig.line, 'belt');
  const doughDrop = () => soundOn(rig.line, 'dough-drop')!;
  const scrape = () => soundOn(rig.loader!.group, 'peel-scrape')!;

  beforeEach(async () => {
    AudioContext.setContext(fakeAudioContext() as unknown as globalThis.AudioContext);
    // Each "buffer" names the recording it was loaded from.
    vi.spyOn(AudioLoader.prototype, 'loadAsync').mockImplementation(async url =>
      ({ clip: /([\w-]+)\.ogg$/.exec(url)![1] }) as unknown as AudioBuffer);
    camera = new PerspectiveCamera();
    dishwasher = new Group();
    rig = {
      line: new Group(),
      trackStart: new Vector3(-1, 0, 0),
      trackPoint: (s: number, target = new Vector3()) => target.set(s, 0, 0),
      arms: [{ root: new Group() }, { root: new Group() }, { root: new Group() }],
      loader: { group: new Group() },
      ovens: [
        { index: 0, belt: null, entry: new Vector3(3, 0, 0) },
        { index: 1, belt: { start: new Vector3(4, 0, 0) }, exitTop: new Vector3(6, 0, 0), entry: new Vector3(4, 0, 0) },
      ],
    } as unknown as AssemblyLineRig;
    sounds = await KitchenSounds.load(camera, rig, [dishwasher]);
  });

  afterEach(() => vi.restoreAllMocks());

  it('places each sound where it comes from', () => {
    expect(belt()!.position.x).toBe(0.5);
    expect(doughDrop().position.x).toBe(-1);
    rig.arms.forEach(({ root }) => expect(soundOn(root, 'arm-move')).toBeDefined());
    expect(soundOn(rig.loader!.group, 'servo')).toBeDefined();
    expect(scrape()).toBeDefined();
    expect(soundOn(dishwasher, 'dishwasher')).toBeDefined();
    // Only the oven with a belt, halfway along it.
    expect(audioOn(rig.line).filter(audio => clipOf(audio) === 'oven-belt').map(audio => audio.position.x)).toEqual([5]);
    // Each oven toasting at its mouth.
    expect(audioOn(rig.line).filter(audio => clipOf(audio) === 'bake').map(audio => audio.position.x)).toEqual([3, 4]);
    expect(audioOn(rig.line).filter(audio => clipOf(audio) === 'fire').map(audio => audio.position.x)).toEqual([3, 4]);
  });

  it('keeps the line silent while nothing moves, with the fire of the ovens and the dishwasher running', () => {
    sounds.update(IDLE);

    expect(audioOn(rig.line).filter(audio => clipOf(audio) === 'fire').every(audio => lastVolume(audio)! > 0)).toBe(true);
    expect(audioOn(rig.line).filter(audio => clipOf(audio) === 'bake').every(audio => fades(audio).length === 0)).toBe(true);
    expect(fades(belt())).toHaveLength(0);
    expect(fades(soundOn(arm(0), 'arm-move')!)).toHaveLength(0);
    expect(lastVolume(soundOn(dishwasher, 'dishwasher'))).toBeGreaterThan(0);
    expect(doughDrop().isPlaying).toBe(false);
  });

  it('crackles as loud as each oven fire is big, silent with its light off', async () => {
    const size = [0, 1.5];
    sounds.dispose();
    sounds = await KitchenSounds.load(camera, rig, [dishwasher], ovenIndex => size[ovenIndex]);
    sounds.update(IDLE);
    const fires = audioOn(rig.line).filter(audio => clipOf(audio) === 'fire').slice(-2);

    expect(lastVolume(fires[0]) ?? 0).toBe(0);
    expect(lastVolume(fires[1])).toBeCloseTo(0.3);
  });

  it('sounds an arm while it moves, as it grips its pieces and as each lands, and pours the sauce and the cheese where they are laid', () => {
    sounds.update(BUSY);

    expect(lastVolume(belt())).toBeGreaterThan(0);
    expect(lastVolume(soundOn(rig.line, 'oven-belt'))).toBeGreaterThan(0);
    const bakes = audioOn(rig.line).filter(audio => clipOf(audio) === 'bake');
    expect(bakes.map(audio => (lastVolume(audio) ?? 0) > 0)).toEqual([true, false]);
    expect([0, 1, 2].map(index => fades(soundOn(arm(index), 'arm-move')!).length > 0)).toEqual([true, false, true]);
    expect(lastVolume(soundOn(arm(0), 'arm-move'))).toBeGreaterThan(0);
    expect([0, 1, 2].map(index => soundOn(arm(index), 'grip')!.isPlaying)).toEqual([false, false, true]);
    expect([0, 1, 2].map(index => soundOn(arm(index), 'topping-drop')!.isPlaying)).toEqual([false, false, true]);
    expect(lastVolume(soundOn(arm(0), 'sauce'))).toBeGreaterThan(0);
    expect(lastVolume(soundOn(arm(1), 'cheese'))).toBeGreaterThan(0);
    expect(soundOn(arm(2), 'sauce')).toBeUndefined();

    sounds.update(IDLE);
    expect(lastVolume(soundOn(arm(0), 'sauce'))).toBe(0);
  });

  it('starts the arm recording over at each movement, not after a short stop, and shakes the oregano where it is laid', () => {
    const move = soundOn(arm(0), 'arm-move')!;
    const restart = vi.spyOn(move, 'play');
    const at = (seconds: number) => Object.assign(move.context, { currentTime: seconds });

    sounds.update(BUSY);
    sounds.update(BUSY);
    expect(restart).toHaveBeenCalledTimes(1);
    // Still for a moment (opening the gripper): it carries on.
    at(1);
    sounds.update(IDLE);
    at(1.1);
    sounds.update(BUSY);
    expect(restart).toHaveBeenCalledTimes(1);
    // Still for longer: a new movement, from the start.
    sounds.update(IDLE);
    at(2);
    sounds.update(BUSY);
    expect(restart).toHaveBeenCalledTimes(2);

    sounds.update({ ...IDLE, workingArms: [{ arm: 1, kind: 'shake' }] });
    expect(lastVolume(soundOn(arm(1), 'shake'))).toBeGreaterThan(0);

    // The cheese starts over each time it is grated, in step with the wrist.
    const grate = vi.spyOn(soundOn(arm(1), 'cheese')!, 'play');
    sounds.update(BUSY);
    expect(grate).toHaveBeenCalledTimes(1);
  });

  it('drops the dough, and scrapes the peel once each time the loader takes a pizza', () => {
    const start = vi.spyOn(scrape(), 'play');

    sounds.update(BUSY);
    sounds.update({ ...BUSY, crustLanded: false });

    expect(doughDrop().isPlaying).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);

    sounds.update(IDLE);
    sounds.update(BUSY);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('schedules a fade only when the volume changes', () => {
    sounds.update(BUSY);
    sounds.update(BUSY);

    expect(fades(belt())).toHaveLength(1);
  });

  it('stays silent when disabled, fading out what was playing', () => {
    sounds.update({ ...BUSY, crustLanded: false });
    sounds.setEnabled(false);
    sounds.update(BUSY);

    expect(lastVolume(belt())).toBe(0);
    expect(lastVolume(soundOn(dishwasher, 'dishwasher'))).toBe(0);
    expect(doughDrop().isPlaying).toBe(false);
  });

  it('stops and unplugs every sound when disposed', () => {
    const playing = belt()!;
    const listener = camera.children[0];

    sounds.dispose();

    expect(playing.isPlaying).toBe(false);
    expect(playing.gain.disconnect).toHaveBeenCalled();
    expect(audioOn(rig.line)).toHaveLength(0);
    expect(audioOn(dishwasher)).toHaveLength(0);
    expect(camera.children).not.toContain(listener);
  });

  it('leaves out only the sound whose recording cannot be loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const load = vi.mocked(AudioLoader.prototype.loadAsync);
    const loadClip = load.getMockImplementation()!;
    load.mockImplementation(async url => url.endsWith('/belt.ogg') ? Promise.reject(new Error('not found')) : loadClip(url));
    rig = { ...rig, line: new Group() } as AssemblyLineRig;

    await KitchenSounds.load(new PerspectiveCamera(), rig, []);

    expect(warn).toHaveBeenCalledWith('Kitchen sound belt unavailable:', expect.any(Error));
    expect(soundOn(rig.line, 'silence')).toBeDefined();
    expect(soundOn(rig.line, 'dough-drop')).toBeDefined();
  });
});
