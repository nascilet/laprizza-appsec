'use strict';

const PlanningInputSnapshot = require('../../domain/preparationPlanning/PlanningInputSnapshot');
const serviceGroup = require('../../domain/order/serviceGroup');

const OPEN_STATUSES = new Set(['PENDING', 'IN_PROGRESS']);

function plain(value) {
    return value && typeof value.toJSON === 'function' ? value.toJSON() : value;
}

// AI07 (ADR-0025): builds a planning input snapshot in the shared contract
// format from the preparation queue (BCK12) and the preparation definitions
// (BCK13). Times become whole seconds from one plan origin, the capture
// instant; earlier moments (confirmations, starts) are negative offsets.
// Only what planning needs is copied: never customer data or client ids.
// Simulated special pizzas (AI08/VIS10) arrive as work items of a synthetic
// "SIM-" group; any such group marks the whole snapshot as a simulation.
class PlanningInputSnapshotAssembler {
    assemble({ id, capturedAt, horizonSeconds, definitions, workItems }) {
        const originMs = Math.floor(new Date(capturedAt).getTime() / 1000) * 1000;
        const offset = date => Math.floor((new Date(date).getTime() - originMs) / 1000);
        const horizonEndMs = originMs + horizonSeconds * 1000;
        const rules = plain(definitions.timingRules);
        const groups = this.#groups(workItems.map(plain), offset, horizonEndMs);

        const content = {
            contractVersion: PlanningInputSnapshot.CONTRACT_VERSION,
            snapshotId: id,
            capturedAt: new Date(originMs).toISOString(),
            planOrigin: new Date(originMs).toISOString(),
            timeUnit: 'SECONDS',
            horizon: { fromOffsetS: 0, toOffsetS: horizonSeconds },
            simulation: groups.some(group => group.simulation),
            kitchenConfiguration: {
                code: definitions.kitchenConfiguration.code,
                revision: definitions.kitchenConfiguration.revision
            },
            resources: definitions.resources.map(({ id: resourceId, type, capacity }) => ({ id: resourceId, type, capacity })),
            blockingIntervals: definitions.availability.map(plain).map(change => ({
                changeId: change.id,
                resourceId: change.resourceId,
                ...(change.unavailableSlots ? { unavailableSlots: change.unavailableSlots } : {}),
                startOffsetS: offset(change.from),
                endOffsetS: change.to ? offset(change.to) : null,
                reason: change.reason
            })),
            timingRules: {
                version: rules.version,
                assembly: { ...rules.assembly },
                cooking: { ...rules.cooking },
                componentTypeRoles: { ...rules.componentTypeRoles },
                activities: rules.activities.map(activity => ({
                    code: activity.code,
                    resourceType: activity.resourceType,
                    dependsOn: [...activity.dependsOn]
                }))
            },
            groups
        };

        return new PlanningInputSnapshot({ id, capturedAt: new Date(originMs), content });
    }

    // Complete groups (every pizza, also completed ones) with pending pizzas
    // released within the horizon, or with work in progress that still
    // occupies resources (BCK14).
    #groups(items, offset, horizonEndMs) {
        const byGroup = new Map();

        for (const item of items) {
            if (!byGroup.has(item.serviceGroupId)) {
                byGroup.set(item.serviceGroupId, []);
            }
            byGroup.get(item.serviceGroupId).push(item);
        }

        return [...byGroup.entries()]
            .filter(([, members]) => members.some(item =>
                item.status === 'IN_PROGRESS'
                || (item.status === 'PENDING' && new Date(item.confirmedAt).getTime() <= horizonEndMs)))
            .filter(([, members]) => members.some(item => OPEN_STATUSES.has(item.status)))
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([groupId, members]) => {
                const first = members[0];
                const confirmedOffsetS = offset(first.confirmedAt);
                const simulation = serviceGroup.isSynthetic(groupId);

                return {
                    groupId,
                    kind: simulation ? 'SYNTHETIC' : (first.markerCode ? 'TABLE_SERVICE' : 'NON_TABLE'),
                    ...(!simulation && first.markerCode ? { markerCode: first.markerCode, markerAssignment: 'ACTIVE' } : {}),
                    simulation,
                    confirmedAt: new Date(first.confirmedAt).toISOString(),
                    confirmedOffsetS,
                    workItems: members
                        .sort((a, b) => a.acceptanceSequence - b.acceptanceSequence)
                        .map(item => this.#workItem(item, offset, confirmedOffsetS, simulation))
                };
            });
    }

    #workItem(item, offset, confirmedOffsetS, simulation) {
        return {
            workItemId: item.id,
            acceptanceSequence: item.acceptanceSequence,
            releaseOffsetS: confirmedOffsetS,
            status: item.status,
            ...(item.startedAt ? { startedOffsetS: offset(item.startedAt) } : {}),
            ...(item.completedAt ? { completedOffsetS: offset(item.completedAt) } : {}),
            pizza: {
                kind: simulation ? 'SPECIAL' : item.pizza.kind,
                name: item.pizza.name,
                pizzaSizeCode: item.pizza.pizzaSizeCode,
                doughUnits: item.pizza.doughUnits,
                components: item.pizza.components.map(component => ({
                    productId: component.productId,
                    pizzaComponentTypeCode: component.pizzaComponentTypeCode,
                    isAggregate: component.isAggregate === true
                }))
            },
            // Activity-level execution is recorded by BCK16/BCK17.
            execution: null
        };
    }
}

module.exports = PlanningInputSnapshotAssembler;
