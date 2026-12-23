import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { catchError, map, Observable, of, throwError } from 'rxjs';

import type { KitchenLayoutSource, KitchenLayoutVersion } from '../application/kitchen-visualization.ports';
import type { KitchenRevision } from '../../preparation-planning/models/planning-contract.model';

import { KitchenConfigurationRecord } from '../models/kitchen-config.model';

@Injectable({
  providedIn: 'root'
})
export class KitchenConfigService implements KitchenLayoutSource {

  private readonly http = inject(HttpClient);

  loadActive(): Observable<KitchenLayoutVersion | null> {
    return this.loadVersion('/api/kitchen-configurations/active');
  }

  loadRevision(code: string, revision: number): Observable<KitchenLayoutVersion | null> {
    return this.loadVersion(
      `/api/kitchen-configurations/${encodeURIComponent(code)}/revisions/${revision}`
    );
  }

  private loadVersion(url: string): Observable<KitchenLayoutVersion | null> {
    return this.http
      .get<KitchenConfigurationRecord>(url)
      .pipe(
        map(response => ({
          code: response.code,
          revision: response.revision,
          layout: response.content,
        })),
        catchError(error => error instanceof HttpErrorResponse && error.status === 404
          ? of(null)
          : throwError(() => error)),
      );
  }

  // WEB11: code and revision of the active configuration, to tell whether a
  // plan was made for the kitchen that is active now.
  loadActiveRevision(): Observable<KitchenRevision | null> {

    return this.http
      .get<KitchenConfigurationRecord & { revision?: number }>(
        '/api/kitchen-configurations/active'
      )
      .pipe(
        map(response => Number.isInteger(response.revision)
          ? { code: response.code, revision: response.revision as number }
          : null),
        catchError(error => error instanceof HttpErrorResponse && error.status === 404
          ? of(null)
          : throwError(() => error)),
      );
  }

}
