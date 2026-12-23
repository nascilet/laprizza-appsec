import { Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslocoPipe } from '@jsverse/transloco';

import type { PendingPizzaFeedState } from '../../models/pending-pizza.model';

@Component({
  selector: 'app-pending-pizza-panel',
  standalone: true,
  imports: [DatePipe, TranslocoPipe],
  templateUrl: './pending-pizza-panel.html',
  styleUrl: './pending-pizza-panel.scss',
})
export class PendingPizzaPanel {
  readonly feed = input.required<PendingPizzaFeedState>();
}
