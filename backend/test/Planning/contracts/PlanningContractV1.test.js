'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { scheduleResultProblems, planningInputSnapshotProblems } = require(
    '../../../src/infrastructure/planning/planningContract'
);

const REPO = path.resolve(__dirname, '../../../..');
const read = relative => JSON.parse(fs.readFileSync(path.join(REPO, relative), 'utf8'));

// ADR-0025: one schema and one example, checked by every consumer.
describe('AI07 - planning contract v1', () => {
    test('the back-end copy of the schema is identical to docs/contracts', () => {
        assert.deepEqual(
            read('backend/src/infrastructure/planning/contracts/preparation-planning-v1.schema.json'),
            read('docs/contracts/preparation-planning-v1.schema.json')
        );
    });

    for (const file of [
        'docs/contracts/preparation-planning-v1.example.json',
        'docs/user-stories/AI/AI07/verification/scenario-small-tie.json'
    ]) {
        test(`${path.basename(file)} satisfies the contract`, () => {
            const document = read(file);

            assert.deepEqual(planningInputSnapshotProblems(document.input), []);
            assert.deepEqual(scheduleResultProblems(document.result), []);
        });
    }

    // AI08: the previous plan travels in the request and the revised result
    // carries the comparison.
    test('the AI08 revision scenario satisfies the contract', () => {
        const document = read('docs/user-stories/AI/AI08/verification/scenario-new-order-oven-fault.json');

        assert.deepEqual(planningInputSnapshotProblems(document.input), []);
        assert.deepEqual(scheduleResultProblems(document.request.baseline), []);
        assert.deepEqual(scheduleResultProblems(document.result), []);
        assert.ok(document.result.revision);

        const broken = structuredClone(document.result);
        broken.revision.difference.verdict = 'MUCH_BETTER';
        assert.ok(scheduleResultProblems(broken).some(p => p.path === '/revision/difference/verdict'));
    });

    test('a result with an impossible duration or an unknown slot is rejected', () => {
        const { result } = read('docs/contracts/preparation-planning-v1.example.json');

        const zero = structuredClone(result);
        zero.activities[0].durationS = 0;
        assert.ok(scheduleResultProblems(zero).some(p => p.path === '/activities/0/durationS'));

        const missing = structuredClone(result);
        delete missing.objectives;
        assert.notDeepEqual(scheduleResultProblems(missing), []);
    });
});
