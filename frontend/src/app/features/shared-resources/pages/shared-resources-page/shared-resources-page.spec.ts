import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/auth/auth.service';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { SharedResource } from '../../services/shared-resources.service';
import { MAX_FILE_SIZE, SharedResourcesPage } from './shared-resources-page';

const MANUAL: SharedResource = {
  resourceId: 'r1',
  originalName: 'oven-manual.pdf',
  storedName: 'r1.pdf',
  category: 'manuals',
  mimeType: 'application/pdf',
  size: 2048,
  uploadedBy: 'admin',
  createdAt: '2026-11-01T10:00:00Z'
};

const REPORT: SharedResource = {
  ...MANUAL,
  resourceId: 'r2',
  originalName: 'sprint-report.docx',
  category: 'project-reports',
  createdAt: '2026-11-10T10:00:00Z'
};

describe('SharedResourcesPage', () => {
  let fixture: ComponentFixture<SharedResourcesPage>;
  let page: SharedResourcesPage;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  function setUp(roles: string[], resources: SharedResource[] = [MANUAL, REPORT], area?: string): void {
    TestBed.configureTestingModule({
      imports: [
        SharedResourcesPage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: area ? { area } : {} } } },
        { provide: AuthService, useValue: { user: signal({ roles }) } }
      ]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SharedResourcesPage);
    page = fixture.componentInstance;
    fixture.detectChanges();

    flushList(resources);
  }

  function flushList(resources: SharedResource[]): void {
    httpMock.expectOne(req => req.method === 'GET' && req.url === '/api/shared-resources').flush(resources);
    fixture.detectChanges();
  }

  function file(name: string, size = 1024): File {
    const result = new File(['x'], name);
    Object.defineProperty(result, 'size', { value: size });
    return result;
  }

  function choose(selected: File, category: SharedResource['category'] = 'manuals'): HTMLInputElement {
    const input = { files: [selected], value: 'C:\\fakepath\\' + selected.name } as unknown as HTMLInputElement;
    page.uploadFile({ target: input } as unknown as Event, category);
    return input;
  }

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  describe('as a reader', () => {
    it('should list the documents, newest first, without the upload form or delete actions', () => {
      setUp(['Staff']);

      expect(page.resources().map(resource => resource.resourceId)).toEqual(['r2', 'r1']);
      expect(element().querySelectorAll('.document-card')).toHaveLength(2);
      expect(element().querySelector('.upload-card')).toBeNull();
      expect(element().querySelector('.document-actions .danger')).toBeNull();
    });

    it('should filter by category and explain an empty category', () => {
      setUp(['Customer'], [MANUAL]);

      page.categoryFilter.set('project-reports');
      fixture.detectChanges();

      expect(element().textContent).toContain('sharedResources.page.emptyFiltered');

      page.clearFilter();
      fixture.detectChanges();

      expect(element().querySelectorAll('.document-card')).toHaveLength(1);
    });

    it('should show a retryable error when the list cannot be loaded', () => {
      setUp(['Staff'], []);

      page.load();
      httpMock.expectOne('/api/shared-resources').flush(null, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();

      expect(page.loadErrorKey()).toBe('feedback.errors.server');
      expect(element().querySelector('[role="alert"]')).not.toBeNull();
    });
  });

  describe('as an administrator', () => {
    it('should show one upload card per category', () => {
      setUp(['Administrator']);

      expect(element().querySelectorAll('.upload-card')).toHaveLength(3);
    });

    it('should reject a file of a type the back end does not accept, before sending it', () => {
      setUp(['Administrator']);

      choose(file('script.exe'));

      expect(page.uploadErrorFor('manuals')).toBe('sharedResources.page.invalidType');
      expect(page.uploadErrorFor('project-reports')).toBe('');
      httpMock.expectNone(req => req.method === 'POST');
    });

    it('should reject a file larger than 10 MB, before sending it', () => {
      setUp(['Administrator']);

      choose(file('big.pdf', MAX_FILE_SIZE + 1));

      expect(page.uploadErrorFor('manuals')).toBe('sharedResources.page.fileTooLarge');
      httpMock.expectNone(req => req.method === 'POST');
    });

    it('should upload a valid file to its category, confirm it and refresh the list', () => {
      setUp(['Administrator']);
      const success = vi.spyOn(TestBed.inject(FeedbackService), 'success');

      const input = choose(file('fryer.pdf'), 'operational-documents');

      expect(input.value).toBe('');
      expect(page.uploadingCategory()).toBe('operational-documents');

      const request = httpMock.expectOne(req => req.method === 'POST');
      expect((request.request.body as FormData).get('category')).toBe('operational-documents');
      request.flush({ ...MANUAL, resourceId: 'r3', originalName: 'fryer.pdf' });

      expect(success).toHaveBeenCalledWith('sharedResources.page.uploaded', { name: 'fryer.pdf' });
      expect(page.uploadingCategory()).toBeNull();
      flushList([MANUAL, REPORT]);
    });

    it('should explain in the card when the back end rejects the file', () => {
      setUp(['Administrator']);

      choose(file('broken.docx'), 'project-reports');
      httpMock.expectOne(req => req.method === 'POST').flush(null, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();

      expect(page.uploadErrorFor('project-reports')).toBe('sharedResources.page.uploadRejected');
      expect(page.uploadingCategory()).toBeNull();
      expect(element().querySelector('.upload-card [role="alert"]')).not.toBeNull();
    });

    it('should delete a document only after confirmation', async () => {
      setUp(['Administrator']);
      const confirm = vi.spyOn(TestBed.inject(ConfirmService), 'confirm');

      confirm.mockResolvedValue(false);
      await page.delete(MANUAL);
      httpMock.expectNone(req => req.method === 'DELETE');

      confirm.mockResolvedValue(true);
      await page.delete(MANUAL);
      httpMock.expectOne(req => req.method === 'DELETE' && req.url === '/api/shared-resources/r1').flush({});

      flushList([REPORT]);
      expect(page.resources()).toEqual([REPORT]);
    });
  });

  it('takes the look of the customer area when its route says so, however it is reached', () => {
    setUp(['Customer'], [MANUAL], 'account');

    expect(element().querySelector('.document-library')?.classList).toContain('account-context');
  });

  it('keeps the management look elsewhere', () => {
    setUp(['Manager'], [MANUAL]);

    expect(element().querySelector('.document-library')?.classList).not.toContain('account-context');
  });
});
