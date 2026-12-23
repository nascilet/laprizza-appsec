'use strict';

const PlanningError = require('../errors/PlanningError');
const ValidationError = require('../errors/ValidationError');
const PlanningInputSnapshot = require('../../domain/preparationPlanning/PlanningInputSnapshot');
const PreparationPlan = require('../../domain/preparationPlanning/PreparationPlan');

// AI07 (ADR-0025): captures a planning input snapshot and asks the planning
// service to schedule it. BCK14 (ADR-0034): the validated result is stored as
// a Proposed plan, so that saving it later keeps exactly what the planning
// service returned. Orders, executions and stock are never changed.
//
// AI08: with a baseline (the previous result), the new snapshot holds the
// latest queue, execution state and blocking intervals, the planning service
// recalculates the unstarted work with the same methods and the result
// carries a revision comparing both plans over the same groups. Confirming
// and saving the revision, with actor and reason, belongs to BCK15.
class RequestPreparationScheduleService {
    constructor({ capturePlanningInputSnapshotService, planningService, planningInputSnapshotRepository, preparationPlanRepository, idGenerator }) {
        this.capturePlanningInputSnapshotService = capturePlanningInputSnapshotService;
        this.planningService = planningService;
        this.planningInputSnapshotRepository = planningInputSnapshotRepository;
        this.preparationPlanRepository = preparationPlanRepository;
        this.idGenerator = idGenerator;
    }

    // BCK15: revisionOf is the Active plan whose result is the baseline; it is
    // only set by RequestPlanRevisionService, never taken from a client.
    async execute({ horizonSeconds, algorithm, computationBudget = null, baseline = null, simulatedPizzas = [], revisionOf = null }) {
        if (baseline) {
            await this.#requireKnownBaseline(baseline);
        }

        const snapshot = await this.capturePlanningInputSnapshotService.execute({ horizonSeconds, simulatedPizzas });

        const result = await this.planningService.schedule({
            contractVersion: PlanningInputSnapshot.CONTRACT_VERSION,
            snapshotId: snapshot.id,
            algorithm: { id: algorithm.id, parameters: algorithm.parameters ?? {} },
            ...(computationBudget ? { computationBudget } : {}),
            ...(baseline ? { baseline } : {})
        });

        if (result.snapshotId !== snapshot.id) {
            throw new PlanningError(
                PlanningError.KINDS.CONTRACT_VIOLATION,
                'PLANNING_CONTRACT_VIOLATION',
                'O serviço de planeamento respondeu com um snapshot diferente do pedido.'
            );
        }

        if (baseline && !result.revision) {
            throw new PlanningError(
                PlanningError.KINDS.CONTRACT_VIOLATION,
                'PLANNING_CONTRACT_VIOLATION',
                'O serviço de planeamento não comparou o novo plano com o plano anterior.'
            );
        }

        const plan = await this.preparationPlanRepository.create(PreparationPlan.propose({
            id: PreparationPlan.idFrom(this.idGenerator.nextId()),
            snapshotId: snapshot.id,
            simulation: snapshot.simulation,
            result,
            now: new Date(),
            revisionOf
        }));

        return {
            planId: plan.id,
            version: plan.version,
            expiresAt: plan.expiresAt,
            status: 'PROPOSED',
            snapshotId: snapshot.id,
            simulation: snapshot.simulation,
            ...(baseline ? { baselineSnapshotId: baseline.snapshotId } : {}),
            ...(revisionOf ? { revisionOf } : {}),
            result
        };
    }

    // The previous plan must come from a snapshot this back end captured, so
    // a revision is always traceable to the inputs of both plans.
    async #requireKnownBaseline(baseline) {
        const snapshotId = typeof baseline.snapshotId === 'string' ? baseline.snapshotId : null;
        const known = snapshotId ? await this.planningInputSnapshotRepository.findById(snapshotId) : null;

        if (!known) {
            throw new ValidationError(
                'O plano anterior não corresponde a nenhum snapshot de planeamento conhecido.',
                [{
                    path: 'baseline.snapshotId',
                    code: 'BASELINE_SNAPSHOT_UNKNOWN',
                    message: 'O snapshot do plano anterior não existe.'
                }]
            );
        }
    }
}

module.exports = RequestPreparationScheduleService;
