import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { map, Observable } from 'rxjs';

import type { ActivePlanSource } from '../application/kitchen-visualization.ports';
import type { ActivePlanReference, KitchenRevisionReference } from '../models/active-plan.model';

interface ActivePlanDto {
  id: string;
  kitchenConfiguration: KitchenRevisionReference;
}

@Injectable({
  providedIn: 'root'
})
export class ActivePlanService implements ActivePlanSource {

  private readonly http = inject(HttpClient);

  loadActive(): Observable<ActivePlanReference[]> {
    return this.http
      .get<ActivePlanDto[]>('/api/preparation-plans/active')
      .pipe(map(plans => plans.map(plan => ({
        planId: plan.id,
        kitchenConfiguration: {
          code: plan.kitchenConfiguration.code,
          revision: plan.kitchenConfiguration.revision,
        },
      }))));
  }
}
