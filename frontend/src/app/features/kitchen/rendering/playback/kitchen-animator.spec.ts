import { Box3, Group, InstancedMesh, Matrix4, Mesh, type Object3D, Quaternion, Vector3 } from 'three';

import { createAssemblyLine } from '../assembly-line/assembly-line';
import { AssemblyLineRig } from '../assembly-line/assembly-line-rig';
import { armsAtWork, KitchenAnimator } from './kitchen-animator';
import { validatePlan } from '../../domain/plan-contract.validator';
import { playbackAt } from '../../domain/plan-playback';
import { DROP_S } from '../../domain/assembly-track';
import type { KitchenSchedule } from '../../domain/kitchen-schedule';
import { contractPlan, planPizzas, seedResources } from '../../testing/plan-fixtures';
import { initialLocalQueue, standaloneSchedule } from '../../application/standalone-simulation';
import { mockAssemblyModels, twoOvenKitchen } from '../../testing/fake-assembly-line';

function schedule(): KitchenSchedule {
  const result = validatePlan({
    plan: contractPlan(), pizzas: planPizzas(), resources: seedResources(), nowMs: 0,
    scene: { ovenSlots: [5, 5], equipmentIds: ['preparation-counter-01', 'preparation-counter-02'] },
  });
  if (!result.ok) throw new Error('invalid fixture');
  return result.schedule;
}


// Plays many frames of a whole plan: well under a second normally, longer with coverage instrumentation
const LONG_SIMULATION_MS = 30_000;
describe('VIS08 kitchen animator', () => {
  let line: Group;
  let rig: AssemblyLineRig;
  let animator: KitchenAnimator;
  let removed: Group[];
  const plan = schedule();
  const pizza = (id: string) => animator.pizzas.find(group => group.userData['workItemId'] === id);

  beforeEach(async () => {
    mockAssemblyModels();
    const built = await createAssemblyLine(twoOvenKitchen());
    line = built.group;
    line.updateMatrixWorld(true);
    rig = AssemblyLineRig.discover(built)!;
    removed = [];
    animator = new KitchenAnimator(rig, twoOvenKitchen(), group => removed.push(group));
  });

  afterEach(() => {
    animator.dispose();
    vi.restoreAllMocks();
  });

  it('finds the moving parts of the line: track, six arms in order, two ovens with slots, dispenser', () => {
    expect(rig.trackStart.x).toBeLessThan(rig.trackEnd.x);
    expect(rig.arms).toHaveLength(6);
    expect(rig.arms.map(arm => arm.trackS)).toEqual([...rig.arms.map(arm => arm.trackS)].sort((a, b) => a - b));
    expect(rig.ovens.map(oven => oven.slots.length)).toEqual([5, 5]);
    expect(rig.dispenser.crust).not.toBeNull();
    expect(animator.ovenSlots).toEqual([5, 5]);
  });

  it('takes the slots from the hidden discs of the oven model and finds where its fire burns', () => {
    rig.ovens.forEach(oven => {
      expect(oven.fireLight).not.toBeNull();
      // A fire on each side, so the pizzas bake evenly.
      expect(oven.fires.map(fire => fire.name).sort()).toEqual(['oven-fire', 'oven-fire-2']);
      expect(oven.root.getObjectByName('oven-slot-0')?.visible).toBe(false);
    });
  });

  it('numbers the oven slots from the middle of the hearth outwards: a pizza alone bakes in the middle', () => {
    rig.ovens.forEach(oven => {
      oven.root.updateWorldMatrix(true, false);
      const centre = line.worldToLocal(oven.root.getWorldPosition(new Vector3()));
      const distances = oven.slots.map(slot => Math.hypot(slot.position.x - centre.x, slot.position.y - centre.y));
      expect(distances[0]).toBeCloseTo(0);
      expect(distances).toEqual([...distances].sort((a, b) => a - b));
    });
  });

  it('tells how full each oven is, so its fire burns higher', () => {
    expect(animator.ovenHeat(0)).toBe(0);
    // At 100 s the plan has pizzas baking in oven 2.
    animator.update(plan, playbackAt(plan, 100));
    const oven2 = plan.resources.find(resource => resource.ovenIndex === 1)!;
    const busy = playbackAt(plan, 100).resources.find(resource => resource.resourceId === oven2.id)!
      .busyWith.filter(Boolean).length;
    expect(animator.ovenHeat(1)).toBeCloseTo(busy / oven2.capacity);
    expect(animator.ovenHeat(1)).toBeGreaterThan(0);
  });

  it('shows the idle pizzas only while nothing is played', () => {
    expect(rig.showcase?.visible).toBe(true);
    animator.update(plan, playbackAt(plan, 10));
    expect(rig.showcase?.visible).toBe(false);
    animator.update(null, null);
    expect(rig.showcase?.visible).toBe(true);
  });

  it('keeps the idle pizzas hidden when a playback has nothing to play (blocked or unavailable plan)', () => {
    animator.idleShowcase = false;
    animator.update(null, null);
    expect(rig.showcase?.visible).toBe(false);
  });

  it('draws the pizzas being assembled in parallel on the belt, without overlap', () => {
    animator.update(plan, playbackAt(plan, 30));

    const first = pizza('ORD-000102-02')!;
    const second = pizza('ORD-000103-01')!;
    expect(first.visible && second.visible).toBe(true);
    expect(Math.abs(first.position.x - second.position.x)).toBeGreaterThan(0.3);
    [first, second].forEach(group => expect(group.position.z).toBeCloseTo(rig.trackStart.z, 1));
    expect(pizza('ORD-000101-01')).toBeUndefined();
  });

  it('bakes the pizzas in the oven and slot the AI assigned', () => {
    animator.update(plan, playbackAt(plan, 100));

    const inOven2Slot1 = pizza('ORD-000103-01')!;
    const slot = rig.ovens[1].slots[0].position;
    expect(inOven2Slot1.position.distanceTo(new Vector3(slot.x, slot.y, slot.z))).toBeLessThan(1e-6);

    const inOven1Slot1 = pizza('ORD-000102-02')!;
    const slot1 = rig.ovens[0].slots[0].position;
    expect(inOven1Slot1.position.distanceTo(slot1)).toBeLessThan(1e-6);
  });

  it('moves the arm over a pizza that has an ingredient for it, and returns it to rest', () => {
    const shoulder = rig.arms[0].shoulder!;
    const rest = shoulder.rotation.x;
    // While ORD-000102-02 (employee-1, 2 s → 60 s) stands under the first
    // arm (its sauce), the arm reaches down over it.
    let reached = false;
    for (let t = 2; t < 60 && !reached; t += 0.1) {
      animator.update(plan, playbackAt(plan, t));
      reached = shoulder.rotation.x > rest;
    }
    expect(reached).toBe(true);

    animator.update(null, null);
    expect(shoulder.rotation.x).toBe(rest);
  });

  // The time at which ORD-000102-02 (employee-1, 2 s → 60 s) is at track
  // position s.
  const timeAt = (s: number) => {
    const share = DROP_S / 58;
    return 2 + 58 * (share + (1 - share) * s);
  };
  it('turns a topping arm round to its bin and closes the gripper, then puts the topping on the pizza', () => {
    // The pizzas of the plan have one topping (basil): the first topping arm holds it.
    const arm = rig.arms[4];
    const base = arm.base!;
    const rest = base.rotation.y;
    const finger = arm.fingers[0];

    // Walk ORD-000102-02's assembly (2 s → 60 s): the pizza stops under the arm,
    // which first turns round to the rack and grips the basil...
    let picked: number | null = null;
    let dabbed: number | null = null;
    for (let t = 2; t < 60 && dabbed === null; t += 0.1) {
      animator.update(plan, playbackAt(plan, t));
      const turned = Math.abs(base.rotation.y - rest);
      const closed = Math.abs(finger.node.position.x) < Math.abs(finger.restX);
      if (picked === null && turned > 2.5 && closed) picked = t;
      // ...then comes back over the pizza to dab the pieces on.
      if (picked !== null && turned < 0.7) dabbed = t;
    }
    expect(picked).not.toBeNull();
    expect(dabbed).not.toBeNull();

    animator.update(null, null);
    expect(base.rotation.y).toBe(rest);
    expect(finger.node.position.x).toBe(finger.restX);
  });

  it('has the loading arm carry a pizza from the end of the belt into the oven beside it', () => {
    const shoulder = rig.loader!.group.getObjectByName('loader-shoulder')!;
    const rest = shoulder.rotation.z;
    let turned = 0;
    let lifted = false;
    for (let t = 0; t < 140; t += 0.1) {
      animator.update(plan, playbackAt(plan, t));
      const carried = pizza('ORD-000103-01');
      turned = Math.max(turned, Math.abs(shoulder.rotation.z - rest));
      lifted ||= !!carried?.visible && carried.position.z > rig.trackEnd.z + 0.05;
    }
    // It swings from the belt to the mouth, lifting the pizza on the way.
    expect(turned).toBeGreaterThan(0.5);
    expect(lifted).toBe(true);

    animator.update(plan, playbackAt(plan, 100));
    const slot = rig.ovens[1].slots[0].position;
    expect(pizza('ORD-000103-01')!.position.distanceTo(slot)).toBeLessThan(1e-6);
  });

  it('stops the pizza under an arm while it receives the ingredient', () => {
    const arm = rig.arms[0];
    const xs: number[] = [];
    for (let t = 2; t < 60; t += 0.1) {
      animator.update(plan, playbackAt(plan, t));
      xs.push(pizza('ORD-000102-02')!.position.x);
    }
    const underArm = xs.filter(x => Math.abs(x - rig.trackPoint(arm.trackS).x) < 1e-3);
    // Standing still for more than a second, not merely passing by.
    expect(underArm.length).toBeGreaterThan(10);
  });

  it('keeps the sauce arm over the pizza and lays its hose from the tank to the nozzle', () => {
    const arm = rig.arms[0];
    const rest = arm.base!.rotation.y;
    animator.update(plan, playbackAt(plan, timeAt(arm.trackS)));
    expect(Math.abs(arm.base!.rotation.y - rest)).toBeLessThan(0.7);

    const hose = line.getObjectByName('sauce-hose-1') as Mesh;
    hose.geometry.computeBoundingBox();
    const port = arm.hosePort!.getWorldPosition(new Vector3());
    const tank = line.getObjectByName('sauce-tank-1-outlet')!.getWorldPosition(new Vector3());
    const bounds = hose.geometry.boundingBox!.expandByScalar(0.02);
    expect(bounds.containsPoint(port)).toBe(true);
    expect(bounds.containsPoint(tank)).toBe(true);
  });

  it('stocks the bins with the ingredients of the plan', () => {
    animator.update(plan, playbackAt(plan, 10));
    const stocked = (name: string) => line.getObjectByName(name)?.userData['ingredient'];

    expect(stocked('station-bin-5-1-ingredient')).toBe('Manjericão fresco');
    expect(stocked('station-bin-4-1-grated-cheese')).toBe('Mozzarella');
  });

  it('keeps in the tube only the crust of the next pizza of the plan, never the model\'s own disc', () => {
    const placeholder = rig.dispenser.crust!.node;
    const waiting = () => line.getObjectByName('dispenser-crust');
    const assemblies = plan.activities.filter(activity => activity.activity === 'ASSEMBLY')
      .sort((a, b) => a.startS - b.startS);

    // Stopped: nothing in the tube.
    animator.update(null, null);
    expect(placeholder.visible).toBe(false);
    expect(waiting()?.visible ?? false).toBe(false);

    // Paused at any instant: the next pizza of the plan, in its order, waits
    // there (once the one before has dropped out of the tube).
    for (let k = 0; k + 1 < assemblies.length; k++) {
      animator.update(plan, playbackAt(plan, assemblies[k].startS + 1.5));
      expect(placeholder.visible).toBe(false);
      expect(waiting()?.visible).toBe(true);
      expect(waiting()?.userData['workItemId']).toBe(assemblies[k + 1].workItemId);
    }
  });

  it('drops the crust straight down onto the belt under the outlet, and refills the tube while pizzas remain', () => {
    const outlet = rig.dispenser.dropFrom;
    const rest = rig.dispenser.crust!;
    let lowest = Infinity;
    let refilling = false;
    let waitingSeen = false;
    for (let t = 2; t < 4; t += 0.02) {
      animator.update(plan, playbackAt(plan, t));
      const crust = pizza('ORD-000102-02');
      const waiting = line.getObjectByName('dispenser-crust');
      if (waiting?.visible) {
        waitingSeen = true;
        // The next crust is the same dough as the pizzas (on its pan), never bigger than in the tube.
        expect(waiting.getObjectByName('pizza-dough')).toBeDefined();
        expect(waiting.getObjectByName('pizza-pan')).toBeDefined();
        expect(waiting.scale.x).toBeLessThanOrEqual(1);
      }
      if (crust?.visible) {
        lowest = Math.min(lowest, crust.position.z);
        // Straight down: right under the outlet while it falls.
        if (crust.position.z > rig.trackStart.z + 0.01) {
          expect(Math.hypot(crust.position.x - outlet.x, crust.position.y - outlet.y)).toBeLessThan(0.02);
        }
        if (rest.node.position.y > rest.restY + 0.01 && waiting?.visible) {
          refilling = true;
        }
      }
    }
    expect(waitingSeen).toBe(true);
    // On the belt, never sunk in it; the belt starts under the outlet.
    expect(lowest).toBeGreaterThanOrEqual(rig.trackStart.z - 1e-6);
    expect(refilling).toBe(true);
    // All pizzas made: the tube is empty.
    animator.update(plan, playbackAt(plan, 400));
    expect(line.getObjectByName('dispenser-crust')?.visible ?? false).toBe(false);
  });

  it('shows the sauce through the tank window, its level going down as the pizzas take it', () => {
    animator.update(plan, playbackAt(plan, 0));
    const sauce = line.getObjectByName('sauce-tank-1-sauce')!;
    expect(line.getObjectByName('sauce-tank-1-window')).toBeDefined();
    const full = sauce.scale.z;
    animator.update(plan, playbackAt(plan, 200));
    expect(sauce.scale.z).toBeLessThan(full);
  });

  it('puts every pizza on a steel pan', () => {
    animator.update(plan, playbackAt(plan, 10));
    const crust = pizza('ORD-000102-02') ?? pizza('ORD-000101-01');
    expect(crust?.getObjectByName('pizza-pan')).toBeDefined();
  });

  it('carries each handful of topping in the gripper and lets it fall onto the pizza', () => {
    let held = false;
    let falling = false;
    for (let t = 2; t < 60; t += 0.05) {
      animator.update(plan, playbackAt(plan, t));
      const pieces = line.getObjectByName('arm-5-carried-pieces');
      if (pieces?.visible) {
        const tip = rig.arms[4].gripTip!.getWorldPosition(new Vector3());
        const first = new Vector3().setFromMatrixPosition(new Matrix4().fromArray(
          (pieces as InstancedMesh).instanceMatrix.array as Float32Array, 0));
        if (first.distanceTo(line.worldToLocal(tip)) < 0.05) held = true;
        else falling = true;
      }
    }
    expect(held).toBe(true);
    expect(falling).toBe(true);
  });

  it('carries the baked pizzas out down the stone ramp and stops each one just off the end of the belt', () => {
    rig.ovens.forEach(oven => expect(oven.exitTop.z).toBeGreaterThan(oven.exit.z));
    let tilted = false;
    let stopped = 0;
    let justOff = false;
    const last = new Map<Object3D, Vector3>();
    for (let t = 60; t < 200; t += 0.1) {
      animator.update(plan, playbackAt(plan, t));
      for (const group of animator.pizzas) {
        const oven = rig.ovens.find(candidate => group.visible
          && Math.abs(group.position.y - candidate.exit.y) < 0.3 && group.position.x > candidate.exit.x);
        const before = last.get(group);
        // Out of the oven and no longer moving: the whole pizza is off the belt.
        if (oven && before && before.distanceTo(group.position) < 1e-9) {
          const back = visibleBox(group).min.x;
          expect(back).toBeGreaterThanOrEqual(oven.exit.x - 1e-6);
          justOff ||= back < oven.exit.x + 0.05;
          stopped++;
        }
        last.set(group, group.position.clone());
        const on = rig.ovens.some(candidate => group.visible && group.position.z < candidate.exitTop.z - 0.005
          && group.position.z > candidate.exit.z + 0.005 && group.position.distanceTo(candidate.exit!) < 0.3);
        tilted ||= on && group.quaternion.angleTo(new Quaternion()) > 0.05;
      }
    }
    expect(tilted).toBe(true);
    expect(stopped).toBeGreaterThan(0);
    expect(justOff).toBe(true);
  });

  it('runs the belt of each oven (its own) only while it carries a pizza in to its slot or a baked one out', () => {
    rig.ovens.forEach(oven => expect(oven.belt).not.toBeNull());
    expect(rig.ovens[0].belt!.material).not.toBe(rig.ovens[1].belt!.material);
    const offsets = () => rig.ovens.map(oven => oven.belt!.material.map!.offset.x);
    let moved = 0;
    let before = offsets();
    for (let t = 0; t < 200; t += 0.1) {
      const frame = playbackAt(plan, t);
      animator.update(plan, frame);
      const after = offsets();
      if (after.some((value, index) => value !== before[index])) {
        moved++;
        // A pizza going in (early in its baking), or just out on its way to the table.
        expect(frame.pizzas.some(item => item.cooking && ((item.phase === 'cooking' && item.cookingProgress < 0.3)
          || (item.cookingProgress >= 1 && item.readyForS > 0 && item.readyForS < 4)))).toBe(true);
      }
      before = after;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('moves the surface of the main belt (relief included) as it carries the pizzas', () => {
    const material = rig.beltMaterial!;
    const relief = material.normalMap!;
    expect(relief).toBeTruthy();
    const start = relief.offset.x;
    for (let t = 0; t < 40; t += 0.1) {
      animator.update(plan, playbackAt(plan, t));
    }
    expect(relief.offset.x).not.toBe(start);
    expect(material.map!.offset.x).toBeCloseTo(relief.offset.x);
  });

  it('runs the belt of the oven at the end of the line while it carries a pizza from the mouth to its slot', () => {
    // The oven whose mouth is at the end of the belt (the other one is loaded by the peel arm).
    const inLine = rig.ovens.reduce((best, oven) =>
      oven.entry.distanceTo(rig.trackEnd) < best.entry.distanceTo(rig.trackEnd) ? oven : best);
    // The belt carries it the way it runs: from inside the oven towards the exit.
    const runs = inLine.exitTop.clone().sub(inLine.belt!.start);
    expect(inLine.slots[0].position.clone().sub(inLine.entry).dot(runs)).toBeGreaterThan(0);

    let carried = false;
    for (let t = 0; t < 200 && !carried; t += 0.1) {
      const frame = playbackAt(plan, t);
      animator.update(plan, frame);
      const entering = frame.pizzas.some(item => item.phase === 'cooking' && item.cookingProgress < 0.05
        && item.cooking?.resourceId === plan.resources.find(resource => resource.ovenIndex === inLine.index)?.id);
      carried = entering && animator.activity.ovenBelts.includes(inLine.index);
    }
    expect(carried).toBe(true);
  });

  it('removes a pizza once its workflow ends and releases it for picking', () => {
    animator.update(plan, playbackAt(plan, 100));
    expect(pizza('ORD-000103-01')).toBeDefined();

    animator.update(plan, playbackAt(plan, 120));
    expect(pizza('ORD-000103-01')).toBeUndefined();
    expect(removed.map(group => group.userData['workItemId'])).toContain('ORD-000103-01');
  });

  it('marks the assembly stations of the employees of the plan', () => {
    animator.update(plan, playbackAt(plan, 10));
    expect(line.getObjectByName('station-marker-employee-1')).toBeDefined();
    expect(line.getObjectByName('station-marker-employee-2')).toBeDefined();
  });

  it('puts the slots the oven belt crosses on its axis, so a pizza bakes in the middle of the belt', () => {
    rig.ovens.forEach(oven => {
      const start = oven.belt!.start;
      const along = oven.exitTop.clone().sub(start).setZ(0).normalize();
      const onBelt = oven.slots.filter(slot => {
        const offset = slot.position.clone().sub(start).setZ(0);
        return offset.addScaledVector(along, -offset.dot(along)).length() < 1e-6;
      });
      expect(onBelt.length).toBeGreaterThan(0);
    });
  });

  it('gives each pizza what the hover overlay shows, and nothing about the customer', () => {
    animator.update(plan, playbackAt(plan, 10));
    const info = pizza('ORD-000102-02')!.userData['hoverInfo'];
    expect(info).toMatchObject({ workItemId: 'ORD-000102-02', kind: 'REGULAR', orderNumber: expect.any(String) });
    expect(info.ingredients.length).toBeGreaterThan(0);
    expect(Object.keys(info).sort()).toEqual(['ingredients', 'kind', 'name', 'orderNumber', 'sizeName', 'workItemId']);
  });

  it('marks no station in the local simulation: it has no employees', () => {
    const local = standaloneSchedule(initialLocalQueue(), [5, 5], 0);
    animator.update(local, playbackAt(local, 10));
    let markers = 0;
    line.traverse(object => {
      if (object.name.startsWith('station-marker-')) {
        markers++;
      }
    });
    expect(markers).toBe(0);
  });

  it('keeps an arm raised at rest while no pizza stands under it, whatever the belt carries', () => {
    // Before anything reaches the arms: every joint at its rest pose.
    animator.update(plan, playbackAt(plan, 0.2));
    rig.arms.forEach(arm => arm.joints.forEach(({ joint, rest }) => {
      expect(joint.rotation.x).toBeCloseTo(rest.x);
      expect(joint.rotation.y).toBeCloseTo(rest.y);
    }));
  });

  // VIS13: what the sounds of the line follow.
  it('reports nothing moving on the first frame or while the playback is paused', () => {
    animator.update(plan, playbackAt(plan, 20));
    expect(animator.activity.workingArms).toEqual([]);
    animator.update(plan, playbackAt(plan, 20));
    expect(animator.activity).toEqual({
      beltRunning: false, workingArms: [], armsMoving: [], armsGripped: [], toppingsLanded: [], loaderWorking: false, ovenBelts: [], ovensBaking: [], crustLanded: false,
    });
  });

  it('reports the belt, the arms and the loader at work, and each crust landing once, as the plan plays', () => {
    const kinds = new Set<string>();
    let belt = false;
    let loader = false;
    let baking = false;
    let landed = 0;
    for (let t = 0; t < 140; t += 0.1) {
      animator.update(plan, playbackAt(plan, t));
      const { activity } = animator;
      activity.workingArms.forEach(({ kind }) => kinds.add(kind));
      belt ||= activity.beltRunning;
      loader ||= activity.loaderWorking;
      baking ||= activity.ovensBaking.length > 0;
      landed += activity.crustLanded ? 1 : 0;
    }
    expect(belt).toBe(true);
    expect(loader).toBe(true);
    expect(baking).toBe(true);
    expect([...kinds]).toEqual(expect.arrayContaining(['sauce', 'cheese', 'topping']));
    expect(landed).toBe(plan.pizzas.length);
  });

  it('reports an arm moving while its joints turn, until they have stood still a few frames', () => {
    const angles = (index: number) => rig.arms[index].joints.map(({ joint }) => joint.rotation.toArray().slice(0, 3).join()).join(' ');
    // The poses of the last frames, the newest first.
    let poses: string[][] = [];
    let moving = 0;
    for (let t = 0; t < 140; t += 1 / 60) {
      animator.update(plan, playbackAt(plan, t));
      poses = [rig.arms.map((_, index) => angles(index)), ...poses].slice(0, 4);
      for (const index of animator.activity.armsMoving) {
        expect(new Set(poses.map(pose => pose[index])).size).toBeGreaterThan(1);
        moving++;
      }
      // Not heard while it pours its sauce or cheese: the ingredient is.
      for (const { arm, kind } of animator.activity.workingArms) {
        if (kind !== 'topping') {
          expect(animator.activity.armsMoving).not.toContain(arm);
        }
      }
    }
    expect(moving).toBeGreaterThan(60);

    animator.update(plan, playbackAt(plan, 30));
    animator.update(plan, playbackAt(plan, 30));
    expect(animator.activity.armsMoving).toEqual([]);
  }, LONG_SIMULATION_MS);

  it('sounds a topping arm as it swings to its bins, grips and lets each piece land, not on each hop between the pieces it lays', () => {
    const arm = rig.arms[4];
    const rest = arm.base!.rotation.y;
    // Holding pieces over the pizza (not turned round to the rack): laying them.
    const laying = () => Math.abs(arm.base!.rotation.y - rest) < 1.5
      && arm.fingers.some(({ node, restX }) => Math.abs(node.position.x) < Math.abs(restX) - 1e-6);
    let swings = 0;
    let grips = 0;
    let landings = 0;
    let wasMoving = false;
    for (let t = 0; t < 140; t += 1 / 60) {
      animator.update(plan, playbackAt(plan, t));
      const moving = animator.activity.armsMoving.includes(4);
      if (moving && !wasMoving) {
        expect(laying()).toBe(false);
        swings++;
      }
      wasMoving = moving;
      // And clicks as its gripper closes on the pieces in a bin.
      if (animator.activity.armsGripped.includes(4)) {
        expect(Math.abs(arm.base!.rotation.y - rest)).toBeGreaterThan(1.5);
        grips++;
      }
      // And each piece it lets go lands on the pizza, under the arm.
      if (animator.activity.toppingsLanded.includes(4)) {
        expect(Math.abs(arm.base!.rotation.y - rest)).toBeLessThan(1.5);
        landings++;
      }
    }
    expect(landings).toBeGreaterThan(grips);
    expect(swings).toBeGreaterThan(0);
    expect(grips).toBeGreaterThan(0);
    expect(grips).toBeLessThanOrEqual(swings);
  }, LONG_SIMULATION_MS);

  it('counts as working only the arms with an ingredient half laid, with how they lay it', () => {
    const step = (armIndex: number | null) => ({ armIndex }) as never;
    expect(armsAtWork([
      { steps: [step(null), step(0), step(2)], progress: [0.5, 1, 0.3] },
      { steps: [step(2), step(4)], progress: [0.6, 0] },
    ], () => 'sauce')).toEqual([{ arm: 2, kind: 'sauce' }]);
    // The herbs and the cheese only once they fall, not while the arm fetches them.
    expect(armsAtWork([{ steps: [step(1)], progress: [0.05] }], () => 'shake')).toEqual([]);
    expect(armsAtWork([{ steps: [step(1)], progress: [0.05] }], () => 'cheese')).toEqual([]);
    expect(armsAtWork([{ steps: [step(1)], progress: [0.5] }], () => 'shake')).toEqual([{ arm: 1, kind: 'shake' }]);
  });
});

// The bounds of what is shown of an object (not its hidden parts).
function visibleBox(root: Object3D): Box3 {
  const box = new Box3();
  root.updateWorldMatrix(true, true);
  root.traverseVisible(object => {
    if (object instanceof Mesh) {
      box.union(new Box3().setFromObject(object, true));
    }
  });
  return box;
}
