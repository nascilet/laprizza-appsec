import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

// Placeholder for customer pages that are in the navigation but not built yet.
// The route gives the title through data.titleKey.
@Component({
  selector: 'app-coming-soon-page',
  standalone: true,
  imports: [RouterLink, TranslocoPipe],
  template: `
    <section class="coming-soon" aria-labelledby="coming-soon-title">
      <span class="eyebrow">{{ 'comingSoon.eyebrow' | transloco }}</span>
      <h1 id="coming-soon-title">{{ titleKey | transloco }}</h1>
      <p>{{ 'comingSoon.description' | transloco }}</p>
      <a routerLink="/" fragment="menu">{{ 'home.exploreMenu' | transloco }} →</a>
    </section>
  `,
  styles: `
    :host {
      display: block;
      background: #f8f2e9;
      color: #2a1815;
    }

    .coming-soon {
      box-sizing: border-box;
      min-height: 60vh;
      padding: 100px 24px;
      text-align: center;
    }

    .eyebrow {
      color: var(--lp-accent);
      font-size: 12px;
      letter-spacing: 3px;
    }

    h1 {
      margin: 12px 0;
      font-family: var(--lp-font-heading);
      font-size: clamp(36px, 5vw, 64px);
      font-weight: 400;
    }

    p {
      color: #776b64;
    }

    a {
      display: inline-block;
      margin-top: 24px;
      padding: 12px 22px;
      border-radius: 999px;
      background: var(--lp-accent);
      color: #fff;
      text-decoration: none;
    }
  `
})
export class ComingSoonPage {
  readonly titleKey: string =
    inject(ActivatedRoute).snapshot.data['titleKey'] ?? 'comingSoon.eyebrow';
}
