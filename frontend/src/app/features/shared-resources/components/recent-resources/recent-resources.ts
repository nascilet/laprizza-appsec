import { DatePipe } from '@angular/common';
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { describeApiError } from '../../../../core/feedback/api-error';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { saveBlob } from '../../../../shared/files/save-file';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import {
  SharedResource,
  SharedResourcesService,
} from '../../services/shared-resources.service';

export const RECENT_RESOURCES_LIMIT = 5;

// SYS04: the latest shared documents, ready to download from the dashboard.
// Read only: uploading and deleting stay on the shared resources page,
// reached through "view all". Loads on its own, so a failure here does not
// affect the rest of the dashboard.
@Component({
  selector: 'app-recent-resources',
  standalone: true,
  imports: [DatePipe, RouterLink, TranslocoPipe, Icon, LoadingIndicator],
  templateUrl: './recent-resources.html',
  styleUrl: './recent-resources.scss',
})
export class RecentResources implements OnInit {
  private readonly service = inject(SharedResourcesService);
  private readonly feedback = inject(FeedbackService);

  // Link to the full shared resources page of the current area.
  readonly viewAllPath = input.required<string>();

  readonly resources = signal<SharedResource[]>([]);
  readonly loading = signal(false);
  readonly errorKey = signal('');
  readonly downloadingId = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorKey.set('');

    this.service.getResources().subscribe({
      next: resources => {
        this.resources.set(
          [...resources]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, RECENT_RESOURCES_LIMIT)
        );
        this.loading.set(false);
      },
      error: error => {
        this.errorKey.set(describeApiError(error).messageKey);
        this.loading.set(false);
      },
    });
  }

  download(resource: SharedResource): void {
    if (this.downloadingId()) {
      return;
    }

    this.downloadingId.set(resource.resourceId);

    this.service.downloadResource(resource.resourceId).subscribe({
      next: blob => {
        saveBlob(resource.originalName, blob);
        this.downloadingId.set(null);
      },
      error: () => {
        this.feedback.error('sharedResources.downloadError', { name: resource.originalName });
        this.downloadingId.set(null);
      },
    });
  }
}
