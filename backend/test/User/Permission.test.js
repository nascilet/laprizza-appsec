'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { PERMISSIONS, rolesWith, guestsMay, hasPermission } = require('../../src/domain/user/Permission');
const { ROLES } = require('../../src/domain/user/Role');

describe('AA08 - Permission', () => {
    test('rolesWith lists the stored roles only', () => {
        assert.deepEqual(rolesWith(PERMISSIONS.SUBMIT_OWN_ORDER), [ROLES.CUSTOMER]);
        assert.deepEqual(rolesWith(PERMISSIONS.VIEW_ORDERS_AND_QUEUE), [ROLES.MANAGER, ROLES.STAFF]);
    });

    test('guests have only the public permissions and their own order', () => {
        assert.equal(guestsMay(PERMISSIONS.SUBMIT_OWN_ORDER), true);
        assert.equal(guestsMay(PERMISSIONS.VIEW_KITCHEN_VIEWER), false);
        assert.equal(hasPermission([], PERMISSIONS.VIEW_PRIVACY_POLICY), true);
        assert.equal(hasPermission(null, PERMISSIONS.VIEW_ORDERS_AND_QUEUE), false);
    });

    test('several roles give the union of their permissions', () => {
        const roles = [ROLES.STAFF, ROLES.CUSTOMER];

        assert.equal(hasPermission(roles, PERMISSIONS.VIEW_ORDERS_AND_QUEUE), true);
        assert.equal(hasPermission(roles, PERMISSIONS.SUBMIT_OWN_ORDER), true);
        assert.equal(hasPermission(roles, PERMISSIONS.MANAGE_PREPARATION_PLANS), false);
    });

    test('an unknown permission is a programming error', () => {
        assert.throws(() => rolesWith('FLY_TO_THE_MOON'), /Unknown permission/);
    });
});
