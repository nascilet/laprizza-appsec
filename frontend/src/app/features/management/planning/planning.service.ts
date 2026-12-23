import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

export interface CalculationInfo {
  id: string;
  type: 'BOM' | 'REQUIREMENTS';
  executedAt: string;
  simulation?: boolean;
  source?: 'ACTUAL' | 'SIMULATED';
  snapshotId?: string | null;
  scenarioId?: string | null;
  orderIds?: string[] | null;
  forecastId?: string;
  referenceDate?: string;
}

export interface PlanningWarning {
  code?: string;
  message: string;
}

// AI01: required = withdrawn + produced + replenishment (abstract stock units).
// `produced` is the part of an internally produced aggregate that is not in
// stock and was expanded into its ingredients, so nothing is counted twice.
export interface BomItem {
  itemId: string;
  name?: string | null;
  required?: number;
  available?: number;
  withdrawn?: number;
  produced?: number;
  remaining?: number;
  replenishment?: number;
  unit?: string;
}

export interface BomResult {
  calculation: CalculationInfo;
  orders: unknown[];
  items: BomItem[];
  warnings: PlanningWarning[];
}

export type BomMode = 'SIMULATION' | 'OPERATIONAL';

export interface BomOrderLine {
  productId: string;
  pizzaSizeCode: string;
  quantity: number;
}

// Actual orders (OPERATIONAL) are BCK12 order numbers: their pizzas come from the order.
export interface BomOrder {
  orderId?: string;
  items?: BomOrderLine[];
}

export interface BomCalculationSummary {
  id: string;
  mode: BomMode;
  simulated: boolean;
  orders: { orderId: string; pizzas: number }[];
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  error: { code: string; message: string; problems?: (string | { message: string })[] } | null;
  needsReplenishment: boolean;
  consumptionConfirmedAt: string | null;
  startedAt: string;
}

export interface BomCalculation extends Omit<BomCalculationSummary, 'orders'> {
  orders: { orderId: string; items: BomOrderLine[] }[];
  inputs: {
    source: 'ACTUAL' | 'SIMULATED';
    stockSnapshot: { capturedAt: string; items: { productId: string; stockUnits: number }[] };
    bom: { version: string; capturedAt: string };
  };
  result: BomResult | null;
  consumption: { confirmedAt: string; withdrawals: { productId: string; quantity: number }[] } | null;
}

export interface BomDemoScenario {
  id: string;
  name: string;
  description: string;
  orderIds: string[];
}

export interface ItemQuantity {
  itemId: string;
  quantity: number;
}

export interface Shortage extends ItemQuantity {
  date: string;
  reason?: string;
  earliestDelivery?: string;
}

export interface PlanningDay {
  date: string;
  requests: ItemQuantity[];
  delivered: ItemQuantity[];
  withdrawals: ItemQuantity[];
  shortages: ItemQuantity[];
  remainingStock: ItemQuantity[];
}

export interface PurchaseProposal {
  date: string;
  itemId: string;
  quantity: number;
  supplierId: string;
  packages: number;
  packageSize: number;
  packagePrice: number;
  totalCost: number;
  orderDate: string;
  deliveryDate: string;
  status: 'on_time' | 'capacity_unconfirmed';
  // false: the supplier stated no limit, so the quantity has to be confirmed.
  capacityConfirmed?: boolean;
}

export interface RequirementsResult {
  calculation: CalculationInfo;
  referenceDate: string;
  days: PlanningDay[];
  shortages: Shortage[];
  shortageDiagnostics: Shortage[];
  // AI02 results stored before these fields existed do not have them.
  planStatus?: 'COMPLETE' | 'NEEDS_CONFIRMATION' | 'INCOMPLETE';
  snapshotId?: string;
  source?: 'ACTUAL' | 'SIMULATED';
  warnings?: PlanningWarning[];
  unknownCapacityItems: string[];
  capacityConfirmationRequired: boolean;
  purchaseProposals: PurchaseProposal[];
  totalPurchaseCost: number;
  simulation: boolean;
}

// AI05 REST API: /api/planning/calculations (Manager only). The back end
// forwards the request to the AI planning service. Calculations never change
// stored stock nor create purchase orders.
@Injectable({
  providedIn: 'root'
})
export class PlanningService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/planning/calculations';

  // Demonstration scenarios (simulated, reproducible inputs).
  bom(request: { scenarioId?: string; orderIds?: string[] }): Observable<BomResult> {
    return this.http.post<BomResult>(`${this.baseUrl}/bom`, request);
  }

  // AI01 on the actual catalogue: /api/bom-calculations.
  createBomCalculation(request: { mode: BomMode; orders: BomOrder[] }): Observable<BomCalculation> {
    return this.http.post<BomCalculation>('/api/bom-calculations', request);
  }

  bomCalculations(): Observable<BomCalculationSummary[]> {
    return this.http
      .get<{ calculations: BomCalculationSummary[] }>('/api/bom-calculations')
      .pipe(map(response => response.calculations));
  }

  bomCalculation(id: string): Observable<BomCalculation> {
    return this.http.get<BomCalculation>(`/api/bom-calculations/${encodeURIComponent(id)}`);
  }

  confirmBomConsumption(id: string): Observable<BomCalculation> {
    return this.http.post<BomCalculation>(`/api/bom-calculations/${encodeURIComponent(id)}/consumption`, {});
  }

  bomDemoScenarios(): Observable<BomDemoScenario[]> {
    return this.http
      .get<{ scenarios: BomDemoScenario[] }>('/api/bom-calculations/demo-scenarios')
      .pipe(map(response => response.scenarios));
  }

  requirements(request: { forecastId: string; referenceDate?: string }): Observable<RequirementsResult> {
    return this.http.post<RequirementsResult>(`${this.baseUrl}/requirements`, request);
  }
}

// AI05: distinguishes invalid input, missing information and an unavailable
// service, so the page can explain what happened.
export function planningErrorKey(code: string | null, status: number): string {
  switch (code) {
    case 'BOM_SCENARIO_NOT_FOUND':
      return 'management.bom.scenarioNotFound';
    case 'ORDER_NOT_FOUND':
      return 'management.bom.orderNotFound';
    case 'FORECAST_NOT_FOUND':
      return 'management.planning.errors.forecastNotFound';
    case 'MISSING_INFORMATION':
    case 'INVALID_BACKEND_DATA':
    case 'INCONSISTENT_SNAPSHOT':
      return 'management.planning.errors.missingInformation';
    case 'NOT_CONFIGURED':
    case 'BACKEND_UNAVAILABLE':
      return 'management.planning.errors.unavailable';
  }

  if (status === 400) {
    return 'management.planning.errors.invalidInput';
  }

  if (status === 422) {
    return 'management.planning.errors.missingInformation';
  }

  if (status === 0 || status === 502 || status === 503 || status === 504) {
    return 'management.planning.errors.unavailable';
  }

  return 'feedback.errors.server';
}
