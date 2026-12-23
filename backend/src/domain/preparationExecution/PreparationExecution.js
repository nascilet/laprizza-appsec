'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const ExecutionActivity = require('./ExecutionActivity');

const STATUSES = Object.freeze({
    IN_PROGRESS: 'IN_PROGRESS'
});

const { ACTIVITIES } = ExecutionActivity;
const ACTIVITY_STATUSES = ExecutionActivity.STATUSES;

// BCK17: the two transitions of an activity.
const EVENT_TYPES = Object.freeze({
    START: 'START',
    COMPLETE: 'COMPLETE'
});

// BCK17 AC4: who reported the event. The viewer only reports in operational mode.
const SOURCES = Object.freeze({
    STAFF: 'STAFF',
    VIEWER: 'VIEWER'
});

const RESOURCE_TYPES = Object.freeze({
    ASSEMBLY_EMPLOYEE: 'ASSEMBLY_EMPLOYEE',
    OVEN: 'OVEN'
});

const ID_PATTERN = /^EXE-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function toDate(value, message) {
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

    return value.trim();
}

function invalidResource(message) {
    return new DomainValidationError(message, [{ path: 'resources', code: 'RESOURCE_INVALID', message }]);
}


function checkResource(resources, resourceId, type, slot = null) {
    const resource = resources.find((candidate) => candidate.id === resourceId);

    if (!resource || resource.type !== type) {
        throw invalidResource(`O recurso ${resourceId} não é um ${type === RESOURCE_TYPES.OVEN ? 'forno' : 'funcionário de montagem'} da cozinha ativa.`);
    }

    if (type === RESOURCE_TYPES.OVEN && (!Number.isInteger(slot) || slot < 1 || slot > resource.capacity)) {
        throw invalidResource(`O forno ${resourceId} não tem a posição ${slot}.`);
    }
}

function departuresFrom(planned, actual) {
    const departures = [];

    if (planned.assemblyResourceId !== actual.assemblyResourceId) {
        departures.push({ field: 'assemblyResourceId', planned: planned.assemblyResourceId, actual: actual.assemblyResourceId });
    }

    if (planned.ovenResourceId !== actual.ovenResourceId) {
        departures.push({ field: 'ovenResourceId', planned: planned.ovenResourceId, actual: actual.ovenResourceId });
    }

    if (planned.ovenSlot !== actual.ovenSlot) {
        departures.push({ field: 'ovenSlot', planned: planned.ovenSlot, actual: actual.ovenSlot });
    }

    return departures;
}

function chronologyError(message) {
    return new DomainValidationError(message, [{ path: 'occurredAt', code: 'CHRONOLOGY_INVALID', message }]);
}

function refusal(code, message) {
    return { code, message };
}


class PreparationExecution {
    #id;
    #workItemId;
    #orderId;
    #orderNumber;
    #plan;
    #status;
    #startedAt;
    #startedBy;
    #planned;
    #actual;
    #departures;
    #departureReason;
    #activities;
    #events;
    #version;

    constructor({
                    id,
                    workItemId,
                    orderId,
                    orderNumber,
                    plan,
                    status,
                    startedAt,
                    startedBy,
                    planned,
                    actual,
                    departures = [],
                    departureReason = null,
                    activities = null,
                    events = [],
                    version = 0
                } = {}) {
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
            throw new DomainValidationError('O identificador da execução é inválido (ex.: EXE-<uuid>).');
        }

        if (!Object.values(STATUSES).includes(status)) {
            throw new DomainValidationError('O estado da execução é inválido.');
        }

        if (!plan || typeof plan.planId !== 'string' || !Number.isInteger(plan.version)) {
            throw new DomainValidationError('A execução tem de indicar o plano ativo e a sua versão.');
        }

        this.#id = id;
        this.#workItemId = text(workItemId, 'A execução tem de indicar a pizza.');
        this.#orderId = text(orderId, 'A execução tem de indicar a encomenda.');
        this.#orderNumber = text(orderNumber, 'A execução tem de indicar o número da encomenda.');
        this.#plan = Object.freeze({
            planId: plan.planId,
            version: plan.version,
            kitchenConfiguration: Object.freeze({ ...plan.kitchenConfiguration })
        });
        this.#status = status;
        this.#startedAt = toDate(startedAt, 'A data de início da execução é inválida.');
        this.#startedBy = text(startedBy, 'A execução tem de indicar quem a iniciou.');
        this.#planned = Object.freeze({ ...planned });
        this.#actual = Object.freeze({ ...actual });
        this.#departures = Object.freeze(departures.map((departure) => Object.freeze({ ...departure })));
        this.#departureReason = departureReason;
        this.#activities = {
            [ACTIVITIES.ASSEMBLY]: activities?.[ACTIVITIES.ASSEMBLY]
                ? new ExecutionActivity({ ...activities[ACTIVITIES.ASSEMBLY], activity: ACTIVITIES.ASSEMBLY })
                : ExecutionActivity.pending(ACTIVITIES.ASSEMBLY),
            [ACTIVITIES.COOKING]: activities?.[ACTIVITIES.COOKING]
                ? new ExecutionActivity({ ...activities[ACTIVITIES.COOKING], activity: ACTIVITIES.COOKING })
                : ExecutionActivity.pending(ACTIVITIES.COOKING)
        };
        this.#events = events.map((event) => Object.freeze({ ...event }));
        this.#version = version;
    }

    static idFrom(uuid) {
        return `EXE-${uuid}`;
    }


    static start({ id, workItem, plan, allocation, resources, actual, reason = null, actor, now }) {
        const planned = {
            assemblyResourceId: allocation.assemblyResourceId,
            ovenResourceId: allocation.ovenResourceId,
            ovenSlot: allocation.ovenSlot,
            startsAt: allocation.startsAt
        };
        const used = {
            assemblyResourceId: actual.assemblyResourceId,
            ovenResourceId: actual.ovenResourceId ?? planned.ovenResourceId,
            ovenSlot: actual.ovenResourceId ? actual.ovenSlot ?? null : planned.ovenSlot
        };

        checkResource(resources, used.assemblyResourceId, RESOURCE_TYPES.ASSEMBLY_EMPLOYEE);
        checkResource(resources, used.ovenResourceId, RESOURCE_TYPES.OVEN, used.ovenSlot);

        const departures = departuresFrom(planned, used);
        const explained = typeof reason === 'string' && reason.trim() !== '';

        if (departures.length > 0 && !explained) {
            throw new DomainValidationError(
                'Os recursos usados são diferentes dos do plano ativo. Indique o motivo.',
                [
                    { path: 'reason', code: 'DEPARTURE_REASON_REQUIRED', message: 'Indique o motivo para não seguir o plano.' },
                    ...departures.map((departure) => ({ path: departure.field, code: 'PLAN_DEPARTURE', ...departure }))
                ]
            );
        }

        return new PreparationExecution({
            id,
            workItemId: workItem.id,
            orderId: workItem.orderId,
            orderNumber: workItem.orderNumber,
            plan: { planId: plan.id, version: plan.version, kitchenConfiguration: plan.kitchenConfiguration },
            status: STATUSES.IN_PROGRESS,
            startedAt: now,
            startedBy: actor,
            planned,
            actual: used,
            departures,
            departureReason: departures.length > 0 ? reason.trim() : null
        });
    }

    get id() { return this.#id; }
    get workItemId() { return this.#workItemId; }
    get orderId() { return this.#orderId; }
    get orderNumber() { return this.#orderNumber; }
    get plan() { return this.#plan; }
    get status() { return this.#status; }
    get startedAt() { return new Date(this.#startedAt); }
    get startedBy() { return this.#startedBy; }
    get planned() { return this.#planned; }
    get actual() { return this.#actual; }
    get departures() { return this.#departures.map((departure) => ({ ...departure })); }
    get departureReason() { return this.#departureReason; }
    get version() { return this.#version; }

    activityStates() {
        return {
            [ACTIVITIES.ASSEMBLY]: this.#activities[ACTIVITIES.ASSEMBLY].toState(),
            [ACTIVITIES.COOKING]: this.#activities[ACTIVITIES.COOKING].toState()
        };
    }

    get events() {
        return this.#events.map((event) => ({ ...event }));
    }

    eventFor(operationId) {
        const event = this.#events.find((candidate) => candidate.operationId === operationId);

        return event ? { ...event } : null;
    }

    static requestKey({ activity, type, occurredAt = null, resourceId = null, ovenSlot = null, reason = null, source = SOURCES.STAFF }) {
        return JSON.stringify({
            activity,
            type,
            occurredAt: occurredAt === null ? null : new Date(occurredAt).toISOString(),
            resourceId,
            ovenSlot,
            reason: typeof reason === 'string' && reason.trim() !== '' ? reason.trim() : null,
            source
        });
    }


    activityEventRefusal({ activity, type }) {
        const current = this.#activities[activity];

        if (type === EVENT_TYPES.START) {
            if (current.status !== ACTIVITY_STATUSES.PENDING) {
                return refusal('INVALID_TRANSITION', `A atividade ${activity} já foi iniciada.`);
            }

            if (activity === ACTIVITIES.COOKING && this.#activities[ACTIVITIES.ASSEMBLY].status !== ACTIVITY_STATUSES.COMPLETED) {
                return refusal('DEPENDENCY_NOT_MET', 'A cozedura só pode começar depois de a montagem terminar.');
            }

            return null;
        }

        if (current.status !== ACTIVITY_STATUSES.IN_PROGRESS) {
            return refusal(
                'INVALID_TRANSITION',
                current.status === ACTIVITY_STATUSES.PENDING
                    ? `A atividade ${activity} ainda não começou.`
                    : `A atividade ${activity} já terminou.`
            );
        }

        return null;
    }

    #resourceFor(activity, resourceId = null, ovenSlot = null) {
        if (activity === ACTIVITIES.ASSEMBLY) {
            if (ovenSlot !== null) {
                throw invalidResource('A montagem não usa uma posição de forno.');
            }

            return { resourceId: resourceId ?? this.#actual.assemblyResourceId, ovenSlot: null };
        }

        return {
            resourceId: resourceId ?? this.#actual.ovenResourceId,
            ovenSlot: ovenSlot ?? (resourceId ? null : this.#actual.ovenSlot)
        };
    }

    recordActivityEvent({
                            operationId,
                            activity,
                            type,
                            occurredAt = null,
                            resourceId = null,
                            ovenSlot = null,
                            reason = null,
                            source = SOURCES.STAFF,
                            actor,
                            resources = [],
                            planned = null,
                            now
                        }) {
        if (!Object.values(ACTIVITIES).includes(activity)) {
            throw new DomainValidationError('A atividade tem de ser ASSEMBLY ou COOKING.');
        }

        if (!Object.values(EVENT_TYPES).includes(type)) {
            throw new DomainValidationError('O evento tem de ser START ou COMPLETE.');
        }

        if (!Object.values(SOURCES).includes(source)) {
            throw new DomainValidationError('A origem do evento é inválida.');
        }

        const blocked = this.activityEventRefusal({ activity, type });

        if (blocked) {
            throw new DomainValidationError(blocked.message);
        }

        if (this.eventFor(operationId)) {
            throw new DomainValidationError('Esta operação já foi registada.');
        }

        const recordedAt = toDate(now, 'A data de registo é inválida.');
        const at = occurredAt === null ? recordedAt : toDate(occurredAt, 'A data do evento é inválida.');

        if (at > recordedAt) {
            throw chronologyError('O evento não pode ter uma data futura.');
        }

        const current = this.#activities[activity];
        let next;

        if (type === EVENT_TYPES.START) {
            const earliest = activity === ACTIVITIES.ASSEMBLY
                ? this.#startedAt
                : this.#activities[ACTIVITIES.ASSEMBLY].endedAt;

            if (at < earliest) {
                throw chronologyError(activity === ACTIVITIES.ASSEMBLY
                    ? 'A montagem não pode começar antes do início da execução.'
                    : 'A cozedura não pode começar antes de a montagem terminar.');
            }

            const used = this.#resourceFor(activity, resourceId, ovenSlot);
            const declared = this.#resourceFor(activity);

            checkResource(
                resources,
                used.resourceId,
                activity === ACTIVITIES.ASSEMBLY ? RESOURCE_TYPES.ASSEMBLY_EMPLOYEE : RESOURCE_TYPES.OVEN,
                used.ovenSlot
            );

            const fromPlan = planned !== null &&
                (planned.resourceId !== used.resourceId || (planned.ovenSlot ?? null) !== used.ovenSlot);
            const fromStart = declared.resourceId !== used.resourceId || declared.ovenSlot !== used.ovenSlot;
            const explained = typeof reason === 'string' && reason.trim() !== '';

            if (fromPlan && fromStart && !explained) {
                throw new DomainValidationError(
                    'O recurso usado é diferente do plano ativo. Indique o motivo.',
                    [
                        { path: 'reason', code: 'DEPARTURE_REASON_REQUIRED', message: 'Indique o motivo para não seguir o plano.' },
                        { path: 'resourceId', code: 'PLAN_DEPARTURE', field: 'resourceId', planned: planned.resourceId, actual: used.resourceId }
                    ]
                );
            }

            let departureReason = null;

            if (fromPlan) {
                departureReason = explained ? reason.trim() : this.#departureReason;
            }

            next = current.start({ ...used, at, actor, planned, departureReason });
        } else {
            if (at < current.startedAt) {
                throw chronologyError('A atividade não pode terminar antes de começar.');
            }

            next = current.complete({ at, actor });
        }

        this.#activities = { ...this.#activities, [activity]: next };
        this.#events = [...this.#events, Object.freeze({
            operationId,
            executionId: this.#id,
            activity,
            type,
            occurredAt: at,
            recordedAt,
            actor,
            source,
            resourceId: next.resourceId,
            ovenSlot: next.ovenSlot,
            requestKey: PreparationExecution.requestKey({ activity, type, occurredAt, resourceId, ovenSlot, reason, source })
        })];

        return next;
    }

    get startDelaySeconds() {
        if (!this.#planned.startsAt) {
            return null;
        }

        return Math.round((this.#startedAt.getTime() - new Date(this.#planned.startsAt).getTime()) / 1000);
    }

    toJSON() {
        return {
            id: this.#id,
            workItemId: this.#workItemId,
            orderId: this.#orderId,
            orderNumber: this.#orderNumber,
            plan: { ...this.#plan, kitchenConfiguration: { ...this.#plan.kitchenConfiguration } },
            status: this.#status,
            startedAt: this.startedAt,
            startedBy: this.#startedBy,
            planned: { ...this.#planned },
            actual: { ...this.#actual },
            startDelaySeconds: this.startDelaySeconds,
            departures: this.departures,
            departureReason: this.#departureReason,
            activities: {
                [ACTIVITIES.ASSEMBLY]: this.#activities[ACTIVITIES.ASSEMBLY].toJSON(),
                [ACTIVITIES.COOKING]: this.#activities[ACTIVITIES.COOKING].toJSON()
            },
            events: this.#events.map(({ requestKey, ...event }) => ({ ...event })),
            version: this.#version
        };
    }
}

PreparationExecution.STATUSES = STATUSES;
PreparationExecution.ACTIVITIES = ACTIVITIES;
PreparationExecution.EVENT_TYPES = EVENT_TYPES;
PreparationExecution.SOURCES = SOURCES;

module.exports = PreparationExecution;