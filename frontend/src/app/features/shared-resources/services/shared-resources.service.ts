import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** Categories of the document library (SYS04). */
export type SharedResourceCategory =
  | 'operational-documents'
  | 'project-reports'
  | 'manuals';

/** A document of the library. */
export interface SharedResource {
  resourceId: string;
  originalName: string;
  storedName: string;
  category: SharedResourceCategory;
  mimeType: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
}

/** What is needed to add a document. */
export interface UploadSharedResource {
  file: File;
  category: SharedResourceCategory;
}

@Injectable({
  providedIn: 'root',
})
export class SharedResourcesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/shared-resources';

  /**
   * Lists every document.
   */
  getResources(): Observable<SharedResource[]> {
    return this.http.get<SharedResource[]>(this.apiUrl, {
      withCredentials: true,
    });
  }

  /**
   * Downloads a document by its identifier.
   */
  downloadResource(id: string): Observable<Blob> {
    return this.http.get(
      `${this.apiUrl}/${encodeURIComponent(id)}`,
      {
        withCredentials: true,
        responseType: 'blob',
      },
    );
  }

  /**
   * Adds a document (Administrator only).
   */
  uploadResource(
    data: UploadSharedResource,
  ): Observable<SharedResource> {
    const formData = new FormData();

    formData.append('file', data.file);
    formData.append('category', data.category);

    return this.http.post<SharedResource>(
      this.apiUrl,
      formData,
      {
        withCredentials: true,
      },
    );
  }

  /**
   * Deletes a document by its identifier (Administrator only).
   */
  deleteResource(id: string): Observable<unknown> {
    return this.http.delete(
      `${this.apiUrl}/${encodeURIComponent(id)}`,
      {
        withCredentials: true,
      },
    );
  }
}
