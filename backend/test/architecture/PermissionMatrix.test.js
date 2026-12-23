'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { MATRIX, PERMISSIONS, GUEST } = require('../../src/domain/user/Permission');
const { ROLES } = require('../../src/domain/user/Role');

const REPO = path.resolve(__dirname, '../../..');
const HOLDERS = [ROLES.ADMINISTRATOR, ROLES.MANAGER, ROLES.STAFF, ROLES.CUSTOMER, GUEST];

// The documented matrix: the table between the permission-matrix markers.
function documentedMatrix() {
    const text = fs.readFileSync(path.join(REPO, 'docs/user-stories/AA/AA08/README.md'), 'utf8');
    const table = text.split('<!-- permission-matrix:start -->')[1].split('<!-- permission-matrix:end -->')[0];
    const rows = table.split('\n').filter(line => /^\| `[A-Z_]+` \|/.test(line));
    const header = table.split('\n').find(line => line.startsWith('| Permission'));
    const columns = header.split('|').map(cell => cell.trim()).filter(Boolean).slice(1, 1 + HOLDERS.length);

    assert.deepEqual(columns, HOLDERS, 'column order of the documented matrix');

    return Object.fromEntries(rows.map(row => {
        const cells = row.split('|').map(cell => cell.trim()).filter(Boolean);
        const permission = cells[0].replaceAll('`', '');
        const holders = HOLDERS.filter((holder, index) => cells[1 + index] === '✔');

        return [permission, holders];
    }));
}

const sorted = matrix => Object.fromEntries(Object.keys(matrix).sort().map(key => [key, [...matrix[key]].sort()]));

// AA08: one operational permission matrix, identical in the back end, the SPA
// and the documentation.
describe('AA08 - operational permission matrix', () => {
    test('every permission of the catalogue has holders', () => {
        assert.deepEqual(Object.keys(MATRIX).sort(), Object.values(PERMISSIONS).sort());
        for (const [permission, holders] of Object.entries(MATRIX)) {
            assert.ok(holders.length > 0, permission);
            holders.forEach(holder => assert.ok(HOLDERS.includes(holder), `${permission}: ${holder}`));
        }
    });

    test('the documented matrix is the enforced one', () => {
        assert.deepEqual(sorted(documentedMatrix()), sorted(MATRIX));
    });

    test('the SPA copy is the enforced one', () => {
        const copy = JSON.parse(fs.readFileSync(path.join(REPO, 'frontend/src/app/core/auth/permission-matrix.json'), 'utf8'));

        assert.deepEqual(sorted(copy.permissions), sorted(MATRIX));
    });

    test('account management grants no restaurant management', () => {
        const restaurant = [
            PERMISSIONS.VIEW_ORDERS_AND_QUEUE, PERMISSIONS.RELEASE_DELIVERY_MARKER, PERMISSIONS.MANAGE_CATALOGUE,
            PERMISSIONS.VIEW_KITCHEN_RESOURCES, PERMISSIONS.MANAGE_KITCHEN_RESOURCES, PERMISSIONS.MANAGE_PREPARATION_PLANS,
            PERMISSIONS.VIEW_ACTIVE_PLAN, PERMISSIONS.RECORD_PREPARATION_PROGRESS, PERMISSIONS.CORRECT_EXECUTION_RECORDS,
            PERMISSIONS.VIEW_KITCHEN_VIEWER
        ];

        restaurant.forEach(permission => assert.equal(MATRIX[permission].includes(ROLES.ADMINISTRATOR), false, permission));
    });

    test('guests reach no internal queue, planning, execution or viewer', () => {
        Object.entries(MATRIX)
            .filter(([, holders]) => holders.includes(GUEST))
            .forEach(([permission]) => assert.ok(
                [PERMISSIONS.VIEW_PUBLIC_CATALOGUE, PERMISSIONS.VIEW_PRIVACY_POLICY,
                    PERMISSIONS.SUBMIT_OWN_ORDER, PERMISSIONS.VIEW_OWN_ORDER].includes(permission),
                permission
            ));
    });
});
