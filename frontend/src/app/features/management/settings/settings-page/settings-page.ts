import { Component } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { AccountSettings } from '../../../auth/account-settings/account-settings';

// Settings of the signed-in staff member's own account: the same panel as the
// customer account area, inside the management layout.
@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [TranslocoPipe, AccountSettings],
  template: `
    <section class="management-page settings-page">
      <span class="eyebrow">{{ 'management.layout.portal' | transloco }}</span>

      <h1>{{ 'settings.title' | transloco }}</h1>

      <p class="intro">{{ 'settings.description' | transloco }}</p>

      <app-account-settings />
    </section>
  `,
  styles: `
    .settings-page {
      max-width: 860px;
    }
  `
})
export class SettingsPage {}
