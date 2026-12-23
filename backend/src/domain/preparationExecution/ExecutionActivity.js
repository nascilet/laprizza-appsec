'use strict';

const DomainValidationError = require('../errors/DomainValidationError');

const ACTIVITIES = Object.freeze({
    ASSEMBLY: 'ASSEMBLY',
    COOKING: 'COOKING'
});

const ACTIVITY_STATUSES = Object.freeze({
    PENDING: 'PENDING',
    IN_PROGRESS: 'IN_PROGRESS',
    COMPLETED: 'COMPLETED'
});

function optionalDate(value, message) {
    if (value === null || value === undefined) {
        return null;
    }

    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new DomainValidationError(message);
    }

    return date;
}

function secondsBetween(from, to) {
    if (!from || !to) {
        return null;
    }

    return Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000);
}


class ExecutionActivity {
    #activity;
    #status;
    #resourceId;
    #ovenSlot;
    #startedAt;
    #endedAt;
    #startedBy;
    #completedBy;
    #departureReason;
    #planned;

    constructor({
                    activity,
                    status = ACTIVITY_STATUSES.PENDING,
                    resourceId = null,
                    ovenSlot = null,
                    startedAt = null,
                    endedAt = null,
                    startedBy = null,
                    completedBy = null,
                    departureReason = null,
                    planned = null
                } = {}) {
        if (!Object.values(ACTIVITIES).includes(activity)) {
            throw new DomainValidationError('A atividade tem de ser ASSEMBLY ou COOKING.');
        }

        if (!Object.values(ACTIVITY_STATUSES).includes(status)) {
            throw new DomainValidationError('O estado da atividade é inválido.');
        }

        this.#activity = activity;
        this.#status = status;
        this.#resourceId = resourceId;
        this.#ovenSlot = ovenSlot;
        this.#startedAt = optionalDate(startedAt, 'A data de início da atividade é inválida.');
        this.#endedAt = optionalDate(endedAt, 'A data de fim da atividade é inválida.');
        this.#startedBy = startedBy;
        this.#completedBy = completedBy;
        this.#departureReason = departureReason;
        this.#planned = planned ? Object.freeze({ ...planned }) : null;
    }

    static pending(activity) {
        return new ExecutionActivity({ activity });
    }

    get activity() { return this.#activity; }
    get status() { return this.#status; }
    get resourceId() { return this.#resourceId; }
    get ovenSlot() { return this.#ovenSlot; }
    get startedAt() { return this.#startedAt ? new Date(this.#startedAt) : null; }
    get endedAt() { return this.#endedAt ? new Date(this.#endedAt) : null; }
    get planned() { return this.#planned; }

    start({ resourceId, ovenSlot, at, actor, planned, departureReason }) {
        return new ExecutionActivity({
            activity: this.#activity,
            status: ACTIVITY_STATUSES.IN_PROGRESS,
            resourceId,
            ovenSlot,
            startedAt: at,
            startedBy: actor,
            departureReason,
            planned
        });
    }

    complete({ at, actor }) {
        return new ExecutionActivity({
            ...this.toState(),
            status: ACTIVITY_STATUSES.COMPLETED,
            endedAt: at,
            completedBy: actor
        });
    }

    get departures() {
        if (!this.#planned || this.#status === ACTIVITY_STATUSES.PENDING) {
            return [];
        }

        const departures = [];

        if (this.#planned.resourceId !== this.#resourceId) {
            departures.push({ field: 'resourceId', planned: this.#planned.resourceId, actual: this.#resourceId });
        }

        if (this.#planned.ovenSlot !== this.#ovenSlot) {
            departures.push({ field: 'ovenSlot', planned: this.#planned.ovenSlot, actual: this.#ovenSlot });
        }

        return departures;
    }

    toState() {
        return {
            activity: this.#activity,
            status: this.#status,
            resourceId: this.#resourceId,
            ovenSlot: this.#ovenSlot,
            startedAt: this.startedAt,
            endedAt: this.endedAt,
            startedBy: this.#startedBy,
            completedBy: this.#completedBy,
            departureReason: this.#departureReason,
            planned: this.#planned ? { ...this.#planned } : null
        };
    }

    toJSON() {
        const planned = this.#planned ?? {};
        const actualDurationSeconds = secondsBetween(this.#startedAt, this.#endedAt);

        return {
            ...this.toState(),
            startDelaySeconds: secondsBetween(planned.startsAt, this.#startedAt),
            endDelaySeconds: secondsBetween(planned.endsAt, this.#endedAt),
            actualDurationSeconds,
            durationDifferenceSeconds:
                actualDurationSeconds === null || !Number.isFinite(planned.durationS)
                    ? null
                    : actualDurationSeconds - planned.durationS,
            departures: this.departures
        };
    }
}

ExecutionActivity.ACTIVITIES = ACTIVITIES;
ExecutionActivity.STATUSES = ACTIVITY_STATUSES;

module.exports = ExecutionActivity;