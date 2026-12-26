const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { isEmailShape, trimCharacter } = require('../../src/domain/shared/text');
const { referenceCodeFromName, slugFromName } = require('../../src/domain/shared/identity');

// SEC-14 (CWE-1333): the old expressions took seconds on 50,000 characters
// (/^[^\s@]+@[^\s@]+\.[^\s@]+$/ about 5 s, /-+$/ about 2 s). Each check below must stay
// far under that on the same input.
const LONG = 50000;
const BUDGET_MS = 200;

function elapsed(fn) {
    const start = process.hrtime.bigint();
    fn();
    return Number(process.hrtime.bigint() - start) / 1e6;
}

describe('SEC-14 - text checks run in linear time', () => {
    test('email shape accepts addresses and rejects malformed ones', () => {
        for (const valid of ['user@example.com', 'a.b+c@sub.example.co.uk', 'manager@laprizza.com']) {
            assert.equal(isEmailShape(valid), true, valid);
        }
        for (const invalid of ['a@b', 'a@b..c', 'a@.b.c', 'a b@c.d', 'a@b.c.', '@b.c', 'a@@b.c', '', null, 42]) {
            assert.equal(isEmailShape(invalid), false, String(invalid));
        }
    });

    test('email shape is fast on adversarial input', () => {
        for (const input of [
            `a@${'.'.repeat(LONG)}@`,
            `a@a${'.a'.repeat(LONG / 2)} `,
            `a@${'b'.repeat(LONG)}.c `,
            `${'a'.repeat(LONG)}@@`
        ]) {
            const ms = elapsed(() => isEmailShape(input));
            assert.ok(ms < BUDGET_MS, `${ms.toFixed(1)} ms for ${input.length} characters`);
        }
    });

    test('trimCharacter trims one character at either end', () => {
        assert.equal(trimCharacter('--a-b--', '-'), 'a-b');
        assert.equal(trimCharacter('--a-b--', '-', { start: false }), '--a-b');
        assert.equal(trimCharacter('https://x.pt///', '/', { start: false }), 'https://x.pt');
        assert.equal(trimCharacter('----', '-'), '');
        assert.equal(trimCharacter('', '-'), '');
    });

    test('trimCharacter, slugs and reference codes are fast on long runs', () => {
        const runs = `${'-'.repeat(LONG)}x`;
        assert.ok(elapsed(() => trimCharacter(runs, '-')) < BUDGET_MS);
        assert.ok(elapsed(() => slugFromName(`a${' '.repeat(LONG)}b${'!'.repeat(LONG)}`)) < BUDGET_MS);
        assert.ok(elapsed(() => referenceCodeFromName(`a${'_'.repeat(LONG)}b`)) < BUDGET_MS);
    });

    test('slugs and reference codes keep their format', () => {
        assert.equal(slugFromName('  LaPrizza Main Kitchen!! '), 'laprizza-main-kitchen');
        assert.equal(referenceCodeFromName('Pão de alho'), 'PAO_DE_ALHO');
        assert.equal(referenceCodeFromName('33 cl'), 'C_33_CL');
    });
});
