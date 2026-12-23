import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { AuthService } from '../../../../core/auth/auth.service';
import { getManagementRoles } from '../../../../core/auth/role-access';
import { describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { saveBlob } from '../../../../shared/files/save-file';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import {
  SharedResource,
  SharedResourceCategory,
  SharedResourcesService,
} from '../../services/shared-resources.service';

// Same limits as the back end (sharedResourceUpload.middleware.js), checked
// here first so an invalid file is explained before it is sent.
export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const ACCEPTED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.docx', '.xlsx'];

export const RESOURCE_CATEGORIES: readonly SharedResourceCategory[] = [
  'operational-documents',
  'project-reports',
  'manuals',
];

type CategoryFilter = SharedResourceCategory | 'all';

// SYS04: document library for every signed-in user. Everyone can consult and
// download; only Administrators add and delete documents. Shown both in the
// management area and in the customer account area.
@Component({
  selector: 'app-shared-resources-page',
  standalone: true,
  imports: [DatePipe, TranslocoPipe, Icon, LoadingIndicator],
  templateUrl: './shared-resources-page.html',
  styleUrl: './shared-resources-page.scss',
})
export class SharedResourcesPage implements OnInit {
  private readonly service = inject(SharedResourcesService);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);

  readonly categories = RESOURCE_CATEGORIES;
  readonly accept = ACCEPTED_EXTENSIONS.join(',');

  // The account area has its own (dark) colours.
  // Set by the route of the customer area, so it holds however the page is
  // reached (a link from the management portal, a reload).
  readonly isAccountContext = signal(inject(ActivatedRoute).snapshot.data['area'] === 'account');

  readonly isAdministrator = computed(() =>
    getManagementRoles(this.auth.user()?.roles).includes('administrator'),
  );

  readonly resources = signal<SharedResource[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');
  readonly categoryFilter = signal<CategoryFilter>('all');
  readonly downloadingId = signal<string | null>(null);
  readonly deletingId = signal<string | null>(null);

  // One upload card per category: which one is sending, and where an error belongs.
  readonly uploadingCategory = signal<SharedResourceCategory | null>(null);
  readonly uploadError = signal<{ category: SharedResourceCategory; key: string } | null>(null);

  readonly filteredResources = computed(() => {
    const category = this.categoryFilter();

    return category === 'all'
      ? this.resources()
      : this.resources().filter(resource => resource.category === category);
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadErrorKey.set('');

    this.service.getResources().subscribe({
      next: resources => {
        this.resources.set(
          [...resources].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
        this.loading.set(false);
      },
      error: error => {
        this.loadErrorKey.set(describeApiError(error).messageKey);
        this.loading.set(false);
      },
    });
  }

  clearFilter(): void {
    this.categoryFilter.set('all');
  }

  // ------------------------------------------------------------- upload

  // The file is sent as soon as it is chosen in the card of its category.
  uploadFile(event: Event, category: SharedResourceCategory): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    // Clear the input so choosing the same file again triggers a new attempt.
    input.value = '';

    if (!file || this.uploadingCategory()) {
      return;
    }

    const problem = this.validateFile(file);

    if (problem) {
      this.uploadError.set({ category, key: problem });
      return;
    }

    this.uploadingCategory.set(category);
    this.uploadError.set(null);

    this.service.uploadResource({ file, category }).subscribe({
      next: resource => {
        this.uploadingCategory.set(null);
        this.feedback.success('sharedResources.page.uploaded', { name: resource.originalName });
        this.load();
      },
      error: error => {
        const apiError = describeApiError(error);

        this.uploadingCategory.set(null);
        this.uploadError.set({
          category,
          key: apiError.kind === 'validation' ? 'sharedResources.page.uploadRejected' : apiError.messageKey,
        });
      },
    });
  }

  uploadErrorFor(category: SharedResourceCategory): string {
    const error = this.uploadError();

    return error?.category === category ? error.key : '';
  }

  // ------------------------------------------------------------- download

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

  // ------------------------------------------------------------- delete

  async delete(resource: SharedResource): Promise<void> {
    if (this.deletingId()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'sharedResources.page.deleteTitle',
      messageKey: 'sharedResources.page.deleteMessage',
      confirmKey: 'management.common.delete',
      params: { name: resource.originalName },
    });

    if (!confirmed) {
      return;
    }

    this.deletingId.set(resource.resourceId);

    this.service.deleteResource(resource.resourceId).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.feedback.success('sharedResources.page.deleted', { name: resource.originalName });
        this.load();
      },
      error: () => {
        this.deletingId.set(null);
        this.feedback.error('sharedResources.page.deleteError', { name: resource.originalName });
      },
    });
  }

  // ------------------------------------------------------------- helpers

  fileType(resource: SharedResource): string {
    const extension = resource.originalName.split('.').pop()?.toUpperCase();

    return extension && extension !== resource.originalName.toUpperCase() ? extension : 'FILE';
  }

  formatFileSize(size: number): string {
    if (size < 1024) {
      return `${size} B`;
    }

    if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  private validateFile(file: File): string {
    const extension = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;

    if (!ACCEPTED_EXTENSIONS.includes(extension)) {
      return 'sharedResources.page.invalidType';
    }

    if (file.size > MAX_FILE_SIZE) {
      return 'sharedResources.page.fileTooLarge';
    }

    return '';
  }
}
