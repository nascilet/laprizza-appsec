const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const DomainValidationError = require(
    '../../../src/domain/errors/DomainValidationError'
);
const ConflictError = require('../../../src/application/errors/ConflictError');
const CreatePizzaSizeService = require(
    '../../../src/application/pizzaSize/CreatePizzaSizeService'
);

describe('BCK06 - CreatePizzaSizeService', () => {
    let repository;
    let service;

    beforeEach(() => {
        repository = {
            findByName: mock.fn(async () => null),
            findById: mock.fn(async () => null),
            create: mock.fn(async pizzaSize => pizzaSize)
        };

        service = new CreatePizzaSizeService(repository);
    });

    test('creates a pizza size', async () => {
        const result = await service.execute({ name: ' Medium ' });

        assert.deepStrictEqual(result.toJSON(), { code: 'MEDIUM', name: 'Medium' });
        assert.strictEqual(repository.create.mock.callCount(), 1);
    });

    test('rejects a duplicated name', async () => {
        repository.findByName.mock.mockImplementation(
            async () => new PizzaSize({ code: 'MEDIUM_OLD', name: 'medium' })
        );

        await assert.rejects(
            service.execute({ name: 'Medium' }),
            ConflictError
        );

        assert.strictEqual(repository.create.mock.callCount(), 0);
    });

    test('rejects an invalid name', async () => {
        await assert.rejects(
            service.execute({ name: '   ' }),
            DomainValidationError
        );

        assert.strictEqual(repository.create.mock.callCount(), 0);
    });

    test('rejects a code that is already taken', async () => {
        repository.findById.mock.mockImplementation(async id => new PizzaSize({ code: id, name: 'Média' }));

        await assert.rejects(service.execute({ name: 'Medium' }), { code: 'CONFLICT' });
        assert.strictEqual(repository.create.mock.callCount(), 0);
    });
});
