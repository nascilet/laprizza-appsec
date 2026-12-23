// VIS13: the sounds of the kitchen, placed where they come from (louder as
// the camera gets closer) and driven by what the animation moves: the belt,
// the arms and their grippers, the sauce, the cheese and the oregano, the
// dough, the pizzas baking, the oven belts and peel. The dishwasher runs all
// the time, and the wood fire of each oven as loud as its fire light is set.
// Recordings: public/audio/kitchen (Freesound, see its CREDITS.md).

import { AudioListener, AudioLoader, PositionalAudio, Vector3, type Camera, type Object3D } from 'three';

import type { AssemblyLineRig } from '../assembly-line/assembly-line-rig';
import type { LineActivity } from '../playback/kitchen-animator';

const CLIPS = {
  belt: 'belt', ovenBelt: 'oven-belt', armMove: 'arm-move', grip: 'grip', toppingDrop: 'topping-drop', bake: 'bake', fire: 'fire', servo: 'servo', sauce: 'sauce', cheese: 'cheese', shake: 'shake',
  dishwasher: 'dishwasher', doughDrop: 'dough-drop', peelScrape: 'peel-scrape',
} as const;
type Clip = keyof typeof CLIPS;
type Buffers = Record<Clip, AudioBuffer>;

const AUDIO_DIR = '/audio/kitchen/';
// Volume of each sound (0..1). The loops are recorded at the same loudness.
const VOLUME: Record<Clip, number> = {
  belt: 0.25, ovenBelt: 0.35, armMove: 0.4, grip: 0.6, toppingDrop: 0.03, bake: 0.25, fire: 0.2, servo: 0.35, sauce: 0.3, cheese: 0.6, shake: 0.25, dishwasher: 0.3, doughDrop: 0.8, peelScrape: 0.6,
};
// Time constant of volume changes (s): fades in and out instead of clicking.
const FADE_S = 0.05;
// An arm still for less than this (s), as it opens or closes its gripper,
// carries on with its sound instead of starting it over.
const RESTART_S = 0.3;
// Full volume within this distance (m), halved at about twice it.
const NEAR_M = 1.5;

interface ArmSounds {
  root: Object3D;
  // While the arm moves, from the start of the recording at each movement.
  move: PositionalAudio;
  moving: boolean;
  stoppedAt: number;
  // Each time its gripper closes on its pieces, and each piece landing.
  grip: PositionalAudio;
  drop: PositionalAudio;
  // What the arm lays, created the first time it lays it and started over each
  // time (the strokes of the grater in step with its wrist).
  laying?: string;
  sauce?: PositionalAudio;
  cheese?: PositionalAudio;
  shake?: PositionalAudio;
}
const POURS = ['sauce', 'cheese', 'shake'] as const;

export class KitchenSounds {
  private readonly belt: PositionalAudio;
  private readonly ovenBelts: Array<{ ovenIndex: number; audio: PositionalAudio }>;
  private readonly ovens: Array<{ ovenIndex: number; bake: PositionalAudio; fire: PositionalAudio }>;
  private readonly arms: ArmSounds[];
  private readonly loader: { servo: PositionalAudio; scrape: PositionalAudio } | null;
  private readonly doughDrop: PositionalAudio;
  private readonly dishwashers: PositionalAudio[];
  private readonly sounds: PositionalAudio[] = [];
  // Last volume asked of each sound, to schedule a fade only when it changes.
  private readonly targets = new Map<PositionalAudio, number>();
  private loaderWasWorking = false;
  private enabled = true;

  // Loads the recordings; throws when the browser has no audio. A recording
  // that cannot be loaded leaves only its own sound out.
  // fireSize: how big each oven's fire is (0 out, 1 its normal size), as set
  // by its light in the lighting controls; its crackle follows it.
  static async load(
    camera: Camera, rig: AssemblyLineRig, dishwashers: Object3D[], fireSize: (ovenIndex: number) => number = () => 1,
  ): Promise<KitchenSounds> {
    const listener = new AudioListener();
    const loader = new AudioLoader();
    const loaded = await Promise.all(Object.entries(CLIPS).map(async ([clip, file]) => {
      try {
        return [clip, await loader.loadAsync(`${AUDIO_DIR}${file}.ogg`)] as const;
      } catch (error) {
        console.warn(`Kitchen sound ${file} unavailable:`, error);
        return [clip, listener.context.createBuffer(1, 1, listener.context.sampleRate)] as const;
      }
    }));
    return new KitchenSounds(camera, listener, rig, dishwashers, Object.fromEntries(loaded) as Buffers, fireSize);
  }

  private constructor(
    camera: Camera,
    private readonly listener: AudioListener,
    rig: AssemblyLineRig,
    dishwasherObjects: Object3D[],
    private readonly buffers: Buffers,
    private readonly fireSize: (ovenIndex: number) => number,
  ) {
    camera.add(listener);
    this.belt = this.loop('belt', rig.line, { at: rig.trackPoint(0.5) });
    // On each oven's belt, halfway out of the oven.
    this.ovenBelts = rig.ovens.flatMap(oven => oven.belt
      ? [{ ovenIndex: oven.index, audio: this.loop('ovenBelt', rig.line, { at: oven.belt.start.clone().lerp(oven.exitTop, 0.5) }) }]
      : []);
    // At each oven's mouth: its wood fire, and a pizza toasting.
    this.ovens = rig.ovens.map(oven => ({
      ovenIndex: oven.index,
      bake: this.loop('bake', rig.line, { at: oven.entry }),
      fire: this.loop('fire', rig.line, { at: oven.entry }),
    }));
    this.arms = rig.arms.map(arm => ({
      root: arm.root, move: this.loop('armMove', arm.root), moving: false, stoppedAt: -Infinity,
      grip: this.place('grip', arm.root), drop: this.place('toppingDrop', arm.root),
    }));
    this.loader = rig.loader
      ? { servo: this.loop('servo', rig.loader.group, { rate: 0.75 }), scrape: this.place('peelScrape', rig.loader.group) }
      : null;
    this.doughDrop = this.place('doughDrop', rig.line, rig.trackStart);
    this.dishwashers = dishwasherObjects.map(object => this.loop('dishwasher', object));
  }

  // For the sound controls (VIS14): silences or restores every sound.
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  update(activity: LineActivity): void {
    this.fade(this.belt, activity.beltRunning ? VOLUME.belt : 0);
    for (const { ovenIndex, audio } of this.ovenBelts) {
      this.fade(audio, activity.ovenBelts.includes(ovenIndex) ? VOLUME.ovenBelt : 0);
    }
    for (const { ovenIndex, bake, fire } of this.ovens) {
      this.fade(bake, activity.ovensBaking.includes(ovenIndex) ? VOLUME.bake : 0);
      this.fade(fire, VOLUME.fire * this.fireSize(ovenIndex));
    }
    this.arms.forEach((arm, index) => {
      const kind = activity.workingArms.find(working => working.arm === index)?.kind;
      const moving = activity.armsMoving.includes(index);
      const now = arm.move.context.currentTime;
      if (moving && !arm.moving && now - arm.stoppedAt > RESTART_S) {
        this.restart(arm.move);
      }
      if (!moving && arm.moving) {
        arm.stoppedAt = now;
      }
      arm.moving = moving;
      this.fade(arm.move, moving ? VOLUME.armMove : 0);
      if (activity.armsGripped.includes(index)) {
        this.play(arm.grip, VOLUME.grip);
      }
      if (activity.toppingsLanded.includes(index)) {
        this.play(arm.drop, VOLUME.toppingDrop);
      }
      if ((kind === 'sauce' || kind === 'cheese' || kind === 'shake') && kind !== arm.laying) {
        if (arm[kind]) {
          this.restart(arm[kind]);
        }
        arm[kind] ??= this.loop(kind, arm.root);
      }
      arm.laying = kind;
      for (const pour of POURS) {
        if (arm[pour]) {
          this.fade(arm[pour], kind === pour ? VOLUME[pour] : 0);
        }
      }
    });
    if (this.loader) {
      this.fade(this.loader.servo, activity.loaderWorking ? VOLUME.servo : 0);
      // The peel scrapes under the pizza as it takes it.
      if (activity.loaderWorking && !this.loaderWasWorking) {
        this.play(this.loader.scrape, VOLUME.peelScrape);
      }
      this.loaderWasWorking = activity.loaderWorking;
    }
    if (activity.crustLanded) {
      this.play(this.doughDrop, VOLUME.doughDrop);
    }
    this.dishwashers.forEach(audio => this.fade(audio, VOLUME.dishwasher));
  }

  // Stops every sound and unplugs it from the audio output. The audio
  // context is shared by three.js and stays open for the next viewer.
  dispose(): void {
    for (const audio of this.sounds) {
      if (audio.isPlaying) {
        audio.stop();
      }
      audio.gain.disconnect();
      audio.removeFromParent();
    }
    this.listener.gain.disconnect();
    this.listener.removeFromParent();
  }

  // A looping sound, silent until a fade raises it.
  private loop(clip: Clip, parent: Object3D, { at, rate = 1 }: { at?: Vector3; rate?: number } = {}): PositionalAudio {
    const audio = this.place(clip, parent, at);
    audio.setLoop(true);
    audio.setPlaybackRate(rate);
    audio.gain.gain.value = 0;
    this.targets.set(audio, 0);
    audio.play();
    return audio;
  }

  private place(clip: Clip, parent: Object3D, at = new Vector3()): PositionalAudio {
    const audio = new PositionalAudio(this.listener);
    audio.setBuffer(this.buffers[clip]);
    audio.setRefDistance(NEAR_M);
    audio.position.copy(at);
    parent.add(audio);
    this.sounds.push(audio);
    return audio;
  }

  private play(audio: PositionalAudio, volume: number): void {
    if (!this.enabled) {
      return;
    }
    if (audio.isPlaying) {
      audio.stop();
    }
    audio.setVolume(volume);
    audio.play();
  }

  // A loop back to the start of its recording.
  private restart(audio: PositionalAudio): void {
    audio.stop();
    audio.play();
  }

  private fade(audio: PositionalAudio, volume: number): void {
    const target = this.enabled ? volume : 0;
    if (this.targets.get(audio) !== target) {
      this.targets.set(audio, target);
      audio.gain.gain.setTargetAtTime(target, audio.context.currentTime, FADE_S);
    }
  }
}
