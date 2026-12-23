const { describe, test, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const GetPizzaSizeByIdService = require(
    '../../../src/application/pizzaSize/GetPizzaSizeByIdService'
);

describe('BCK06 - GetPizzaSizeByIdService', () => {
    test('returns an existing pizza size', async () => {
        const repository = {
            findById: mock.fn(async () => new PizzaSize({ code: 'SMALL', name: 'Small' }))
        };

        const result = await new GetPizzaSizeByIdService(repository).execute('SMALL');

        assert.strictEqual(result.name, 'Small');
    });

    test('rejects a nonexistent pizza size', async () => {
        const repository = { findById: mock.fn(async () => null) };

        await assert.rejects(
            new GetPizzaSizeByIdService(repository).execute('missing'),
            NotFoundError
        );
    });
});