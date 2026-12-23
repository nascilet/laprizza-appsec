import example from '../../../../../../docs/contracts/preparation-planning-v1.example.json';
import type { PlanningInputSnapshot, ScheduleResult } from '../models/planning-contract.model';
import { activeAt, buildTimeline, checkPlayback, isStale } from './plan-timeline';

// The versioned example shared by the back end, the AI service and the SPA.
const RESULT = example.result as unknown as ScheduleResult;
const INPUTS = example.input as unknown as PlanningInputSnapshot;

const result = (change: (copy: ScheduleResult) => void = () => undefined): ScheduleResult => {
  const copy = structuredClone(RESULT);
  change(copy);
  return copy;
};

const codes = (problems: { code: string }[]) => problems.map(problem => problem.code);

describe('checkPlayback', () => {
  it('accepts the shared contract example with its inputs', () => {
    expect(checkPlayback(RESULT, INPUTS)).toEqual([]);
  });

  it('refuses another contract version or time unit', () => {
    expect(codes(checkPlayback(result(copy => { copy.contractVersion = 'laprizza.preparation-planning/v2'; })))).toEqual(['UNSUPPORTED_CONTRACT']);
    expect(codes(checkPlayback(result(copy => { copy.timeUnit = 'MINUTES'; })))).toEqual(['UNSUPPORTED_CONTRACT']);
    expect(codes(checkPlayback(null))).toEqual(['UNSUPPORTED_CONTRACT']);
  });

  it('refuses an origin without a time zone', () => {
    expect(codes(checkPlayback(result(copy => { copy.planOrigin = '2026-12-09T19:30:00'; })))).toEqual(['MISSING_ORIGIN']);
  });

  it('refuses a result without activities', () => {
    expect(codes(checkPlayback(result(copy => { copy.activities = []; })))).toEqual(['NO_ACTIVITIES']);
  });

  it('refuses non-positive durations and intervals that do not match their duration', () => {
    const zero = result(copy => {
      const first = copy.activities[0];
      first.durationS = 0;
      first.endOffsetS = first.startOffsetS;
    });
    const lastCooking = RESULT.activities.filter(activity => activity.activity === 'COOKING').at(-1)!;
    const inconsistent = result(copy => { copy.activities.find(activity => activity.activityId === lastCooking.activityId)!.durationS += 5; });

    expect(codes(checkPlayback(zero))).toContain('NON_POSITIVE_DURATION');
    expect(checkPlayback(inconsistent)).toEqual([
      { code: 'INCONSISTENT_INTERVAL', activityId: lastCooking.activityId }
    ]);
  });

  it('refuses unknown dependencies and cooking that starts before its assembly ends', () => {
    const cooking = RESULT.activities.find(activity => activity.activity === 'COOKING')!;
    const unknown = result(copy => {
      copy.activities.find(activity => activity.activityId === cooking.activityId)!.dependsOn = ['NOPE:ASSEMBLY'];
    });
    const early = result(copy => {
      const target = copy.activities.find(activity => activity.activityId === cooking.activityId)!;
      target.startOffsetS -= 30;
      target.endOffsetS -= 30;
    });

    expect(codes(checkPlayback(unknown))).toEqual(['UNKNOWN_DEPENDENCY']);
    expect(codes(checkPlayback(early))).toEqual(['DEPENDENCY_ORDER']);
  });

  it('refuses pizzas, resources and slots that the snapshot does not know', () => {
    const unknownPizza = result(copy => { copy.activities[0].workItemId = 'ORD-999999-01'; });
    const unknownResource = result(copy => { copy.activities[0].resourceId = 'employee-9'; });
    const badSlot = result(copy => { copy.activities.find(activity => activity.activity === 'COOKING')!.slot = 9; });
    const otherSnapshot = { ...INPUTS, snapshotId: 'PIS-00000000-0000-4000-8000-000000000000' };

    expect(codes(checkPlayback(unknownPizza, INPUTS))).toEqual(['UNKNOWN_WORK_ITEM']);
    expect(codes(checkPlayback(unknownResource, INPUTS))).toEqual(['UNKNOWN_RESOURCE']);
    expect(codes(checkPlayback(badSlot, INPUTS))).toEqual(['INVALID_SLOT']);
    expect(codes(checkPlayback(RESULT, otherSnapshot))).toEqual(['SNAPSHOT_MISMATCH']);
  });
});

describe('isStale', () => {
  it('is stale without an active kitchen or with another code or revision', () => {
    expect(isStale(RESULT, { code: 'laprizza-kitchen-conf-a', revision: 3 })).toBe(false);
    expect(isStale(RESULT, { code: 'laprizza-kitchen-conf-a', revision: 4 })).toBe(true);
    expect(isStale(RESULT, { code: 'other', revision: 3 })).toBe(true);
    expect(isStale(RESULT, null)).toBe(true);
  });
});

describe('buildTimeline', () => {
  it('keeps the planner intervals and derives absolute times from the one plan origin', () => {
    const timeline = buildTimeline(RESULT, INPUTS);

    expect(timeline.activities).toHaveLength(RESULT.activities.length);
    timeline.activities.forEach((activity, index) => {
      const original = RESULT.activities[index];
      expect(activity.startOffsetS).toBe(original.startOffsetS);
      expect(activity.endOffsetS).toBe(original.endOffsetS);
      expect(activity.durationS).toBe(original.durationS);
      expect(Date.parse(activity.startsAt) - Date.parse(RESULT.planOrigin)).toBe(original.startOffsetS * 1000);
    });
    expect(timeline.toOffsetS).toBe(Math.max(...RESULT.activities.map(activity => activity.endOffsetS)));
  });

  it('has one lane per snapshot resource, employees before ovens', () => {
    const timeline = buildTimeline(RESULT, INPUTS);

    expect(timeline.lanes.map(lane => lane.resourceId)).toEqual(['employee-1', 'employee-2', 'oven-1', 'oven-2']);
    expect(timeline.lanes.flatMap(lane => lane.activities)).toHaveLength(RESULT.activities.length);
  });

  it('does not reorder pizzas by dispatch sequence or confirmation (no FIFO)', () => {
    const timeline = buildTimeline(RESULT, INPUTS);
    const first = [...timeline.activities].sort((a, b) => a.startOffsetS - b.startOffsetS)[0];

    expect(first.workItemId).toBe(RESULT.activities.reduce((a, b) => (b.startOffsetS < a.startOffsetS ? b : a)).workItemId);
  });
});

describe('activeAt', () => {
  it('returns overlapping oven activities together, in their own slots', () => {
    const cooking = RESULT.activities.filter(activity => activity.activity === 'COOKING');
    // The later of two overlapping activities of one oven starts while the other still runs.
    const overlap = cooking.find(a => cooking.some(b => b !== a && b.resourceId === a.resourceId
      && b.startOffsetS < a.startOffsetS && a.startOffsetS < b.endOffsetS));

    expect(overlap).toBeDefined();

    const running = activeAt(cooking, overlap!.startOffsetS).filter(activity => activity.resourceId === overlap!.resourceId);
    expect(running.length).toBeGreaterThan(1);
    expect(new Set(running.map(activity => activity.slot)).size).toBe(running.length);
  });

  it('includes the start and excludes the end of an interval', () => {
    const activity = RESULT.activities[0];

    expect(activeAt([activity], activity.startOffsetS)).toEqual([activity]);
    expect(activeAt([activity], activity.endOffsetS)).toEqual([]);
  });
});
