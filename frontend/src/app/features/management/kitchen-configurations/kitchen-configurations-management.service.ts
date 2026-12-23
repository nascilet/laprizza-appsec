import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import {
  KitchenConfiguration,
  KitchenConfigurationRecord
} from '../../kitchen/models/kitchen-config.model';

export type { KitchenConfigurationRecord } from '../../kitchen/models/kitchen-config.model';

@Injectable({
  providedIn: 'root'
})
export class KitchenConfigurationsManagementService {

  private readonly http = inject(HttpClient);

  getAll(): Observable<KitchenConfigurationRecord[]> {
    return this.http.get<KitchenConfigurationRecord[]>(
      '/api/kitchen-configurations'
    );
  }

  createConfiguration(name: string, content: unknown): Observable<KitchenConfigurationRecord> {
    return this.http.post<KitchenConfigurationRecord>(
      '/api/kitchen-configurations',
      { name, content }
    );
  }

  importConfiguration(configuration: unknown): Observable<unknown> {
    return this.http.post<unknown>(
      '/api/kitchen-configurations/import',
      { content: configuration }
    );
  }

  activateConfiguration(id: string): Observable<unknown> {
    return this.http.patch<unknown>(
      `/api/kitchen-configurations/${id}/activate`,
      {}
    );
  }

  updateConfiguration(
    id: string,
    name: string,
    content: KitchenConfiguration
  ): Observable<KitchenConfigurationRecord> {
    return this.http.put<KitchenConfigurationRecord>(
      `/api/kitchen-configurations/${id}`,
      {
        name,
        content
      }
    );
  }

  deleteConfiguration(id: string): Observable<unknown> {
    return this.http.delete<unknown>(
      `/api/kitchen-configurations/${id}`
    );
  }

  getById(id: string): Observable<KitchenConfigurationRecord> {
    return this.http.get<KitchenConfigurationRecord>(
      `/api/kitchen-configurations/${id}`
    );
  }
}
