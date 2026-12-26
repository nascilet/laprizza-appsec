'use strict';

const { compareCodeUnits } = require('../shared/text');

const DomainValidationError = require('../errors/DomainValidationError');

const STATUSES = Object.freeze({
    PROPOSED: 'PROPOSED',
    SAVED: 'SAVED',
    ACTIVE: 'ACTIVE',
    SUPERSEDED: 'SUPERSEDED'
});

// Unsaved proposals are discarded after one day (ADR-0034).
const PROPOSAL_LIFETIME_MS = 24 * 60 * 60 * 1000;

const ID_PATTERN = /^PLN-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const PENDING = 'PENDING';
const COMPLETED = 'COMPLETED';

function deepFreeze(value) {
    if (value && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function toDate(value, message) {
    if (value === null || value === undefined) {
        return null;
    }

    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new DomainValidationError(message);
    }

    return date;
}

function text(value, message) {
    if (typeof value !== 'string' || value.trim() === '') {
        throw new DomainValidationError(message);
    }

    return value;
}

function refusal(code, message, workItemIds = undefined) {
    return workItemIds ? { code, message, workItemIds } : { code, message };
}

// BCK14 (ADR-0034): one schedule returned by the planning service and its
// lifecycle PROPOSED -> SAVED -> ACTIVE -> SUPERSEDED. The schedule result is
// kept exactly as the planning service returned it; only the lifecycle
// changes. A plan never records execution and never changes stock.
class PreparationPlan {
    #id;
    #status;
    #snapshotId;
    #simulation;
    #result;
    #proposedAt;
    #expiresAt;
    #savedBy;
    #savedAt;
    #activatedBy;
    #activatedAt;
    #supersedes;
    #supersededBy;
    #supersededAt;
    #revisionOf;
    #amendment;
    #version;

    constructor({
        id,
        status,
        snapshotId,
        simulation = false,
        result,
        proposedAt,
        expiresAt,
        savedBy = null,
        savedAt = null,
        activatedBy = null,
        activatedAt = null,
        supersedes = [],
        supersededBy = null,
        supersededAt = null,
        revisionOf = null,
        amendment = null,
        version = 0
    } = {}) {
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
            throw new DomainValidationError('O identificador do plano de preparação é inválido (ex.: PLN-<uuid>).');
        }

        if (!Object.values(STATUSES).includes(status)) {
            throw new DomainValidationError('O estado do plano de preparação é inválido.');
        }

        if (!result || typeof result !== 'object' || result.snapshotId !== snapshotId) {
            throw new DomainValidationError('O resultado do plano não corresponde ao snapshot de planeamento.');
        }

        if (!Array.isArray(result.activities)) {
            throw new DomainValidationError('O resultado do plano não tem atividades.');
        }

        this.#id = id;
        this.#status = status;
        this.#snapshotId = text(snapshotId, 'O plano tem de indicar o snapshot de planeamento.');
        this.#simulation = simulation === true;
        this.#result = deepFreeze(structuredClone(result));
        this.#proposedAt = toDate(proposedAt, 'A data da proposta é inválida.');
        this.#expiresAt = toDate(expiresAt, 'A data de expiração da proposta é inválida.');
        this.#savedBy = savedBy;
        this.#savedAt = toDate(savedAt, 'A data de gravação é inválida.');
        this.#activatedBy = activatedBy;
        this.#activatedAt = toDate(activatedAt, 'A data de ativação é inválida.');
        this.#supersedes = [...supersedes];
        this.#supersededBy = supersededBy;
        this.#supersededAt = toDate(supersededAt, 'A data de substituição é inválida.');
        this.#revisionOf = revisionOf;
        this.#amendment = amendment ? deepFreeze(structuredClone(amendment)) : null;
        this.#version = version;

        if (!this.#proposedAt || !this.#expiresAt) {
            throw new DomainValidationError('O plano tem de indicar quando foi proposto e quando expira.');
        }
    }

    static idFrom(uuid) {
        return `PLN-${uuid}`;
    }

    // A result just validated against the planning contract (AI07).
    // BCK15: revisionOf is the Active plan used as the AI08 baseline.
    static propose({ id, snapshotId, simulation, result, now, revisionOf = null }) {
        const proposedAt = toDate(now, 'A data da proposta é inválida.');

        return new PreparationPlan({
            id,
            status: STATUSES.PROPOSED,
            snapshotId,
            simulation,
            result,
            proposedAt,
            expiresAt: new Date(proposedAt.getTime() + PROPOSAL_LIFETIME_MS),
            revisionOf
        });
    }

    get id() { return this.#id; }
    get status() { return this.#status; }
    get snapshotId() { return this.#snapshotId; }
    get simulation() { return this.#simulation; }
    get version() { return this.#version; }
    get proposedAt() { return this.#proposedAt; }
    get expiresAt() { return this.#expiresAt; }
    get savedBy() { return this.#savedBy; }
    get savedAt() { return this.#savedAt; }
    get activatedBy() { return this.#activatedBy; }
    get activatedAt() { return this.#activatedAt; }
    get supersedes() { return [...this.#supersedes]; }
    get supersededBy() { return this.#supersededBy; }
    get supersededAt() { return this.#supersededAt; }
    get revisionOf() { return this.#revisionOf; }
    get amendment() { return this.#amendment ? structuredClone(this.#amendment) : null; }

    // The kitchen revision and timing rules the schedule was calculated with:
    // execution and playback must use the same ones (AC5).
    get kitchenConfiguration() {
        const { code, revision } = this.#result.kitchenConfiguration ?? {};

        return { code, revision };
    }

    get timingRulesVersion() {
        return this.#result.timingRulesVersion;
    }

    get algorithm() {
        const { id, parameters } = this.#result.algorithm ?? {};

        return { id, parameters: structuredClone(parameters ?? {}) };
    }

    get feasible() {
        return this.#result.feasible === true;
    }

    get result() {
        return structuredClone(this.#result);
    }

    // Every pizza the plan schedules, in the order of its first activity.
    workItemIds() {
        return [...new Set(this.#result.activities.map((activity) => activity.workItemId))];
    }

    // Pizzas with at least one activity that has not started yet.
    #unstartedWorkItemIds() {
        return new Set(
            this.#result.activities
                .filter((activity) => activity.fixed !== true)
                .map((activity) => activity.workItemId)
        );
    }

    // One allocation per pizza: its assembly employee, its oven and slot, and
    // when its work starts and ends, as offsets from the plan origin.
    allocations() {
        const byWorkItem = new Map();

        for (const activity of this.#result.activities) {
            const allocation = byWorkItem.get(activity.workItemId) ?? {
                workItemId: activity.workItemId,
                planId: this.#id,
                assemblyResourceId: null,
                ovenResourceId: null,
                ovenSlot: null,
                startOffsetS: activity.startOffsetS,
                endOffsetS: activity.endOffsetS
            };

            if (activity.activity === 'ASSEMBLY') {
                allocation.assemblyResourceId = activity.resourceId;
            } else if (activity.activity === 'COOKING') {
                allocation.ovenResourceId = activity.resourceId;
                allocation.ovenSlot = activity.slot;
            }

            allocation.startOffsetS = Math.min(allocation.startOffsetS, activity.startOffsetS);
            allocation.endOffsetS = Math.max(allocation.endOffsetS, activity.endOffsetS);
            byWorkItem.set(activity.workItemId, allocation);
        }

        return [...byWorkItem.values()].map((allocation) => Object.freeze(allocation));
    }

    // BCK15: each allocation with absolute times (plan origin + offsets), so
    // that allocations of plans with different origins can be compared.
    #allocationValues() {
        const origin = this.#result.planOrigin ? new Date(this.#result.planOrigin).getTime() : null;
        const at = (offsetS) => (origin === null || Number.isNaN(origin) ? null : new Date(origin + offsetS * 1000).toISOString());

        return new Map(this.allocations().map((allocation) => [allocation.workItemId, {
            planId: allocation.planId,
            assemblyResourceId: allocation.assemblyResourceId,
            ovenResourceId: allocation.ovenResourceId,
            ovenSlot: allocation.ovenSlot,
            startsAt: at(allocation.startOffsetS),
            endsAt: at(allocation.endOffsetS)
        }]));
    }

    // BCK15 (ADR-0035): old and new allocation of every pizza that changes when
    // this plan supersedes the given plans. Unchanged pizzas are left out.
    changesFrom(replacedPlans) {
        const before = new Map();

        for (const plan of replacedPlans) {
            for (const [workItemId, values] of plan.#allocationValues()) {
                before.set(workItemId, values);
            }
        }

        const after = this.#allocationValues();
        const workItemIds = [...new Set([...before.keys(), ...after.keys()])];
        const changes = [];

        for (const workItemId of workItemIds) {
            const old = before.get(workItemId) ?? null;
            const now = after.get(workItemId) ?? null;
            let change = null;

            if (!old) {
                change = 'ADDED';
            } else if (!now) {
                change = 'REMOVED';
            } else if (old.assemblyResourceId !== now.assemblyResourceId ||
                old.ovenResourceId !== now.ovenResourceId ||
                old.ovenSlot !== now.ovenSlot) {
                change = 'REASSIGNED';
            } else if (old.startsAt !== now.startsAt || old.endsAt !== now.endsAt) {
                change = 'RESCHEDULED';
            }

            if (change) {
                changes.push({ workItemId, change, old, new: now });
            }
        }

        return changes;
    }

    // BCK15 (ADR-0035): the plans the Manager confirmed to supersede must be the
    // ones that would really be superseded now.
    confirmationRefusal({ replacedPlanIds, supersedes }) {
        const expected = [...new Set(replacedPlanIds)].sort(compareCodeUnits);
        const confirmed = [...new Set(supersedes ?? [])].sort(compareCodeUnits);

        if (supersedes === undefined && expected.length === 0) {
            return null;
        }

        if (expected.length !== confirmed.length || expected.some((id, index) => id !== confirmed[index])) {
            return refusal(
                'SUPERSESSION_NOT_CONFIRMED',
                'Os planos a substituir mudaram desde a pré-visualização. Volte a pré-visualizar e confirme.'
            );
        }

        return null;
    }

    #usesVersions({ kitchenConfiguration, timingRulesVersion }) {
        const own = this.kitchenConfiguration;

        return Boolean(kitchenConfiguration) &&
            own.code === kitchenConfiguration.code &&
            own.revision === kitchenConfiguration.revision &&
            this.timingRulesVersion === timingRulesVersion;
    }

    // Why the plan cannot be saved now, or null (AC3).
    saveRefusal({ now, activeVersions }) {
        if (this.#status !== STATUSES.PROPOSED) {
            return refusal('INVALID_TRANSITION', `Só um plano proposto pode ser guardado; este plano está ${this.#status}.`);
        }

        if (toDate(now, 'A data é inválida.') >= this.#expiresAt) {
            return refusal('PLAN_EXPIRED', 'A proposta expirou. Peça um novo plano.');
        }

        if (!this.feasible) {
            return refusal('PLAN_INFEASIBLE', 'Um plano inviável não pode ser guardado.');
        }

        if (!this.#usesVersions(activeVersions)) {
            return refusal('PLAN_STALE', 'A configuração da cozinha ou as regras de tempo mudaram desde a proposta. Peça um novo plano.');
        }

        return null;
    }

    save({ actor, now, activeVersions }) {
        const reason = this.saveRefusal({ now, activeVersions });

        if (reason) {
            throw new DomainValidationError(reason.message);
        }

        this.#savedBy = text(actor, 'O plano tem de indicar quem o guardou.');
        this.#savedAt = toDate(now, 'A data de gravação é inválida.');
        this.#status = STATUSES.SAVED;
    }

    // Why the plan cannot be activated now, or null (AC4, AC5).
    // workItems: the current state of every pizza of the plan.
    activationRefusal({ activeVersions, workItems }) {
        if (this.#status !== STATUSES.SAVED) {
            return refusal('INVALID_TRANSITION', `Só um plano guardado pode ser ativado; este plano está ${this.#status}.`);
        }

        if (this.#simulation) {
            return refusal('PLAN_SIMULATED', 'Um plano de simulação não pode ser ativado.');
        }

        if (!this.#usesVersions(activeVersions)) {
            return refusal('PLAN_STALE', 'A configuração da cozinha ou as regras de tempo mudaram. Peça um novo plano.');
        }

        const statusById = new Map(workItems.map((workItem) => [workItem.id, workItem.status]));
        const changed = [...this.#unstartedWorkItemIds()]
            .filter((workItemId) => statusById.get(workItemId) !== PENDING);

        if (changed.length > 0) {
            return refusal(
                'PLAN_STALE',
                'Há pizzas que já começaram, terminaram ou deixaram de existir desde o plano. Peça um novo plano.',
                changed
            );
        }

        return null;
    }

    // Why superseding these Active plans would lose work, or null: every pizza
    // of a replaced plan that is not completed must be in this plan (AC4).
    replacementRefusal({ activePlans, workItems }) {
        const own = new Set(this.workItemIds());
        const completed = new Set(
            workItems.filter((workItem) => workItem.status === COMPLETED).map((workItem) => workItem.id)
        );
        const lost = activePlans
            .flatMap((plan) => plan.workItemIds())
            .filter((workItemId) => !own.has(workItemId) && !completed.has(workItemId));

        if (lost.length > 0) {
            return refusal(
                'ALLOCATION_WOULD_BE_LOST',
                'Ativar este plano deixaria pizzas por preparar sem alocação. Peça um plano que as inclua.',
                [...new Set(lost)]
            );
        }

        return null;
    }

    // BCK15: superseding plans records an amendment with its reason and the
    // old/new values of every changed pizza.
    activate({ actor, now, replacedPlanIds = [], reason = null, changes = [] }) {
        if (this.#status !== STATUSES.SAVED || this.#simulation) {
            throw new DomainValidationError('Só um plano guardado e operacional pode ser ativado.');
        }

        const amendment = replacedPlanIds.length > 0
            ? {
                reason: text(reason, 'Indique o motivo para substituir o plano ativo.').trim(),
                supersedes: [...replacedPlanIds],
                changes: structuredClone(changes)
            }
            : null;

        this.#activatedBy = text(actor, 'O plano tem de indicar quem o ativou.');
        this.#activatedAt = toDate(now, 'A data de ativação é inválida.');
        this.#supersedes = [...replacedPlanIds];
        this.#amendment = amendment ? deepFreeze(amendment) : null;
        this.#status = STATUSES.ACTIVE;
    }

    supersede({ byPlanId, now }) {
        if (this.#status !== STATUSES.ACTIVE) {
            throw new DomainValidationError('Só um plano ativo pode ser substituído.');
        }

        this.#supersededBy = text(byPlanId, 'O plano substituto é obrigatório.');
        this.#supersededAt = toDate(now, 'A data de substituição é inválida.');
        this.#status = STATUSES.SUPERSEDED;
    }

    // Summary for lists; the full result is returned by toJSON().
    toSummary() {
        return {
            id: this.#id,
            status: this.#status,
            version: this.#version,
            snapshotId: this.#snapshotId,
            simulation: this.#simulation,
            kitchenConfiguration: this.kitchenConfiguration,
            timingRulesVersion: this.timingRulesVersion,
            algorithm: this.algorithm,
            feasible: this.feasible,
            objectives: structuredClone(this.#result.objectives ?? null),
            proposedAt: this.#proposedAt,
            expiresAt: this.#status === STATUSES.PROPOSED ? this.#expiresAt : null,
            savedBy: this.#savedBy,
            savedAt: this.#savedAt,
            activatedBy: this.#activatedBy,
            activatedAt: this.#activatedAt,
            supersedes: [...this.#supersedes],
            supersededBy: this.#supersededBy,
            supersededAt: this.#supersededAt,
            revisionOf: this.#revisionOf,
            amendment: this.amendment
        };
    }

    toJSON() {
        return { ...this.toSummary(), result: this.result };
    }
}

PreparationPlan.STATUSES = STATUSES;
PreparationPlan.PROPOSAL_LIFETIME_MS = PROPOSAL_LIFETIME_MS;

module.exports = PreparationPlan;
