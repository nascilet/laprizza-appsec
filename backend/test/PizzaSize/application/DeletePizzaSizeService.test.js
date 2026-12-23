const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ConflictError = require('../../../src/application/errors/ConflictError');
const DeletePizzaSizeService = require(
    '../../../src/application/pizzaSize/DeletePizzaSizeService'
);

describe('BCK06 - DeletePizzaSizeService', () => {
    let repository;
    let service;

    beforeEach(() => {
        repository = {
            findById: mock.fn(async () => new PizzaSize({ code: 'SMALL', name: 'Small' })),
            isReferenced: mock.fn(async () => false),
            deleteById: mock.fn()
        };

        service = new DeletePizzaSizeService(repository);
    });

    test('deletes an unreferenced pizza size', async () => {
        await service.execute('SMALL');

        assert.deepStrictEqual(repository.deleteById.mock.calls[0].arguments, ['SMALL']);
    });

    test('prevents deleting a referenced pizza size', async () => {
        repository.isReferenced.mock.mockImplementation(async () => true);

        await assert.rejects(service.execute('SMALL'), ConflictError);

        assert.strictEqual(repository.deleteById.mock.callCount(), 0);
    });

    test('rejects deleting a nonexistent pizza size', async () => {
        repository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(service.execute('missing'), NotFoundError);

        assert.strictEqual(repository.isReferenced.mock.callCount(), 0);
        assert.strictEqual(repository.deleteById.mock.callCount(), 0);
    });
});