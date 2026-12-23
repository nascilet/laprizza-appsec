import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { SharedResource } from '../../services/shared-resources.service';
import { RECENT_RESOURCES_LIMIT, RecentResources } from './recent-resources';

function resource(id: string, createdAt: string): SharedResource {
  return {
    resourceId: id,
    originalName: `${id}.pdf`,
    storedName: `${id}-stored.pdf`,
    category: 'manuals',
    mimeType: 'application/pdf',
    size: 1024,
    uploadedBy: 'admin',
    createdAt
  };
}

describe('RecentResources', () => {
  let fixture: ComponentFixture<RecentResources>;
  let component: RecentResources;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushList(body: SharedResource[]): void {
    httpMock.expectOne('/api/shared-resources').flush(body);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        RecentResources,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    httpMock = TestBed.inject(HttpTestingController);

    fixture = TestBed.createComponent(RecentResources);
    fixture.componentRef.setInput('viewAllPath', '/management/shared-resources');
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('should show only the most recent documents, newest first', () => {
    const resources = Array.from({ length: 7 }, (_, i) =>
      resource(`doc${i}`, `2026-11-0${i + 1}T10:00:00Z`)
    );

    flushList(resources);

    expect(component.resources()).toHaveLength(RECENT_RESOURCES_LIMIT);
    expect(component.resources()[0].resourceId).toBe('doc6');
    expect(element().querySelectorAll('.resource-list li')).toHaveLength(RECENT_RESOURCES_LIMIT);
  });

  it('should link to the full shared resources page', () => {
    flushList([]);

    const link = element().querySelector<HTMLAnchorElement>('.view-all');

    expect(link?.getAttribute('href')).toBe('/management/shared-resources');
  });

  it('should explain when there are no documents', () => {
    flushList([]);

    expect(element().textContent).toContain('sharedResources.recent.empty');
  });

  it('should show an error that can be retried without breaking the page', () => {
    httpMock
      .expectOne('/api/shared-resources')
      .flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();

    expect(element().querySelector('[role="alert"]')).not.toBeNull();

    element().querySelector<HTMLButtonElement>('.retry')!.click();
    flushList([resource('doc1', '2026-11-01T10:00:00Z')]);

    expect(component.errorKey()).toBe('');
    expect(component.resources()).toHaveLength(1);
  });

  it('should download a document under its original name', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:doc1');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('doc1.pdf');
      });
    flushList([resource('doc1', '2026-11-01T10:00:00Z')]);

    component.download(component.resources()[0]);
    httpMock.expectOne('/api/shared-resources/doc1').flush(new Blob(['pdf']));

    expect(click).toHaveBeenCalledOnce();
    expect(component.downloadingId()).toBeNull();
  });

  it('should report a failed download', () => {
    const error = vi.spyOn(TestBed.inject(FeedbackService), 'error');
    flushList([resource('doc1', '2026-11-01T10:00:00Z')]);

    component.download(component.resources()[0]);
    httpMock
      .expectOne('/api/shared-resources/doc1')
      .flush(new Blob(), { status: 500, statusText: 'Error' });

    expect(error).toHaveBeenCalledWith('sharedResources.downloadError', { name: 'doc1.pdf' });
    expect(component.downloadingId()).toBeNull();
  });
});
