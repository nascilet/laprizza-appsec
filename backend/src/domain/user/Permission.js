'use strict';

const { ROLES } = require('./Role');

// AA08: operational permission matrix. Roles keep their Sprint 2 meaning and
// are extended explicitly through this table, never implicitly. Guests are
// not a stored role: GUEST names the anonymous client of the public ordering
// workflow, so that the matrix covers every kind of user.
//
// The same matrix is documented in docs/user-stories/AA/AA08/README.md and
// copied to the SPA (frontend/src/app/core/auth/permission-matrix.json);
// test/architecture/PermissionMatrix.test.js fails if the three diverge.

const GUEST = 'Guest';

const PERMISSIONS = Object.freeze({
    VIEW_PUBLIC_CATALOGUE: 'VIEW_PUBLIC_CATALOGUE',
    VIEW_PRIVACY_POLICY: 'VIEW_PRIVACY_POLICY',
    SUBMIT_OWN_ORDER: 'SUBMIT_OWN_ORDER',
    VIEW_OWN_ORDER: 'VIEW_OWN_ORDER',
    VIEW_ORDERS_AND_QUEUE: 'VIEW_ORDERS_AND_QUEUE',
    RELEASE_DELIVERY_MARKER: 'RELEASE_DELIVERY_MARKER',
    MANAGE_CATALOGUE: 'MANAGE_CATALOGUE',
    VIEW_KITCHEN_RESOURCES: 'VIEW_KITCHEN_RESOURCES',
    MANAGE_KITCHEN_RESOURCES: 'MANAGE_KITCHEN_RESOURCES',
    MANAGE_PREPARATION_PLANS: 'MANAGE_PREPARATION_PLANS',
    VIEW_ACTIVE_PLAN: 'VIEW_ACTIVE_PLAN',
    RECORD_PREPARATION_PROGRESS: 'RECORD_PREPARATION_PROGRESS',
    CORRECT_EXECUTION_RECORDS: 'CORRECT_EXECUTION_RECORDS',
    VIEW_KITCHEN_VIEWER: 'VIEW_KITCHEN_VIEWER',
    MANAGE_ACCOUNTS: 'MANAGE_ACCOUNTS',
    REQUEST_OWN_PERSONAL_DATA: 'REQUEST_OWN_PERSONAL_DATA',
    HANDLE_PRIVACY_REQUESTS: 'HANDLE_PRIVACY_REQUESTS',
    PUBLISH_PRIVACY_POLICY: 'PUBLISH_PRIVACY_POLICY',
    // AA09 (ADR-0037)
    VIEW_SECURITY_EVENTS: 'VIEW_SECURITY_EVENTS'
});

const { ADMINISTRATOR, MANAGER, STAFF, CUSTOMER } = ROLES;
const P = PERMISSIONS;

// Who holds each permission.
const MATRIX = Object.freeze({
    [P.VIEW_PUBLIC_CATALOGUE]: [ADMINISTRATOR, MANAGER, STAFF, CUSTOMER, GUEST],
    [P.VIEW_PRIVACY_POLICY]: [ADMINISTRATOR, MANAGER, STAFF, CUSTOMER, GUEST],
    // Order confirmation is the client's own submission, never a staff approval.
    [P.SUBMIT_OWN_ORDER]: [CUSTOMER, GUEST],
    // Customers: orders of their account. Guests: the order of their token.
    [P.VIEW_OWN_ORDER]: [CUSTOMER, GUEST],
    [P.VIEW_ORDERS_AND_QUEUE]: [MANAGER, STAFF],
    [P.RELEASE_DELIVERY_MARKER]: [MANAGER],
    [P.MANAGE_CATALOGUE]: [MANAGER],
    [P.VIEW_KITCHEN_RESOURCES]: [MANAGER, STAFF],
    [P.MANAGE_KITCHEN_RESOURCES]: [MANAGER],
    [P.MANAGE_PREPARATION_PLANS]: [MANAGER],
    [P.VIEW_ACTIVE_PLAN]: [MANAGER, STAFF],
    [P.RECORD_PREPARATION_PROGRESS]: [MANAGER, STAFF],
    [P.CORRECT_EXECUTION_RECORDS]: [MANAGER],
    [P.VIEW_KITCHEN_VIEWER]: [MANAGER, STAFF],
    // Account management alone grants no restaurant-management rights.
    [P.MANAGE_ACCOUNTS]: [ADMINISTRATOR],
    [P.REQUEST_OWN_PERSONAL_DATA]: [ADMINISTRATOR, MANAGER, STAFF, CUSTOMER],
    [P.HANDLE_PRIVACY_REQUESTS]: [ADMINISTRATOR],
    [P.PUBLISH_PRIVACY_POLICY]: [ADMINISTRATOR],
    // AA09: the audit trail is read by the System Administrator only.
    [P.VIEW_SECURITY_EVENTS]: [ADMINISTRATOR]
});

function holdersOf(permission) {
    const holders = MATRIX[permission];

    if (!holders) {
        throw new Error(`Unknown permission: ${permission}`);
    }

    return holders;
}

// Stored roles that hold the permission (Guest excluded).
function rolesWith(permission) {
    return holdersOf(permission).filter(holder => holder !== GUEST);
}

function guestsMay(permission) {
    return holdersOf(permission).includes(GUEST);
}

// True when any of the roles holds the permission. Without roles (or without
// a session) only what guests may do is allowed.
function hasPermission(roles, permission) {
    const held = holdersOf(permission);

    if (!Array.isArray(roles) || roles.length === 0) {
        return held.includes(GUEST);
    }

    return roles.some(role => held.includes(role));
}

module.exports = {
    GUEST,
    PERMISSIONS,
    MATRIX,
    rolesWith,
    guestsMay,
    hasPermission
};
