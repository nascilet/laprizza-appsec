import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { map, Observable } from 'rxjs';

import type { PendingPizzaSource } from '../application/kitchen-visualization.ports';
import type { PendingPizza } from '../models/pending-pizza.model';

interface PreparationQueueItemDto {
  id: string;
  orderNumber: string;
  acceptanceSequence: number;
  pizza: { name: string; sizeName: string };
}

interface PreparationQueueResponseDto {
  items: PreparationQueueItemDto[];
  lastSequence: number | null;
}

@Injectable({ providedIn: 'root' })
export class PendingPizzaService implements PendingPizzaSource {
  private readonly http = inject(HttpClient);

  loadPending(): Observable<PendingPizza[]> {
    return this.http
      .get<PreparationQueueResponseDto>('/api/preparation-queue/items', { params: { status: 'PENDING' } })
      .pipe(map(response => response.items.map(toPendingPizza)));
  }
}

function toPendingPizza(item: PreparationQueueItemDto): PendingPizza {
  return {
    workItemId: item.id,
    orderNumber: item.orderNumber,
    name: item.pizza.name,
    sizeName: item.pizza.sizeName,
    acceptanceSequence: item.acceptanceSequence,
  };
}
