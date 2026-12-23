import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  PlanningInputSnapshot,
  PlanStatus,
  PlanSummary,
  ScheduleProposal,
  ScheduleRequest,
  StoredPlan
} from '../models/planning-contract.model';

// WEB11: planning data from the back end. The SPA never calls the planning
// service directly and never holds its token (ADR-0033, ADR-0036).
@Injectable({ providedIn: 'root' })
export class PreparationPlanningService {
  private readonly http = inject(HttpClient);

  // AI07/BCK14: captures a snapshot, asks the planning service and stores
  // the result as a Proposed plan. Nothing operational is created.
  requestSchedule(request: ScheduleRequest): Observable<ScheduleProposal> {
    return this.http.post<ScheduleProposal>('/api/planning/schedules', request);
  }

  listPlans(filter: { status?: PlanStatus; limit?: number } = {}): Observable<PlanSummary[]> {
    let params = new HttpParams();
    if (filter.status) params = params.set('status', filter.status);
    if (filter.limit) params = params.set('limit', filter.limit);

    return this.http.get<PlanSummary[]>('/api/preparation-plans', { params });
  }

  getPlan(planId: string): Observable<StoredPlan> {
    return this.http.get<StoredPlan>(`/api/preparation-plans/${encodeURIComponent(planId)}`);
  }

  getInputs(planId: string): Observable<PlanningInputSnapshot> {
    return this.http.get<PlanningInputSnapshot>(`/api/preparation-plans/${encodeURIComponent(planId)}/inputs`);
  }
}
