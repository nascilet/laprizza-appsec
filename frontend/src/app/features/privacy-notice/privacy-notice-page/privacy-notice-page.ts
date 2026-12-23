import { Component } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

interface NoticeSection {
  key: string;
  paragraphs: number;
}

// Sections of the notice and how many paragraphs each one has in the
// translation files (privacyNotice.sections.<key>.p1..pN).
export const NOTICE_SECTIONS: readonly NoticeSection[] = [
  { key: 'intro', paragraphs: 3 },
  { key: 'controller', paragraphs: 3 },
  { key: 'data', paragraphs: 5 },
  { key: 'purposes', paragraphs: 4 },
  { key: 'health', paragraphs: 3 },
  { key: 'recipients', paragraphs: 3 },
  { key: 'retention', paragraphs: 3 },
  { key: 'security', paragraphs: 3 },
  { key: 'rights', paragraphs: 3 },
  { key: 'complaint', paragraphs: 1 },
  { key: 'storage', paragraphs: 2 },
  { key: 'changes', paragraphs: 1 },
];

// GDP01 / GDP02 and Table 1: the public privacy notice, readable by every
// visitor (Guest included) and linked from the footer, the registration form
// and the account privacy page.
@Component({
  selector: 'app-privacy-notice-page',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './privacy-notice-page.html',
  styleUrl: './privacy-notice-page.scss',
})
export class PrivacyNoticePage {
  readonly sections = NOTICE_SECTIONS.map(section => ({
    ...section,
    paragraphKeys: Array.from(
      { length: section.paragraphs },
      (_, index) => `privacyNotice.sections.${section.key}.p${index + 1}`
    ),
  }));

  // In-page links that work with the SPA's base URL (no router involved).
  scrollTo(event: Event, key: string): void {
    event.preventDefault();

    const target = document.getElementById(`notice-${key}`);

    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
  }
}
