import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { map, Observable, of, throwError } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';
import { ActivePlanService } from '../../services/active-plan.service';
import { KitchenConfigService } from '../../services/kitchen-config.service';
import { PendingPizzaService } from '../../services/pending-pizza.service';
import { KitchenPlanService } from '../../services/kitchen-plan.service';
import { contractPlan, planPizzas, seedResources, TWO_OVEN_SCENE } from '../../testing/plan-fixtures';
import kitchenConfigMock from '../../mocks/kitchen-config.mock.json';

import type { ActivePlanReference } from '../../models/active-plan.model';
import type { KitchenConfiguration } from '../../models/kitchen-config.model';
import type { PendingPizza } from '../../models/pending-pizza.model';
import type { KitchenSceneHandle } from '../../application/kitchen-visualization.ports';
import type { KitchenSceneFactory } from '../../rendering/scene/kitchen-scene.factory';

import { KITCHEN_SCENE_FACTORY } from '../../rendering/scene/kitchen-scene.factory';
import { KitchenViewer } from './kitchen-viewer';

function createSceneMock(): KitchenSceneHandle {
  return {
    start: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(),
  };
}

// VIS08: the plans the viewer reads (no active plan unless a test says so).
let planService: Record<string, ReturnType<typeof vi.fn>>;

function resetPlanService(): void {
  planService = {
    activePlans: vi.fn(() => of([])),
    plan: vi.fn(() => of(contractPlan())),
    planSummaries: vi.fn(() => of([])),
    kitchenResources: vi.fn(() => of(seedResources())),
    openPizzas: vi.fn(() => of(planPizzas())),
  };
}

function createPlayableSceneMock(): KitchenSceneHandle {
  return {
    ...createSceneMock(),
    attachPlayback: vi.fn(),
    capabilities: vi.fn(() => TWO_OVEN_SCENE),
  };
}

async function configure(
  factory: KitchenSceneFactory,
  loadActive: () => Observable<KitchenConfiguration | null> = () =>
    of(kitchenConfigMock as KitchenConfiguration),
  roles: string[] = ['Manager'],
  loadPending: () => Observable<PendingPizza[]> = () => of([]),
  loadPlans: () => Observable<ActivePlanReference[]> = () => of([]),
  loadRevision: (code: string, revision: number) => Observable<KitchenConfiguration | null> = () =>
    of(kitchenConfigMock as KitchenConfiguration)
): Promise<void> {
  // The active kitchen of these tests is revision 3 of main-kitchen.
  const version = (code: string, revision: number) => (layout: KitchenConfiguration | null) =>
    layout ? { code, revision, layout } : null;

  await TestBed.configureTestingModule({
    imports: [
      KitchenViewer,

      TranslocoTestingModule.forRoot({
        langs: {
          en: {
            management: {
              navigation: {
                kitchenViewer: 'Kitchen Viewer'
              },
              kitchen: {
                eyebrow: 'KITCHEN VISUALIZATION',
                canvasLabel: '3D view',
                loading: 'Loading',
                error: 'Viewer error',
                assetsError: '3D resources failed to load',
                invalidLayout: 'Update or replace the active configuration',
                emptyTitle: 'No active kitchen',
                emptyManager: 'Activate one',
                emptyStaff: 'Wait for a Manager',
                configure: 'Configurations',
                incompatiblePlan: {
                  title: 'Plan cannot be shown',
                  message: 'Plan {{ plans }} uses another kitchen version',
                  replan: 'Request a new plan',
                },
                pending: {
                  title: 'Pending pizzas',
                  loading: 'Loading pending pizzas',
                  empty: 'No pending pizzas',
                  count: '{{ count }} waiting',
                  unavailable: 'Pending pizzas unavailable',
                  stale: 'Not updated since {{ time }}',
                },
              },
            },
            feedback: {
              retry: 'Retry',
              errors: { network: 'No connection', forbidden: 'Forbidden' },
            },
          },
        },
        translocoConfig: {
          availableLangs: ['en'],
          defaultLang: 'en'
        },
      }),
    ],

    providers: [
      {
        provide: KitchenConfigService,
        useValue: {
          loadActive: vi.fn(() => loadActive().pipe(map(version('main-kitchen', 3)))),
          loadRevision: vi.fn((code: string, revision: number) =>
            loadRevision(code, revision).pipe(map(version(code, revision)))),
        },
      },

      {
        provide: ActivePlanService,
        useValue: {
          loadActive: vi.fn(loadPlans),
        },
      },

      {
        provide: PendingPizzaService,
        useValue: {
          loadPending: vi.fn(loadPending),
        },
      },

      provideRouter([]),
      { provide: KitchenPlanService, useValue: planService },
      { provide: AuthService, useValue: { user: signal({ roles }) } },

      {
        provide: KITCHEN_SCENE_FACTORY,
        useValue: factory
      },
    ],
  }).compileComponents();
}

describe('KitchenViewer', () => {
  let fixture: ComponentFixture<KitchenViewer> | undefined;

  beforeEach(() => {
    TestBed.resetTestingModule();
    resetPlanService();
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = undefined;
    vi.restoreAllMocks();
  });

  it('should create the scene on its canvas and start rendering', async () => {
    const scene = createSceneMock();

    const factory = vi.fn(
      (_canvas: HTMLCanvasElement, _config: KitchenConfiguration) => scene
    );

    await configure(factory);

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    const canvas = (
      fixture.nativeElement as HTMLElement
    ).querySelector('canvas');

    expect(canvas).toBeTruthy();

    expect(factory).toHaveBeenCalledWith(
      canvas,
      kitchenConfigMock
    );

    expect(scene.resize).toHaveBeenCalled();
    expect(scene.start).toHaveBeenCalledTimes(1);

    expect(fixture.componentInstance.state()).toBe('ready');
  });

  it('puts the lighting controls in their own column, outside the 3D view', async () => {
    const scene = { ...createSceneMock(), mountLightingControls: vi.fn() };
    await configure(vi.fn(() => scene));

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const dock = element.querySelector('.lighting-dock');
    expect(scene.mountLightingControls).toHaveBeenCalledWith(dock);
    expect(element.querySelector('.viewer')?.contains(dock)).toBe(false);
  });

  it('offers the configuration page when the active layout needs an update', async () => {
    const factory = vi.fn(createSceneMock);
    await configure(factory, () => throwError(() => new HttpErrorResponse({
      status: 409,
      error: { code: 'KITCHEN_LAYOUT_INCOMPATIBLE' },
    })));

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(factory).not.toHaveBeenCalled();
    expect(root.querySelector('[role="alert"]')?.textContent)
      .toContain('Update or replace the active configuration');
    expect(root.querySelector('[role="alert"] a')?.getAttribute('href')).toBe('/management/kitchen-config');
  });

  it('should dispose of the 3D resources when the page is closed', async () => {
    const scene = createSceneMock();

    const factory = vi.fn(
      (_canvas: HTMLCanvasElement, _config: KitchenConfiguration) => scene
    );

    await configure(factory);

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    fixture.destroy();
    fixture = undefined;

    expect(scene.dispose).toHaveBeenCalledTimes(1);
  });

  it('should show an error when the 3D engine cannot be started', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const factory = vi.fn(
      (
        _canvas: HTMLCanvasElement,
        _config: KitchenConfiguration
      ): KitchenSceneHandle => {
        throw new Error('WebGL not supported');
      }
    );

    await configure(factory);

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.state()).toBe('error');

    expect(
      compiled.querySelector('[role="alert"]')?.textContent
    ).toContain('Viewer error');
  });

  const failWith = (status: number) => () =>
    throwError(() => new HttpErrorResponse({ status }));

  it('should say there is no active kitchen, without blaming WebGL', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const factory = vi.fn(createSceneMock);

    await configure(factory, () => of(null));

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.state()).toBe('empty');
    expect(compiled.querySelector('[role="alert"]')).toBeNull();
    expect(compiled.textContent).toContain('No active kitchen');
    expect(compiled.querySelector('a')?.getAttribute('href')).toBe('/management/kitchen-config');
    expect(factory).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('should not send Staff to the configurations they cannot manage', async () => {
    await configure(vi.fn(createSceneMock), () => of(null), ['Staff']);

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Wait for a Manager');
    expect(compiled.querySelector('a')).toBeNull();
  });

  it('should explain a connection failure and allow a new attempt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const scene = createSceneMock();
    let online = false;

    await configure(
      vi.fn(() => scene),
      () => online ? of(kitchenConfigMock as KitchenConfiguration) : failWith(0)()
    );

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.state()).toBe('loadError');
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('No connection');

    online = true;
    compiled.querySelector('button')?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.state()).toBe('ready');
    expect(compiled.querySelector('[role="alert"]')).toBeNull();
    expect(scene.start).toHaveBeenCalledTimes(1);
  });

  it('should not offer a new attempt when the access is denied', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await configure(vi.fn(createSceneMock), failWith(403));

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Forbidden');
    expect(compiled.querySelector('button')).toBeNull();
  });

  it('waits for required scene resources, then reports a failed asset with retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let rejectAssets!: (error: Error) => void;
    const assets = new Promise<void>((_, reject) => { rejectAssets = reject; });
    const firstScene = { ...createSceneMock(), start: () => assets };
    const secondScene = createSceneMock();
    const factory = vi.fn<KitchenSceneFactory>()
      .mockReturnValueOnce(firstScene)
      .mockReturnValue(secondScene);
    await configure(factory);

    fixture = TestBed.createComponent(KitchenViewer);
    fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('loading');

    rejectAssets(new Error('Failed to load configured model'));
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.state()).toBe('assetsError');
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('3D resources failed to load');
    expect(firstScene.dispose).toHaveBeenCalledTimes(1);

    compiled.querySelector('button')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('ready');
    expect(secondScene.start).toHaveBeenCalledTimes(1);
  });

  const activePlan = (planId: string, revision: number): ActivePlanReference => ({
    planId,
    kitchenConfiguration: { code: 'main-kitchen', revision },
  });

  describe('active preparation plan (WEB10)', () => {
    it('shows the kitchen revision the Active plan was calculated with', async () => {
      const factory = vi.fn(createSceneMock);
      await configure(factory, undefined, ['Staff'], undefined, () => of([activePlan('PLAN-1', 3)]));
      const layouts = TestBed.inject(KitchenConfigService) as unknown as { loadRevision: ReturnType<typeof vi.fn> };

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();

      expect(layouts.loadRevision).toHaveBeenCalledWith('main-kitchen', 3);
      expect(factory).toHaveBeenCalledTimes(1);
      expect(fixture.componentInstance.state()).toBe('ready');
    });

    it('blocks a plan calculated for another kitchen revision and asks for a new plan', async () => {
      const factory = vi.fn(createSceneMock);
      await configure(factory, undefined, ['Manager'], undefined, () => of([activePlan('PLAN-1', 2)]));
      const layouts = TestBed.inject(KitchenConfigService) as unknown as { loadRevision: ReturnType<typeof vi.fn> };

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();

      const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
      expect(fixture.componentInstance.state()).toBe('incompatiblePlan');
      expect(alert?.textContent).toContain('Plan PLAN-1 uses another kitchen version');
      expect(alert?.textContent).toContain('Request a new plan');
      expect(layouts.loadRevision).not.toHaveBeenCalled();
      expect(factory).not.toHaveBeenCalled();
    });

    it('blocks the plan when its kitchen revision is no longer available', async () => {
      const factory = vi.fn(createSceneMock);
      await configure(
        factory, undefined, ['Manager'], undefined,
        () => of([activePlan('PLAN-1', 3)]),
        () => of(null),
      );

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();

      expect(fixture.componentInstance.state()).toBe('incompatiblePlan');
      expect(factory).not.toHaveBeenCalled();
    });

    it('shows an error with retry when the Active plans cannot be read', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const factory = vi.fn(createSceneMock);
      await configure(factory, undefined, ['Manager'], undefined, failWith(0));

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.state()).toBe('loadError');
      expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('No connection');
      expect(compiled.querySelector('[role="alert"] button')).toBeTruthy();
      expect(factory).not.toHaveBeenCalled();
    });
  });

  const pendingPizza = (workItemId: string, acceptanceSequence: number): PendingPizza => ({
    workItemId,
    orderNumber: workItemId.slice(0, 10),
    name: 'Margherita',
    sizeName: 'Medium',
    acceptanceSequence,
  });

  describe('pending pizzas (WEB10)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      fixture?.destroy();
      fixture = undefined;
      vi.useRealTimers();
    });

    it('shows each pending work item once, in queue order', async () => {
      await configure(vi.fn(createSceneMock), undefined, ['Staff'], () => of([
        pendingPizza('ORD-000002-01', 2),
        pendingPizza('ORD-000001-01', 1),
        pendingPizza('ORD-000002-01', 2),
      ]));

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();
      vi.advanceTimersByTime(0);
      fixture.detectChanges();

      const items = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.pending-list li strong')]
        .map(item => item.textContent?.trim());
      expect(items).toEqual(['ORD-000001-01', 'ORD-000002-01']);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('2 waiting');
    });

    it('hides the pizzas and says they are stale when the queue cannot be refreshed', async () => {
      let online = true;
      await configure(vi.fn(createSceneMock), undefined, ['Manager'], () => online
        ? of([pendingPizza('ORD-000001-01', 1)])
        : throwError(() => new HttpErrorResponse({ status: 0 })));

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();
      vi.advanceTimersByTime(0);
      online = false;
      vi.advanceTimersByTime(15000);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.pendingPizzas().status).toBe('stale');
      expect(compiled.textContent).toContain('Not updated since');
      expect(compiled.querySelector('.pending-list')).toBeNull();
    });

    it('stops reading the queue when leaving the page, and returning starts a single feed', async () => {
      const loadPending = vi.fn(() => of<PendingPizza[]>([]));
      await configure(vi.fn(createSceneMock), undefined, ['Manager'], loadPending);
      const service = TestBed.inject(PendingPizzaService) as unknown as { loadPending: typeof loadPending };

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();
      vi.advanceTimersByTime(0);
      expect(service.loadPending).toHaveBeenCalledTimes(1);

      fixture.destroy();
      vi.advanceTimersByTime(60000);
      expect(service.loadPending).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();
      vi.advanceTimersByTime(0);
      vi.advanceTimersByTime(5000);
      expect(service.loadPending).toHaveBeenCalledTimes(3);
    });

    it('does not start a second feed when the 3D scene is loaded again', async () => {
      await configure(vi.fn(createSceneMock));
      const service = TestBed.inject(PendingPizzaService) as unknown as { loadPending: ReturnType<typeof vi.fn> };

      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();
      fixture.componentInstance.load();
      vi.advanceTimersByTime(5000);

      expect(service.loadPending).toHaveBeenCalledTimes(2);
    });
  });

  describe('VIS08 playback', () => {
    async function open(): Promise<{ element: HTMLElement; scene: KitchenSceneHandle }> {
      const scene = createPlayableSceneMock();
      await configure(vi.fn(() => scene));
      fixture = TestBed.createComponent(KitchenViewer);
      fixture.detectChanges();
      fixture.detectChanges();
      return { element: fixture.nativeElement as HTMLElement, scene };
    }

    it('attaches the playback to the scene and opens in the AI plan mode', async () => {
      const { scene } = await open();

      expect(scene.attachPlayback).toHaveBeenCalledWith(fixture!.componentInstance.playback);
      expect(fixture!.componentInstance.mode()).toBe('AI_PLAN');
    });

    it('shows an unavailable state without an active plan, never the standalone simulation', async () => {
      const { element } = await open();

      expect(element.querySelector('[data-testid="plan-unavailable"]')).toBeTruthy();
      expect(element.querySelector('[data-testid="standalone-badge"]')).toBeNull();
      expect(fixture!.componentInstance.playback.schedule).toBeNull();
    });

    it('shows a blocked state with the reasons of an invalid plan', async () => {
      const invalid = contractPlan();
      (invalid.result!.activities as Array<Record<string, unknown>>)[1]['durationS'] = 1;
      planService['activePlans'] = vi.fn(() => of([invalid]));
      const { element } = await open();

      expect(element.querySelector('[data-testid="plan-blocked"]')?.textContent).toContain('ORD-000102-02:COOKING');
      expect(fixture!.componentInstance.playback.schedule).toBeNull();
    });

    it('plays a valid plan with a visible speed that the Manager can accelerate', async () => {
      planService['activePlans'] = vi.fn(() => of([contractPlan()]));
      const { element } = await open();

      expect(element.querySelector('[data-testid="plan-badge"]')?.textContent).toContain('v3');
      expect(element.querySelector('[data-testid="speed"]')?.textContent).toContain('×1');

      fixture!.componentInstance.setSpeed(10);
      fixture!.detectChanges();
      expect(element.querySelector('[data-testid="speed"]')?.textContent).toContain('×10');
      expect(element.querySelector('app-plan-timeline')).toBeTruthy();
    });

    it('labels the standalone simulation, started only by an explicit choice', async () => {
      const { element } = await open();

      fixture!.componentInstance.selectMode('STANDALONE');
      fixture!.detectChanges();

      expect(element.querySelector('[data-testid="standalone-badge"]')).toBeTruthy();
      expect(element.querySelector('.local-stripe')).toBeTruthy();
      expect(fixture!.componentInstance.playback.schedule?.mode).toBe('STANDALONE');
      // Pending, in progress and completed pizzas side by side.
      expect(element.querySelector('[data-testid="completed"]')?.textContent?.trim()).toBe('0');

      const before = fixture!.componentInstance.playback.schedule!.pizzas.length;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
      expect(fixture!.componentInstance.playback.schedule!.pizzas.length).toBe(before + 1);
    });
  });
});
