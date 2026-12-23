// WEB11: types of the planning contract laprizza.preparation-planning/v1
// (ADR-0025, docs/contracts/preparation-planning-v1.schema.json). The SPA
// reads these values as they are; it never recalculates them.

export const PLANNING_CONTRACT_VERSION = 'laprizza.preparation-planning/v1';

export type PlanActivityKind = 'ASSEMBLY' | 'COOKING';

export interface KitchenRevision {
  code: string;
  revision: number;
}

export interface PlanActivity {
  activityId: string;
  workItemId: string;
  groupId: string;
  activity: PlanActivityKind;
  resourceId: string;
  slot: number | null;
  // Seconds from the plan origin; overlapping intervals are parallel work.
  startOffsetS: number;
  endOffsetS: number;
  durationS: number;
  dependsOn: string[];
  fixed: boolean;
}

export interface TableMetrics {
  groupId: string;
  markerCode: string | null;
  pizzaCount: number;
  confirmedOffsetS: number;
  firstReadyOffsetS: number | null;
  lastReadyOffsetS: number | null;
  waitingS: number | null;
  readinessGapS: number | null;
  completesAfterHorizon: boolean;
}

export interface PlanObjectives {
  // Lexicographic order: the first objective decides, the next breaks ties.
  priority: string[];
  totalTableWaitingS: number;
  totalReadinessGapS: number;
  makespanS?: number;
  [objective: string]: number | string[] | undefined;
}

export interface PlanDiagnostic {
  code: string;
  severity: 'INFO' | 'WARNING' | 'ERROR' | string;
  message: string;
  resourceId?: string;
  workItemId?: string;
  groupId?: string;
}

export interface PlanAlgorithm {
  id: string;
  parameters: Record<string, unknown>;
  computationBudget?: { maxMillis?: number; maxItems?: number } | null;
  runtimeMs?: number;
  searchSpace?: {
    description?: string;
    sequencesTotal?: number;
    sequencesEvaluated?: number;
    complete?: boolean;
  } | null;
  optimality?: string;
}

export interface ScheduleResult {
  contractVersion: string;
  snapshotId: string;
  simulation: boolean;
  planOrigin: string;
  timeUnit: string;
  kitchenConfiguration: KitchenRevision;
  timingRulesVersion: string;
  algorithm: PlanAlgorithm;
  feasible: boolean;
  dispatchSequence: string[];
  activities: PlanActivity[];
  tables: TableMetrics[];
  objectives: PlanObjectives;
  diagnostics: PlanDiagnostic[];
  blockedWorkItems: Array<{ workItemId: string; reason?: string; [key: string]: unknown }>;
  revision?: Record<string, unknown>;
}

export interface PlanningResource {
  id: string;
  type: 'ASSEMBLY_EMPLOYEE' | 'OVEN' | string;
  capacity: number;
}

export interface BlockingInterval {
  changeId?: string;
  resourceId: string;
  unavailableSlots?: number;
  startOffsetS: number;
  endOffsetS: number;
  reason?: string;
}

export interface PlanningWorkItem {
  workItemId: string;
  acceptanceSequence?: number;
  releaseOffsetS: number;
  status: string;
  pizza: {
    kind: string;
    name?: string | null;
    pizzaSizeCode: string;
    doughUnits: number;
    components?: Array<{ productId?: string; pizzaComponentTypeCode: string; isAggregate?: boolean }>;
  };
  execution?: Record<string, unknown> | null;
}

export interface PlanningGroup {
  groupId: string;
  kind: string;
  markerCode: string | null;
  markerAssignment?: string;
  clientKind?: string;
  simulation: boolean;
  confirmedAt: string;
  confirmedOffsetS: number;
  workItems: PlanningWorkItem[];
}

export interface PlanningInputSnapshot {
  contractVersion: string;
  snapshotId: string;
  capturedAt: string;
  planOrigin: string;
  timeUnit: string;
  horizon: { fromOffsetS: number; toOffsetS: number };
  simulation: boolean;
  kitchenConfiguration: KitchenRevision;
  resources: PlanningResource[];
  blockingIntervals: BlockingInterval[];
  timingRules: { version: string; [key: string]: unknown };
  groups: PlanningGroup[];
}

// AI07/BCK14: POST /api/planning/schedules
export interface SimulatedPizzaRequest {
  kind: string;
  productId: string;
  pizzaSizeCode: string;
  quantity?: number;
}

export interface ScheduleRequest {
  horizonSeconds: number;
  algorithm: { id: string; parameters?: Record<string, unknown> };
  computationBudget?: { maxMillis: number; maxItems?: number };
  simulatedPizzas?: SimulatedPizzaRequest[];
}

export type PlanStatus = 'PROPOSED' | 'SAVED' | 'ACTIVE' | 'SUPERSEDED';

export interface ScheduleProposal {
  planId: string;
  version: number;
  expiresAt: string;
  status: PlanStatus;
  snapshotId: string;
  simulation: boolean;
  revisionOf?: string;
  result: ScheduleResult;
}

export interface PlanSummary {
  id: string;
  status: PlanStatus;
  version: number;
  snapshotId: string;
  simulation: boolean;
  kitchenConfiguration: KitchenRevision;
  timingRulesVersion: string;
  algorithm: PlanAlgorithm;
  feasible: boolean;
  proposedAt: string;
  activatedAt?: string | null;
}

export interface StoredPlan extends PlanSummary {
  result: ScheduleResult;
}
