import { Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { scheduleEndS, scheduleStartS, type KitchenSchedule } from '../../domain/kitchen-schedule';

const WIDTH = 1000;
const LABEL = 150;
const ROW = 26;

interface TimelineBar {
  x: number;
  width: number;
  label: string;
  title: string;
  kind: 'ASSEMBLY' | 'COOKING';
}

interface TimelineRow {
  key: string;
  label: string;
  y: number;
  bars: TimelineBar[];
}

/**
 * VIS08: the plan as a timeline linked to the 3D animation — one row per
 * assembly employee and per oven slot, with the activities the AI assigned
 * to it, and the playhead at the instant of the shared simulation clock.
 */
@Component({
  selector: 'app-plan-timeline',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './plan-timeline.html',
  styleUrl: './plan-timeline.scss',
})
export class PlanTimeline {
  readonly schedule = input.required<KitchenSchedule>();
  readonly t = input.required<number>();

  protected readonly width = WIDTH;
  protected readonly labelWidth = LABEL;
  protected readonly rowHeight = ROW;

  private readonly span = computed(() => {
    const schedule = this.schedule();
    const start = scheduleStartS(schedule);
    const end = scheduleEndS(schedule);
    return { start, length: Math.max(1, end - start) };
  });

  protected readonly rows = computed<TimelineRow[]>(() => {
    const schedule = this.schedule();
    const { start, length } = this.span();
    const scale = (WIDTH - LABEL - 8) / length;
    const rows: TimelineRow[] = [];

    const bar = (activity: KitchenSchedule['activities'][number]): TimelineBar => ({
      x: LABEL + (activity.startS - start) * scale,
      width: Math.max(2, (activity.endS - activity.startS) * scale),
      label: activity.workItemId.replace(/^.*?-(\d+-\d+)$/, '$1'),
      title: `${activity.workItemId} · ${activity.activity} · ${activity.startS}s → ${activity.endS}s`,
      kind: activity.activity,
    });

    for (const resource of schedule.resources) {
      const lanes = resource.type === 'OVEN' ? resource.capacity : 1;
      for (let lane = 1; lane <= lanes; lane++) {
        const activities = schedule.activities.filter(activity =>
          activity.resourceId === resource.id && (resource.type !== 'OVEN' || activity.slot === lane));
        rows.push({
          key: `${resource.id}#${lane}`,
          label: resource.type === 'OVEN' ? `${resource.name} · ${lane}` : resource.name,
          y: rows.length * ROW,
          bars: activities.map(bar),
        });
      }
    }
    return rows;
  });

  protected readonly height = computed(() => Math.max(ROW, this.rows().length * ROW));

  protected readonly playheadX = computed(() => {
    const { start, length } = this.span();
    const ratio = Math.min(1, Math.max(0, (this.t() - start) / length));
    return LABEL + ratio * (WIDTH - LABEL - 8);
  });
}
