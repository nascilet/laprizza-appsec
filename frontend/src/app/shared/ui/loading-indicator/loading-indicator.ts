import { Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

// WEB04: shown while information is loaded or an operation is processed.
@Component({
  selector: 'app-loading-indicator',
  standalone: true,
  imports: [TranslocoPipe],
  template: `
    <div class="loading" role="status">
      <span class="spinner" aria-hidden="true"></span>
      <span>{{ labelKey() | transloco }}</span>
    </div>
  `,
  styles: `
    .loading {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 16px 0;
      color: var(--lp-muted);
      font-size: 13px;
    }

    .spinner {
      width: 16px;
      height: 16px;
      border: 2px solid var(--lp-border);
      border-top-color: var(--lp-accent);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .spinner {
        animation: none;
      }
    }
  `
})
export class LoadingIndicator {
  readonly labelKey = input('feedback.loading');
}
