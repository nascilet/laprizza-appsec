import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';

import { RequirementsResult } from '../planning/planning.service';

export interface ForecastEntry {
  date: string;
  productId: string;
  pizzaSizeCode: string | null;
  quantity: number;
}

export interface ForecastDraft {
  name: string;
  startDate: string;
  endDate: string;
  entries: ForecastEntry[];
  version?: number;
}

export interface ForecastSummary {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  version: number;
  entryCount: number;
}

export type ConsumptionForecast = ForecastDraft & Pick<ForecastSummary, 'id' | 'version'>;

interface ExecutionError {
  code: string;
  message: string;
  problems?: (string | { message: string })[];
}

export interface ExecutionSummary {
  id: string;
  forecastId: string;
  forecastName: string;
  forecastVersion: number;
  referenceDate: string;
  supplierScenario: { id: string; version: number } | null;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  simulated: boolean;
  error: ExecutionError | null;
  startedAt: string;
}

export interface ForecastExecution extends Omit<ExecutionSummary, 'supplierScenario'> {
  inputs: {
    forecast: ConsumptionForecast;
    stockSnapshot: { capturedAt: string; items: { productId: string; stockUnits: number }[] };
    bom: { capturedAt: string; version: string };
    supplierScenario: { id: string; name: string; version: number; simulated: boolean } | null;
  };
  result: RequirementsResult | null;
}

@Injectable({ providedIn: 'root' })
export class ConsumptionForecastService {
  private readonly http = inject(HttpClient);
  private readonly url = '/api/consumption-forecasts';
  private readonly executionsUrl = '/api/planning-executions';

  list() {
    return this.http.get<{ forecasts: ForecastSummary[] }>(this.url).pipe(map(data => data.forecasts));
  }

  get(id: string) {
    return this.http.get<ConsumptionForecast>(this.forecastUrl(id));
  }

  save(draft: ForecastDraft, id?: string) {
    return id
      ? this.http.put<ConsumptionForecast>(this.forecastUrl(id), draft)
      : this.http.post<ConsumptionForecast>(this.url, draft);
  }

  delete(id: string) {
    return this.http.delete<void>(this.forecastUrl(id));
  }

  execute(id: string, request: { referenceDate?: string; supplierScenarioId?: string }) {
    return this.http.post<ForecastExecution>(`${this.forecastUrl(id)}/executions`, request);
  }

  history() {
    return this.http.get<{ executions: ExecutionSummary[] }>(this.executionsUrl)
      .pipe(map(data => data.executions));
  }

  execution(id: string) {
    return this.http.get<ForecastExecution>(`${this.executionsUrl}/${encodeURIComponent(id)}`);
  }

  private forecastUrl(id: string) {
    return `${this.url}/${encodeURIComponent(id)}`;
  }
}
