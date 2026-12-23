import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { Icon } from '../../../../shared/ui/icon/icon';

// Table 1 (Administrator: account-related data-protection requests).
// The GDPR information itself lives in one place each: the public Privacy
// Notice (/privacy, GDP01–GDP02) and the internal breach procedure in the
// document library (GDP03, docs/user-stories/GDP/GDP03). This page explains
// how requests arrive and links to both, so the texts are not duplicated.
@Component({
  selector: 'app-privacy-requests-page',
  standalone: true,
  imports: [RouterLink, TranslocoPipe, Icon],
  templateUrl: './privacy-requests-page.html'
})
export class PrivacyRequestsPage {
  readonly contactEmail = 'privacidade@laprizza.pt';
}
