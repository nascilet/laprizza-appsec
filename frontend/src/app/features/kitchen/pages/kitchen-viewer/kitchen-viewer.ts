import {
  AfterViewInit,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Subscription } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';
import { canAccessManagementPage, getManagementRoles } from '../../../../core/auth/role-access';
import { ApiError, apiErrorCode, describeApiError } from '../../../../core/feedback/api-error';
import type { KitchenLightingLabels, KitchenSceneHandle } from '../../application/kitchen-visualization.ports';
import { OpenKitchenVisualization } from '../../application/open-kitchen-visualization';
import { KitchenPlayback } from '../../application/kitchen-playback';
import { LoadKitchenSchedule, type PlanSummary } from '../../application/load-kitchen-schedule';
import { MAX_SPEED, MIN_SPEED } from '../../domain/simulation-clock';
import { readinessNotices } from '../../domain/plan-playback';
import type { KitchenSchedule } from '../../domain/kitchen-schedule';
import type { PlanIssue, SceneCapabilities } from '../../domain/plan-contract.validator';
import { PlanTimeline } from '../../components/plan-timeline/plan-timeline';
import { PizzaInfoOverlay } from '../../components/pizza-info-overlay/pizza-info-overlay';
import { PendingPizzaFeed } from '../../application/pending-pizza-feed';
import { PendingPizzaPanel } from '../../components/pending-pizza-panel/pending-pizza-panel';
import type { PendingPizzaFeedState } from '../../models/pending-pizza.model';
import { ActivePlanService } from '../../services/active-plan.service';
import type { PizzaHover } from '../../models/pizza-hover-info.model';
import { KitchenConfigService } from '../../services/kitchen-config.service';
import { KitchenPlanService } from '../../services/kitchen-plan.service';
import { PendingPizzaService } from '../../services/pending-pizza.service';
import { KITCHEN_SCENE_FACTORY } from '../../rendering/scene/kitchen-scene.factory';

export type KitchenViewerState =
  | 'loading' | 'ready' | 'empty' | 'invalidLayout' | 'incompatiblePlan'
  | 'loadError' | 'error' | 'assetsError';

// VIS08: playback of the AI plan, or the labelled standalone simulation.
export type PlaybackMode = 'AI_PLAN' | 'STANDALONE';
export type PlanLoadState = 'idle' | 'loading' | 'ready' | 'blocked' | 'unavailable';

export interface PlaybackHud {
  t: number;
  clock: string;
  elapsed: string;
  speed: number;
  running: boolean;
  finished: boolean;
  pending: number;
  inFlight: number;
  completed: number;
  notices: Array<{ workItemId: string; label: string; remainingS: number }>;
}

const HUD_REFRESH_MS = 100;

@Component({
  selector: 'app-kitchen-viewer',
  standalone: true,
  imports: [RouterLink, TranslocoPipe, PlanTimeline, PizzaInfoOverlay, PendingPizzaPanel],
  templateUrl: './kitchen-viewer.html',
  styleUrl: './kitchen-viewer.scss',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class KitchenViewer implements AfterViewInit, OnDestroy {
  private readonly openVisualization = new OpenKitchenVisualization(
    inject(KitchenConfigService),
    inject(ActivePlanService),
    inject(KITCHEN_SCENE_FACTORY),
  );
  private readonly pendingPizzaFeed = new PendingPizzaFeed(inject(PendingPizzaService));
  private readonly planService = inject(KitchenPlanService);
  private readonly loadSchedule = new LoadKitchenSchedule(this.planService);
  private readonly transloco = inject(TranslocoService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly lightingDock = viewChild.required<ElementRef<HTMLElement>>('lightingDock');

  private scene: KitchenSceneHandle | null = null;
  private resizeObserver: ResizeObserver | null = null;
  // The latest request of each kind wins: a new one cancels the previous.
  private configSubscription: Subscription | null = null;
  private planSubscription: Subscription | null = null;
  private plansListSubscription: Subscription | null = null;
  private feedSubscription: Subscription | null = null;
  private latestLightingLabels: KitchenLightingLabels | null = null;
  private hudTimer: ReturnType<typeof setInterval> | null = null;

  readonly playback = new KitchenPlayback();

  readonly state = signal<KitchenViewerState>('loading');
  readonly loadError = signal<ApiError | null>(null);
  // WEB10: Active plans made for another kitchen revision than the active one.
  readonly blockedPlanIds = signal<string[]>([]);
  readonly pendingPizzas = signal<PendingPizzaFeedState>({ status: 'connecting', pizzas: [], lastUpdatedAt: null });

  readonly mode = signal<PlaybackMode>('AI_PLAN');
  readonly planLoad = signal<PlanLoadState>('idle');
  readonly planIssues = signal<PlanIssue[]>([]);
  readonly unavailableReason = signal<'NO_ACTIVE_PLAN' | 'LOAD_FAILED' | 'NO_ANIMATION' | null>(null);
  readonly blockedPlan = signal<PlanSummary | null>(null);
  readonly selectedPlanId = signal<string | null>(null);
  readonly planOptions = signal<PlanSummary[]>([]);
  // What the playback is playing, as of the last HUD refresh.
  readonly schedule = signal<KitchenSchedule | null>(null);
  readonly hud = signal<PlaybackHud | null>(null);
  readonly customSpeed = signal('10');
  // VIS11: the pizza under the cursor, for the information overlay.
  readonly hoveredPizza = signal<PizzaHover | null>(null);

  readonly speedPresets = [1, 2, 5, 10, 30];
  readonly minSpeed = MIN_SPEED;
  readonly maxSpeed = MAX_SPEED;

  readonly canConfigure = computed(() =>
    canAccessManagementPage(this.auth.user()?.roles, 'kitchen-config')
  );

  // Only Managers can choose other plans than the active one (BCK14).
  readonly isManager = computed(() => getManagementRoles(this.auth.user()?.roles).includes('manager'));

  readonly loadedPlan = computed(() => this.schedule()?.plan ?? null);

  // The loaded scene can animate the line (VIS08).
  readonly hudAvailable = signal(false);

  ngAfterViewInit(): void {
    this.transloco
      .selectTranslateObject<KitchenLightingLabels>('management.kitchen.lighting')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((labels) => {
        if (labels && typeof labels === 'object') {
          this.latestLightingLabels = labels;
          this.scene?.setLightingLabels?.(labels);
        }
      });

    this.load();
    this.watchPendingPizzas();
  }

  load(): void {
    this.configSubscription?.unsubscribe();
    this.disposeScene();
    this.state.set('loading');
    this.loadError.set(null);
    this.blockedPlanIds.set([]);

    this.configSubscription = this.openVisualization
      .execute(this.canvas().nativeElement, scene => this.attachScene(scene))
      .subscribe(result => {
        if (result.kind === 'loadError') {
          if (apiErrorCode(result.error) === 'KITCHEN_LAYOUT_INCOMPATIBLE') {
            this.state.set('invalidLayout');
            return;
          }
          console.error('Unable to load kitchen configuration.', result.error);
          this.loadError.set(describeApiError(result.error));
        } else if (result.kind === 'incompatiblePlan') {
          this.blockedPlanIds.set(result.planIds);
        } else if (result.kind === 'error' || result.kind === 'assetsError') {
          console.error('Unable to initialise the 3D kitchen viewer.', result.error);
          this.disposeScene();
        }

        this.state.set(result.kind);
        if (result.kind === 'ready') {
          this.startPlayback();
        }
      });
  }

  // WEB10: one feed for the life of the page, also when the scene is loaded again.
  private watchPendingPizzas(): void {
    this.feedSubscription?.unsubscribe();
    this.feedSubscription = this.pendingPizzaFeed.watch()
      .subscribe(state => this.pendingPizzas.set(state));
  }

  // ------------------------------------------------------------- playback

  selectMode(mode: PlaybackMode): void {
    if (mode === this.mode()) {
      return;
    }
    this.mode.set(mode);
    if (mode === 'STANDALONE') {
      this.startStandalone();
    } else {
      this.loadPlan();
    }
  }

  choosePlan(planId: string): void {
    this.selectedPlanId.set(planId === '' ? null : planId);
    this.loadPlan();
  }

  loadPlan(): void {
    const capabilities = this.resetPlayback();
    if (!capabilities) {
      return;
    }

    this.planLoad.set('loading');
    this.planSubscription = this.loadSchedule.execute(this.selectedPlanId(), capabilities).subscribe(result => {
      if (this.mode() !== 'AI_PLAN') {
        return;
      }
      if (result.kind === 'ready') {
        this.playback.loadPlan(result.schedule);
        this.planLoad.set('ready');
      } else if (result.kind === 'blocked') {
        this.planIssues.set(result.issues);
        this.blockedPlan.set(result.plan);
        this.planLoad.set('blocked');
      } else {
        if (result.error) {
          console.error('Unable to load the preparation plan.', result.error);
        }
        this.unavailableReason.set(result.reason);
        this.planLoad.set('unavailable');
      }
      this.refreshHud();
    });
  }

  play(): void {
    this.playback.play();
    this.refreshHud();
  }

  pause(): void {
    this.playback.pause();
    this.refreshHud();
  }

  restart(): void {
    this.playback.restart();
    this.refreshHud();
  }

  seekToNow(): void {
    this.playback.seekToNow();
    this.refreshHud();
  }

  setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed < MIN_SPEED || speed > MAX_SPEED) {
      return;
    }
    this.playback.setSpeed(speed);
    this.customSpeed.set(String(speed));
    this.refreshHud();
  }

  applyCustomSpeed(value: string): void {
    this.customSpeed.set(value);
    this.setSpeed(Number(value.replace(',', '.')));
  }

  addLocalPizza(): void {
    if (this.playback.addLocalPizza()) {
      this.refreshHud();
    }
  }

  // VIS08: "p" adds a random pizza to the standalone simulation.
  onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA');
    if (!typing && event.key.toLowerCase() === 'p' && this.mode() === 'STANDALONE') {
      this.addLocalPizza();
    }
  }

  issueKey(issue: PlanIssue): string {
    return `management.kitchen.playback.issues.${issue.code}`;
  }

  // The labelled local simulation, only on an explicit choice of the user.
  private startStandalone(): void {
    const capabilities = this.resetPlayback();
    if (!capabilities) {
      return;
    }
    this.playback.startStandalone(capabilities.ovenSlots, {
      line: this.transloco.translate('management.kitchen.playback.localLine'),
      oven: number => this.transloco.translate('management.kitchen.playback.localOven', { number }),
    });
    this.planLoad.set('ready');
    this.playback.play();
    this.refreshHud();
  }

  // Stops whatever was playing or loading; the scene's capabilities, or null
  // (shown as unavailable) when the scene cannot animate the line.
  private resetPlayback(): SceneCapabilities | null {
    this.planSubscription?.unsubscribe();
    this.playback.clear();
    this.planIssues.set([]);
    this.blockedPlan.set(null);
    this.unavailableReason.set(null);
    this.refreshHud();

    const capabilities = this.scene?.capabilities?.() ?? null;
    if (!capabilities) {
      this.planLoad.set('unavailable');
      this.unavailableReason.set('NO_ANIMATION');
    }
    return capabilities;
  }

  private startPlayback(): void {
    if (!this.scene?.attachPlayback) {
      return;
    }
    this.scene.attachPlayback(this.playback);
    this.hudAvailable.set(true);
    this.hudTimer ??= setInterval(() => this.refreshHud(), HUD_REFRESH_MS);
    if (this.isManager()) {
      this.plansListSubscription?.unsubscribe();
      this.plansListSubscription = this.planService.planSummaries().subscribe({
        next: plans => this.planOptions.set(plans.filter(plan => plan.status !== 'SUPERSEDED')),
        error: () => this.planOptions.set([]),
      });
    }
    if (this.mode() === 'AI_PLAN') {
      this.loadPlan();
    } else {
      this.startStandalone();
    }
  }

  private refreshHud(): void {
    const frame = this.playback.frame();
    const schedule = this.playback.schedule;
    if (schedule !== this.schedule()) {
      this.schedule.set(schedule);
    }
    if (!frame || !schedule) {
      this.hud.set(null);
      return;
    }

    const at = new Date(schedule.originMs + frame.t * 1000);
    this.hud.set({
      t: frame.t,
      clock: at.toLocaleTimeString(this.transloco.getActiveLang() === 'pt' ? 'pt-PT' : 'en-GB'),
      elapsed: formatElapsed(frame.t - frame.startS),
      speed: this.playback.clock.speed,
      running: this.playback.clock.isRunning,
      finished: frame.finished,
      pending: frame.pendingCount,
      inFlight: frame.inFlightCount,
      completed: frame.completedCount,
      notices: readinessNotices(frame).map(notice => ({
        workItemId: notice.pizza.workItemId,
        label: notice.pizza.name ? `${notice.pizza.name} · ${notice.pizza.workItemId}` : notice.pizza.workItemId,
        remainingS: notice.remainingS,
      })),
    });
  }

  // ---------------------------------------------------------------- scene

  private attachScene(scene: KitchenSceneHandle): void {
    this.scene = scene;

    if (this.latestLightingLabels) {
      scene.setLightingLabels?.(this.latestLightingLabels);
    }
    scene.mountLightingControls?.(this.lightingDock().nativeElement);
    scene.onPizzaHover?.(hover => this.hoveredPizza.set(hover));

    this.observeContainerSize();
  }

  ngOnDestroy(): void {
    this.feedSubscription?.unsubscribe();
    this.feedSubscription = null;

    this.configSubscription?.unsubscribe();
    this.configSubscription = null;
    this.planSubscription?.unsubscribe();
    this.plansListSubscription?.unsubscribe();
    if (this.hudTimer !== null) {
      clearInterval(this.hudTimer);
      this.hudTimer = null;
    }
    this.playback.clear();
    this.disposeScene();
  }

  private disposeScene(): void {
    this.hudAvailable.set(false);
    this.hoveredPizza.set(null);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.scene?.dispose();
    this.scene = null;
  }

  private observeContainerSize(): void {
    const element = this.container().nativeElement;

    const applySize = () => {
      this.scene?.resize(element.clientWidth, element.clientHeight);
    };

    applySize();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(applySize);
      this.resizeObserver.observe(element);
    }
  }
}

function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  return `${String(minutes).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
