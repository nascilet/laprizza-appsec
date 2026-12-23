const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ConflictError = require('../../../src/application/errors/ConflictError');
const UpdatePizzaSizeService = require(
    '../../../src/application/pizzaSize/UpdatePizzaSizeService'
);

describe('BCK06 - UpdatePizzaSizeService', () => {
    let repository;
    let service;

    beforeEach(() => {
        repository = {
            findById: mock.fn(async () => new PizzaSize({ code: 'SMALL', name: 'Medium' })),
            findByName: mock.fn(async () => null),
            save: mock.fn(async pizzaSize => pizzaSize)
        };

        service = new UpdatePizzaSizeService(repository);
    });

    test('renames a pizza size keeping its identifier', async () => {
        const result = await service.execute('SMALL', { name: 'Média' });

        assert.deepStrictEqual(result.toJSON(), { code: 'SMALL', name: 'Média' });
    });

    test('allows changing only the letter case of its own name', async () => {
        repository.findByName.mock.mockImplementation(
            async () => new PizzaSize({ code: 'SMALL', name: 'Medium' })
        );

        const result = await service.execute('SMALL', { name: 'MEDIUM' });

        assert.strictEqual(result.name, 'MEDIUM');
    });

    test('rejects the name of another pizza size', async () => {
        repository.findByName.mock.mockImplementation(
            async () => new PizzaSize({ code: 'LARGE', name: 'Large' })
        );

        await assert.rejects(
            service.execute('SMALL', { name: 'large' }),
            ConflictError
        );

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });

    test('rejects a nonexistent pizza size', async () => {
        repository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(
            service.execute('missing', { name: 'Small' }),
            NotFoundError
        );
    });
});