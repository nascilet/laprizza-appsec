import { Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { FeedbackService } from '../../../core/feedback/feedback.service';

// WEB04: shows the shared success, error and information messages.
@Component({
  selector: 'app-feedback-outlet',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './feedback-outlet.html',
  styleUrl: './feedback-outlet.scss'
})
export class FeedbackOutlet {
  readonly feedback = inject(FeedbackService);
}
