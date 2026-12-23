import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { catchError, forkJoin, of } from 'rxjs';

import { apiErrorDetails, describeApiError } from '../../../../core/feedback/api-error';
import { KitchenConfigService } from '../../../kitchen/services/kitchen-config.service';
import { PizzaSize, PizzaSizeService } from '../../../management/pizza-sizes/pizza-size.service';
import { Product, ProductService } from '../../../management/products/product.service';
import { PLAN_PLAYBACK_SINK } from '../../application/plan-playback.ports';
import {
  absoluteAt,
  activeAt,
  buildTimeline,
  checkPlayback,
  isStale,
  type PlanTimeline,
  type PlaybackProblem,
  type TimelineActivity
} from '../../domain/plan-timeline';
import { PLAYBACK_SPEEDS, PlaybackClock } from '../../domain/playback-clock';
import type {
  KitchenRevision,
  PlanningInputSnapshot,
  PlanStatus,
  PlanSummary,
  ScheduleRequest,
  ScheduleResult
} from '../../models/planning-contract.model';
import { PreparationPlanningService } from '../../services/preparation-planning.service';

export type PlanTimelineState = 'idle' | 'loading' | 'ready' | 'invalid' | 'stale' | 'error';

interface LoadedPlan {
  planId: string;
  status: PlanStatus;
  version: number;
  result: ScheduleResult;
}

// WEB11 (ADR-0036): plan data and timeline. The page shows the planner's
// result as it is, refuses to play results it cannot play faithfully and
// drives the timeline and the kitchen viewer from one clock.
@Component({
  selector: 'app-plan-timeline-page',
  standalone: true,
  imports: [FormsModule, DatePipe, DecimalPipe, TranslocoPipe],
  templateUrl: './plan-timeline-page.html',
  styleUrl: './plan-timeline-page.scss'
})
export class PlanTimelinePage implements OnInit, OnDestroy {
  private readonly planning = inject(PreparationPlanningService);
  private readonly kitchen = inject(KitchenConfigService);
  private readonly products = inject(ProductService);
  private readonly sizes = inject(PizzaSizeService);
  private readonly sink = inject(PLAN_PLAYBACK_SINK);

  readonly speeds = PLAYBACK_SPEEDS;
  readonly algorithms = ['EXHAUSTIVE', 'BASELINE'];

  readonly state = signal<PlanTimelineState>('idle');
  readonly errorKey = signal('');
  readonly errorDetails = signal<string[]>([]);
  readonly plans = signal<PlanSummary[]>([]);
  readonly pizzas = signal<Product[]>([]);
  readonly pizzaSizes = signal<PizzaSize[]>([]);

  readonly plan = signal<LoadedPlan | null>(null);
  readonly inputs = signal<PlanningInputSnapshot | null>(null);
  readonly activeKitchen = signal<KitchenRevision | null>(null);
  readonly problems = signal<PlaybackProblem[]>([]);
  readonly timeline = signal<PlanTimeline | null>(null);

  readonly offsetS = signal(0);
  readonly playing = signal(false);
  readonly speed = signal(1);

  // Form
  horizonSeconds = 3600;
  algorithmId = 'EXHAUSTIVE';
  maxMillis = 10000;
  maxItems = 8;
  simulate = false;
  simulatedProductId = '';
  simulatedSizeCode = '';
  simulatedQuantity = 1;
  selectedPlanId = '';

  private clock: PlaybackClock | null = null;
  private frame: number | null = null;

  readonly result = computed(() => this.plan()?.result ?? null);
  readonly simulation = computed(() => this.result()?.simulation === true);
  readonly canPlay = computed(() => this.state() === 'ready' && this.timeline() !== null);
  readonly currentAt = computed(() => {
    const result = this.result();
    return result ? absoluteAt(result.planOrigin, this.offsetS()) : null;
  });
  readonly running = computed<TimelineActivity[]>(() => {
    const timeline = this.timeline();
    return timeline ? activeAt(timeline.activities, this.offsetS()) : [];
  });
  readonly objectives = computed(() => {
    const objectives = this.result()?.objectives;
    if (!objectives) return [];
    return objectives.priority.map((name, index) => ({ rank: index + 1, name, value: objectives[name] as number | undefined }));
  });
  readonly algorithmParameters = computed(() => Object.entries(this.result()?.algorithm.parameters ?? {}));
  readonly workItemCount = computed(() => this.inputs()?.groups.reduce((total, group) => total + group.workItems.length, 0) ?? 0);

  ngOnInit(): void {
    this.loadPlans();
    forkJoin({
      pizzas: this.products.searchAll({ isPredefinedPizza: true, active: true }).pipe(catchError(() => of([]))),
      sizes: this.sizes.search().pipe(catchError(() => of([])))
    }).subscribe(({ pizzas, sizes }) => {
      this.pizzas.set(pizzas);
      this.pizzaSizes.set(sizes);
    });
  }

  ngOnDestroy(): void {
    this.stopLoop();
    this.sink.clearPlan();
  }

  loadPlans(): void {
    this.planning.listPlans({ limit: 20 }).pipe(catchError(() => of([]))).subscribe(plans => this.plans.set(plans));
  }

  request(): void {
    const request: ScheduleRequest = {
      horizonSeconds: this.horizonSeconds,
      algorithm: { id: this.algorithmId, parameters: {} },
      ...(this.algorithmId === 'EXHAUSTIVE' ? { computationBudget: { maxMillis: this.maxMillis, maxItems: this.maxItems } } : {}),
      ...(this.simulate && this.simulatedProductId && this.simulatedSizeCode
        ? { simulatedPizzas: [{ kind: 'PREDEFINED', productId: this.simulatedProductId, pizzaSizeCode: this.simulatedSizeCode, quantity: this.simulatedQuantity }] }
        : {})
    };

    this.begin();
    this.planning.requestSchedule(request).subscribe({
      next: proposal => {
        this.loadPlans();
        this.show({ planId: proposal.planId, status: proposal.status, version: proposal.version, result: proposal.result });
      },
      error: error => this.fail(error)
    });
  }

  openPlan(planId = this.selectedPlanId): void {
    if (!planId) return;

    this.begin();
    this.planning.getPlan(planId).subscribe({
      next: plan => this.show({ planId: plan.id, status: plan.status, version: plan.version, result: plan.result }),
      error: error => this.fail(error)
    });
  }

  play(): void {
    if (!this.clock || !this.canPlay()) return;

    this.clock.play(performance.now());
    this.playing.set(true);
    this.startLoop();
  }

  pause(): void {
    if (!this.clock) return;

    this.clock.pause(performance.now());
    this.playing.set(false);
    this.stopLoop();
    this.publish();
  }

  seek(offsetS: number | string): void {
    if (!this.clock) return;

    this.clock.seek(Number(offsetS), performance.now());
    this.publish();
  }

  setSpeed(speed: number | string): void {
    const value = Number(speed);
    this.clock?.setSpeed(value, performance.now());
    this.speed.set(value);
  }

  barLeft(activity: { startOffsetS: number }): number {
    const timeline = this.timeline();
    if (!timeline) return 0;
    return ((activity.startOffsetS - timeline.fromOffsetS) / (timeline.toOffsetS - timeline.fromOffsetS)) * 100;
  }

  barWidth(activity: { durationS: number }): number {
    const timeline = this.timeline();
    if (!timeline) return 0;
    return (activity.durationS / (timeline.toOffsetS - timeline.fromOffsetS)) * 100;
  }

  cursorLeft(): number {
    return this.barLeft({ startOffsetS: this.offsetS() });
  }

  isRunning(activity: TimelineActivity): boolean {
    return activity.startOffsetS <= this.offsetS() && this.offsetS() < activity.endOffsetS;
  }

  private begin(): void {
    this.stopLoop();
    this.sink.clearPlan();
    this.clock = null;
    this.playing.set(false);
    this.plan.set(null);
    this.inputs.set(null);
    this.timeline.set(null);
    this.problems.set([]);
    this.errorKey.set('');
    this.errorDetails.set([]);
    this.state.set('loading');
  }

  private show(plan: LoadedPlan): void {
    this.plan.set(plan);

    forkJoin({
      inputs: this.planning.getInputs(plan.planId).pipe(catchError(() => of(null))),
      kitchen: this.kitchen.loadActiveRevision().pipe(catchError(() => of(null)))
    }).subscribe(({ inputs, kitchen }) => {
      this.inputs.set(inputs);
      this.activeKitchen.set(kitchen);

      const problems = checkPlayback(plan.result, inputs);
      this.problems.set(problems);

      if (problems.length > 0) {
        this.state.set('invalid');
        return;
      }

      const timeline = buildTimeline(plan.result, inputs);
      this.timeline.set(timeline);
      this.clock = new PlaybackClock(timeline.fromOffsetS, timeline.toOffsetS);
      this.clock.setSpeed(this.speed(), performance.now());
      this.offsetS.set(timeline.fromOffsetS);
      this.state.set(isStale(plan.result, kitchen) ? 'stale' : 'ready');

      if (this.state() === 'ready') this.publish();
    });
  }

  private fail(error: unknown): void {
    this.errorKey.set(describeApiError(error).messageKey);
    this.errorDetails.set(apiErrorDetails(error));
    this.state.set('error');
  }

  private startLoop(): void {
    this.stopLoop();
    const tick = () => {
      this.publish();

      if (this.clock?.finished(performance.now())) {
        this.clock.pause(performance.now());
        this.playing.set(false);
        this.frame = null;
        return;
      }

      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  // One clock reading feeds the timeline cursor and the viewer.
  private publish(): void {
    const plan = this.plan();
    if (!this.clock || !plan) return;

    const offsetS = this.clock.offsetAt(performance.now());
    this.offsetS.set(offsetS);

    if (this.state() !== 'ready') return;

    this.sink.showPlanFrame({
      planId: plan.planId,
      offsetS,
      at: absoluteAt(plan.result.planOrigin, offsetS),
      speed: this.clock.speed,
      simulation: plan.result.simulation,
      kitchenConfiguration: plan.result.kitchenConfiguration,
      timingRulesVersion: plan.result.timingRulesVersion,
      dispatchSequence: plan.result.dispatchSequence,
      active: this.running()
    });
  }
}
