import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import example from '../../../../../../../docs/contracts/preparation-planning-v1.example.json';
import { PLAN_PLAYBACK_SINK, type PlanPlaybackFrame } from '../../application/plan-playback.ports';
import type { ScheduleResult } from '../../models/planning-contract.model';
import { PlanTimelinePage } from './plan-timeline-page';

const TRANSLOCO = TranslocoTestingModule.forRoot({
  langs: { en: {} },
  translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
});

const PLAN_ID = 'PLN-3f6c1a52-8d1e-4b7a-9c20-5e8f0d4b7a11';
const KITCHEN = { code: 'laprizza-kitchen-conf-a', name: 'A', revision: 3, isActive: true };

describe('PlanTimelinePage', () => {
  let fixture: ComponentFixture<PlanTimelinePage>;
  let page: PlanTimelinePage;
  let http: HttpTestingController;
  let frames: PlanPlaybackFrame[];
  let cleared: number;

  const result = (change: (copy: ScheduleResult) => void = () => undefined): ScheduleResult => {
    const copy = structuredClone(example.result) as unknown as ScheduleResult;
    change(copy);
    return copy;
  };

  beforeEach(() => {
    frames = [];
    cleared = 0;

    TestBed.configureTestingModule({
      imports: [PlanTimelinePage, TRANSLOCO],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: PLAN_PLAYBACK_SINK,
          useValue: { showPlanFrame: (frame: PlanPlaybackFrame) => frames.push(frame), clearPlan: () => cleared++ }
        }
      ]
    });

    fixture = TestBed.createComponent(PlanTimelinePage);
    page = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    http.expectOne(request => request.url === '/api/preparation-plans').flush([]);
    http.expectOne(request => request.url.startsWith('/api/products')).flush([]);
    http.match(request => request.url.startsWith('/api/pizza-sizes')).forEach(request => request.flush({ count: 0, pizzaSizes: [] }));
  });

  afterEach(() => http.verify());

  function requestPlan(planResult: ScheduleResult, { inputs = example.input as object, kitchen = KITCHEN as object | null } = {}) {
    page.request();
    const schedule = http.expectOne('/api/planning/schedules');
    schedule.flush({ planId: PLAN_ID, version: 1, expiresAt: '2026-12-10T19:30:00Z', status: 'PROPOSED', snapshotId: planResult.snapshotId, simulation: planResult.simulation, result: planResult });
    http.expectOne(request => request.url === '/api/preparation-plans').flush([]);
    http.expectOne(`/api/preparation-plans/${PLAN_ID}/inputs`).flush(inputs);
    const active = http.expectOne('/api/kitchen-configurations/active');
    if (kitchen) active.flush(kitchen); else active.flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    return schedule.request.body;
  }

  const text = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`)?.textContent ?? null;

  it('requests a plan through the back end and shows its identifiers, algorithm, origin and metrics', () => {
    const body = requestPlan(result());

    expect(body).toEqual({ horizonSeconds: 3600, algorithm: { id: 'EXHAUSTIVE', parameters: {} }, computationBudget: { maxMillis: 10000, maxItems: 8 } });
    expect(page.state()).toBe('ready');
    expect(text('plan-header')).toContain(PLAN_ID);
    expect(text('plan-header')).toContain(example.result.snapshotId);
    expect(text('plan-header')).toContain('EXHAUSTIVE');
    expect(text('plan-header')).toContain(example.result.planOrigin);
    expect(text('table-metrics')).toContain('ORD-000101');
    expect(text('objectives')).toContain('702');
    expect(text('diagnostics')).toContain('RESOURCE_PARTIALLY_BLOCKED');
    expect(text('inputs')).toContain('ORD-000101-01');
  });

  it('shows one lane per resource with the planner intervals, including parallel oven slots', () => {
    requestPlan(result());

    const lanes = fixture.nativeElement.querySelectorAll('.lane');
    const bars = fixture.nativeElement.querySelectorAll('.bar');

    expect(lanes.length).toBe(4);
    expect(bars.length).toBe(example.result.activities.length);
    expect(page.timeline()!.activities.map(activity => activity.durationS)).toEqual(example.result.activities.map(activity => activity.durationS));
  });

  it('refuses to play a result with problems and lists them', () => {
    requestPlan(result(copy => { copy.activities[0].endOffsetS += 7; }));

    expect(page.state()).toBe('invalid');
    expect(page.canPlay()).toBe(false);
    expect(text('playback-problems')).toContain('INCONSISTENT_INTERVAL');
    expect(text('timeline')).toBeNull();
    expect(frames).toEqual([]);
  });

  it('marks a plan for another kitchen revision as stale and does not play it', () => {
    requestPlan(result(), { kitchen: { ...KITCHEN, revision: 4 } });

    expect(page.state()).toBe('stale');
    expect(page.canPlay()).toBe(false);
    expect(text('stale-plan')).toContain('r4');
    expect(frames).toEqual([]);
  });

  it('is stale when there is no active kitchen', () => {
    requestPlan(result(), { kitchen: null });

    expect(page.state()).toBe('stale');
  });

  it('sends a marked simulation request and keeps the simulation flag in every frame', () => {
    page.simulate = true;
    page.simulatedProductId = 'margherita';
    page.simulatedSizeCode = 'MEDIUM';

    const body = requestPlan(result(copy => { copy.simulation = true; }));

    expect(body.simulatedPizzas).toEqual([{ kind: 'PREDEFINED', productId: 'margherita', pizzaSizeCode: 'MEDIUM', quantity: 1 }]);
    expect(text('simulation-banner')).not.toBeNull();
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.every(frame => frame.simulation)).toBe(true);
  });

  it('drives the timeline and the viewer from one clock; the speed never changes the plan', () => {
    const planResult = result();
    requestPlan(planResult);
    const before = structuredClone(page.result());

    page.setSpeed(60);
    const cooking = example.result.activities.find(activity => activity.activity === 'COOKING')!;
    page.seek(cooking.startOffsetS);

    const frame = frames.at(-1)!;
    expect(frame.offsetS).toBe(cooking.startOffsetS);
    expect(frame.speed).toBe(60);
    expect(frame.at).toBe(new Date(Date.parse(example.result.planOrigin) + cooking.startOffsetS * 1000).toISOString());
    expect(frame.active.map(activity => activity.activityId)).toContain(cooking.activityId);
    expect(page.offsetS()).toBe(cooking.startOffsetS);
    expect(page.result()).toEqual(before);
    expect(page.objectives().find(objective => objective.name === 'totalTableWaitingS')!.value).toBe(702);
  });

  it('stops the playback loop and clears the viewer when leaving the route', () => {
    requestPlan(result());
    page.play();
    expect(page.playing()).toBe(true);

    const clearedBefore = cleared;
    fixture.destroy();

    expect(cleared).toBe(clearedBefore + 1);
  });

  it('shows the back-end error when the planning service is unavailable', () => {
    page.request();
    http.expectOne('/api/planning/schedules').flush({ code: 'PLANNING_UNAVAILABLE' }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();

    expect(page.state()).toBe('error');
    expect(page.errorKey()).toBe('feedback.errors.server');
  });

  it('opens a stored plan by its id', () => {
    page.openPlan(PLAN_ID);
    http.expectOne(`/api/preparation-plans/${PLAN_ID}`).flush({ id: PLAN_ID, status: 'ACTIVE', version: 3, result: result() });
    http.expectOne(`/api/preparation-plans/${PLAN_ID}/inputs`).flush(example.input);
    http.expectOne('/api/kitchen-configurations/active').flush(KITCHEN);
    fixture.detectChanges();

    expect(page.state()).toBe('ready');
    expect(text('plan-header')).toContain('ACTIVE');
  });
});
