import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

export interface HealthResponse {
  status: string;
  message: string;
}

@Injectable({
  providedIn: 'root',
})
export class Health {
  private readonly http = inject(HttpClient);

  check() {
    return this.http.get<HealthResponse>('/api/health');
  }
}
